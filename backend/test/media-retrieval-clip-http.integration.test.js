import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { promisify } from "node:util";
import express from "express";
import sharp from "sharp";
import { authenticate } from "../src/auth.js";
import { config, createMediaRetrievalClipConfig } from "../src/config.js";
import { closeDatabase, query, withTransaction } from "../src/db.js";
import { CLIP_IMAGE_ENCODER, createMediaRetrievalClipProvider, isMediaRetrievalClipBaseUrl } from "../src/media-retrieval-clip-provider.js";
import { createMediaRetrievalClipRepository } from "../src/media-retrieval-clip-repository.js";
import { createMediaRetrievalClipRuntime } from "../src/media-retrieval-clip-runtime.js";
import { createMediaRetrievalClipVideoRepository } from "../src/media-retrieval-clip-video-repository.js";
import { extractRepresentativeFrames, extractVideoFramesAtTimestamps, normalizeImageForReranking } from "../src/media-retrieval-media.js";
import { createMediaRetrievalRepository } from "../src/media-retrieval-repository.js";
import { createMediaRetrievalUserService } from "../src/media-retrieval-user-service.js";
import { processMediaRetrievalPurgeJob } from "../src/media-retrieval-purge-job.js";
import { createEmbeddingProvenance } from "../src/media-retrieval-provenance.js";
import { createMediaRetrievalVisualResolver } from "../src/media-retrieval-visual-resolver.js";
import { runMediaRetrievalWorker } from "../src/media-retrieval-worker.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { createSessionForUser } from "../src/repositories.js";
import { registerStationMediaRetrievalRoutes } from "../src/routes/station-media-retrieval-routes.js";
import { registerStationMediaRoutes } from "../src/routes/station-media-routes.js";
import { ASSET_CONTENT_FINGERPRINT_SQL } from "../src/media-retrieval-repository-shared.js";
import { resolveTestCandidateVisuals } from "./helpers/media-retrieval-visual-fixture.js";

const enabled = process.env.RUN_MEDIA_RETRIEVAL_CLIP_HTTP_INTEGRATION === "1";
const realEncoderUrl = process.env.MEDIA_RETRIEVAL_CLIP_REAL_TEST_URL || "";
const realEncoderImage = process.env.MEDIA_RETRIEVAL_CLIP_REAL_TEST_IMAGE || "";
const realEncoderVideoEnabled = process.env.MEDIA_RETRIEVAL_CLIP_REAL_TEST_VIDEO === "1";
const consentVersion = "media-retrieval-consent-v1";
const albumModel = "fixture-album-http-model";
const legacyVector = Array.from({ length: 1024 }, (_, i) => Number(i === 0));
const clipVector = Array.from({ length: 512 }, (_, i) => Number(i === 0));
const legacyProvenance = createEmbeddingProvenance({
  modelId: "isolated-legacy-retrieval-embedding", modelVersion: "1", dimension: 1024,
  normalization: "provider-native-dense-v1", configuration: { mode: "isolated-http-test" },
});

async function insertUser() {
  const id = randomUUID();
  await query(`INSERT INTO users(id,email,password_hash,display_name,ai_id)
    VALUES (?,?,'test-only',?,?)`,
  [id, `${id}@example.invalid`, `Isolated CLIP ${id}`, String(randomInt(100_000_000_000, 999_999_999_999))]);
  return id;
}

test("the unified all-consented scope is explicit and mutually exclusive with the pilot list", () => {
  const base = { MEDIA_RETRIEVAL_BACKEND: "chinese-clip", MEDIA_RETRIEVAL_CLIP_BASE_URL: "http://127.0.0.1:18772" };
  const pilot = "00000000-0000-4000-8000-000000000001";
  assert.deepEqual(createMediaRetrievalClipConfig({ ...base, MEDIA_RETRIEVAL_CLIP_ALL_CONSENTED: "true" }), {
    baseUrl: base.MEDIA_RETRIEVAL_CLIP_BASE_URL, userIds: [], allConsented: true,
  });
  assert.equal(createMediaRetrievalClipConfig({ ...base, MEDIA_RETRIEVAL_CLIP_USER_IDS: pilot }).allConsented, false);
  assert.throws(() => createMediaRetrievalClipConfig(base), /explicit account scope/);
  assert.throws(() => createMediaRetrievalClipConfig({ ...base, MEDIA_RETRIEVAL_CLIP_ALL_CONSENTED: "true",
    MEDIA_RETRIEVAL_CLIP_USER_IDS: pilot }), /empty pilot account list/);
  assert.throws(() => createMediaRetrievalClipConfig({ MEDIA_RETRIEVAL_BACKEND: "legacy" }), /only supports chinese-clip/);
  assert.deepEqual(createMediaRetrievalClipConfig({ MEDIA_RETRIEVAL_BACKEND: "chinese-clip" }), {
    baseUrl: "", userIds: [], allConsented: false,
  });
});

async function insertAsset(userId, kind) {
  const id = randomUUID();
  await query(`INSERT INTO station_media_assets(id,user_id,kind,status,storage_provider,storage_key)
    VALUES (?,?,?,'uploaded','test',?)`, [id, userId, kind, `test-only/${id}`]);
  return id;
}

async function insertLegacySegment(userId, id, { kind, timestamp = null }) {
  const [asset] = await query(`SELECT ${ASSET_CONTENT_FINGERPRINT_SQL} AS fingerprint
    FROM station_media_assets AS asset WHERE asset.id = ? AND asset.user_id = ?`, [id, userId]);
  await query(`INSERT INTO media_retrieval_segments(id,user_id,media_asset_id,segment_index,
    source_kind,frame_timestamp_ms,descriptor,embedding,state,processing_version,
    content_fingerprint,embedding_provenance)
    VALUES (?,?,?,0,?,?,'{}'::jsonb,?::vector,'ready','product-v1',?,?::jsonb)`,
  [randomUUID(), userId, id, kind, timestamp, JSON.stringify(legacyVector), asset.fingerprint, JSON.stringify(legacyProvenance)]);
}

function createProviderFixture(calls) {
  return {
    parseRetrievalQuery: async ({ query: input }) => {
      calls.push("parse");
      return { spans: [{ text: input, role: "visual" }], parseConfidence: "high" };
    },
    rerankMediaCandidates: async ({ candidates, visualConstraints }) => {
      return candidates.flatMap(candidate => {
        calls.push(`rerank:${candidate.mediaAssetId}`);
        if (visualConstraints.includes("giant pink elephant")) return [];
        return [{ ...candidate, matchReasons: ["semantic-match"], score: 0.8,
          constraintEvidence: visualConstraints.map((_, constraintIndex) => ({
            constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
          })) }];
      });
    },
  };
}

async function startApi(t, service, timeoutMs = 5_000) {
  const app = express();
  app.use(express.json());
  const asyncHandler = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  registerStationMediaRetrievalRoutes(app, { authenticate, asyncHandler, service });
  registerStationMediaRoutes(app, { authenticate, asyncHandler, mediaRetrievalService: service });
  app.use(createRequestErrorHandler({ production: true, logger: { error() {} } }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return async ({ path = "/api/station/media-retrieval/search", token, key = randomUUID(), method = "POST", body }) => {
    const headers = { "X-Miaoxun-Retrieval-Contract": "2", "Idempotency-Key": key };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(origin + path, {
      method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
}

function completedModelResponse(output) {
  const frame = {
    type: "response.completed", response: {
      status: "completed", model: albumModel,
      output: [{ type: "message", status: "completed", role: "assistant", content: [
        { type: "output_text", text: JSON.stringify(output) },
      ] }],
      usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
    },
  };
  return new Response(`data: ${JSON.stringify(frame)}\n\n`, {
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("the configured CLIP runtime uses the album model and stays unavailable without it", async t => {
  const { mediaRetrieval, mediaRetrievalClip, newApi } = config;
  t.after(() => Object.assign(config, { mediaRetrieval, mediaRetrievalClip, newApi }));
  config.mediaRetrieval = { ...mediaRetrieval, enabled: true, providerCallsEnabled: true };
  config.mediaRetrievalClip = { ...mediaRetrievalClip, baseUrl: "http://127.0.0.1:18772", userIds: [], allConsented: true };
  config.newApi = { ...newApi, baseUrl: "https://example.invalid/v1", apiKey: "test-only", model: "ordinary-chat-model" };
  delete config.newApi.albumModel;
  const queryText = "蓝色的自行车";
  const parsed = { spans: [{ text: queryText, role: "visual" }], parseConfidence: "high" };
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://example.invalid/v1/responses");
    assert.equal(JSON.parse(options.body).model, albumModel);
    return completedModelResponse(parsed);
  });

  assert.equal(createMediaRetrievalClipRuntime().provider, null);
  assert.equal(fetch.mock.callCount(), 0);
  config.newApi.albumModel = albumModel;
  const configuredScope = config.mediaRetrievalClip;
  config.mediaRetrievalClip = createMediaRetrievalClipConfig({});
  assert.equal(createMediaRetrievalClipRuntime(), null);
  assert.equal(fetch.mock.callCount(), 0);
  config.mediaRetrievalClip = configuredScope;
  const { provider } = createMediaRetrievalClipRuntime();
  assert.deepEqual(await provider.parseRetrievalQuery({ query: queryText, reservation: { reserved: true } }), parsed);
  assert.equal(fetch.mock.callCount(), 1);
});

async function setupDatabase(t) {
  const database = new URL(process.env.DATABASE_URL);
  assert.equal(database.hostname, "127.0.0.1");
  assert.match(database.pathname, /_migration_test$/);
  const [connected] = await query("SELECT current_database() AS name, host(inet_server_addr()) AS address");
  assert.equal(connected.address, "127.0.0.1");
  assert.equal(connected.name, database.pathname.slice(1));
  const controls = (await query("SELECT * FROM media_retrieval_operator_controls WHERE id = TRUE"))[0];
  const users = [];
  t.after(async () => {
    try {
      if (users.length) {
        await query("DELETE FROM agent_runs WHERE user_id = ANY(?::text[])", [users]);
        await query("DELETE FROM users WHERE id = ANY(?::text[])", [users]);
      }
      await query(`UPDATE media_retrieval_operator_controls SET agent_enabled=?, index_requests_enabled=?,
        provider_calls_enabled=?, lifecycle=?, caption_reserve_fen=?, embedding_reserve_fen=? WHERE id=TRUE`,
      [controls.agent_enabled, controls.index_requests_enabled, controls.provider_calls_enabled, controls.lifecycle,
        controls.caption_reserve_fen, controls.embedding_reserve_fen]);
    } finally {
      await closeDatabase();
    }
  });
  await query(`UPDATE media_retrieval_operator_controls SET agent_enabled=TRUE, index_requests_enabled=TRUE,
    provider_calls_enabled=TRUE, lifecycle='limited_release', caption_reserve_fen=1, embedding_reserve_fen=1 WHERE id=TRUE`);
  const owner = await insertUser();
  users.push(owner);
  const repository = createMediaRetrievalRepository({ query, withTransaction });
  await repository.enableMediaRetrievalProfile({ userId: owner, consentVersion });
  const { token } = await createSessionForUser(owner);
  return { owner, token, repository, users };
}

test("all-consented CLIP enrolls existing and newly authorized profiles, activates complete image and video coverage, and honors rollback", {
  skip: !enabled && "RUN_MEDIA_RETRIEVAL_CLIP_HTTP_INTEGRATION=1 requires a disposable migrated loopback database",
}, async t => {
  const { owner, repository, users } = await setupDatabase(t);
  const empty = await insertUser();
  const outsider = await insertUser();
  const rolledBack = await insertUser();
  users.push(empty, outsider, rolledBack);
  for (const userId of [empty, rolledBack]) {
    await repository.enableMediaRetrievalProfile({ userId, consentVersion });
  }
  const photo = await insertAsset(owner, "image");
  const video = await insertAsset(owner, "video");
  const outsiderPhoto = await insertAsset(outsider, "image");
  const modelRevision = "isolated-clip-all-consented-v1";
  const clipRepository = createMediaRetrievalClipRepository({ query, withTransaction, modelRevision });
  const clipVideoRepository = createMediaRetrievalClipVideoRepository({ query, withTransaction, modelRevision });
  await clipRepository.rollbackAccount({ userId: rolledBack, stopClipOnly: true });
  const calls = [];
  const clipProvider = { ...createProviderFixture(calls), embedText: async () => clipVector };
  const service = createMediaRetrievalUserService({ repository, clipRepository,
    clipVideoRepository, clipProvider, clipAllConsented: true,
    resolveCandidateVisuals: resolveTestCandidateVisuals,
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
  });
  const pendingStatus = await service.getMediaRetrievalStatus({ userId: owner });
  assert.equal(pendingStatus.backfill.totalAssets, 2);
  assert.equal(pendingStatus.backfill.lifecycleStatus, "running");
  const pausedStatus = await service.getMediaRetrievalStatus({ userId: rolledBack });
  assert.equal(pausedStatus.backfill.lifecycleStatus, "blocked");
  assert.deepEqual(await service.enqueueUploadedMediaAsset({ userId: owner, mediaAssetId: photo, kind: "image" }),
    { queued: true, method: "chinese-clip-image-v1" });
  assert.equal(await clipRepository.enrollConsentedAccounts(), 2);
  assert.equal(await clipRepository.enrollConsentedAccounts(), 0);
  assert.equal(await clipRepository.activateCoveredConsentedAccounts(), 1);
  assert.equal((await clipRepository.getAccountState({ userId: empty })).state, "active");
  assert.equal((await clipRepository.getAccountState({ userId: owner })).state, "building");
  assert.equal((await clipRepository.getAccountState({ userId: outsider })).state, "unenrolled");
  assert.equal((await clipRepository.getAccountState({ userId: rolledBack })).state, "rolled-back");

  const scope = { workerId: "all-consented-worker", userIds: [], allConsented: true };
  const imageClaim = await clipRepository.claimNextImage(scope);
  assert.equal(imageClaim.mediaAssetId, photo);
  assert.equal(await clipRepository.completeImage({ job: imageClaim, vector: clipVector }), true);
  assert.equal(await clipRepository.activateCoveredConsentedAccounts(), 0);
  const videoClaim = await clipVideoRepository.claimNextVideo(scope);
  assert.equal(videoClaim.mediaAssetId, video);
  assert.equal(await clipVideoRepository.completeVideo({ job: videoClaim, frames: [{ timestampMs: 0, vector: clipVector }] }), true);
  assert.equal(await clipRepository.activateCoveredConsentedAccounts(), 1);
  assert.equal((await clipRepository.getAccountState({ userId: owner })).state, "active");
  assert.equal(await clipRepository.claimNextImage(scope), null);
  assert.equal(await clipVideoRepository.claimNextVideo(scope), null);

  const search = { userId: outsider, query: "blue sky", kind: "image", idempotencyKey: randomUUID() };
  await assert.rejects(service.searchMediaRetrieval(search), { code: "retrieval_consent_required" });
  assert.deepEqual(calls, []);
  await service.enableMediaRetrieval({ userId: outsider, consentVersion, idempotencyKey: randomUUID() });
  assert.equal((await clipRepository.getAccountState({ userId: outsider })).state, "building");
  await assert.rejects(service.searchMediaRetrieval(search), { code: "retrieval_service_unavailable" });
  const newClaim = await clipRepository.claimNextImage(scope);
  assert.equal(newClaim.mediaAssetId, outsiderPhoto);
  assert.equal(await clipRepository.completeImage({ job: newClaim, vector: clipVector }), true);
  assert.equal(await clipRepository.activateCoveredConsentedAccounts(), 1);
  const result = await service.searchMediaRetrieval(search);
  assert.equal(result.method, "chinese-clip-image-v1");
  assert.deepEqual(result.results.map(item => item.mediaAssetId), [outsiderPhoto]);
  assert.deepEqual(calls, ["parse", `rerank:${outsiderPhoto}`]);
  await clipRepository.rollbackAccount({ userId: outsider, stopClipOnly: true });
  assert.equal(await clipRepository.enrollConsentedAccounts(), 0);
  assert.equal(await clipRepository.activateCoveredConsentedAccounts(), 0);
  await assert.rejects(service.searchMediaRetrieval({ ...search, idempotencyKey: randomUUID() }),
    { code: "retrieval_service_unavailable" });

  for (const userId of [owner, outsider]) {
    await service.deleteMediaRetrievalIndex({ userId, idempotencyKey: randomUUID() });
    assert.deepEqual(await query("SELECT 1 FROM media_retrieval_clip_images WHERE user_id = ?", [userId]), []);
    assert.deepEqual(await query("SELECT 1 FROM media_retrieval_clip_video_assets WHERE user_id = ?", [userId]), []);
    const workerId = "all-consented-purge-fixture";
    const purgeJob = await repository.claimNextMediaRetrievalJob({ workerId });
    assert.equal(purgeJob.userId, userId);
    assert.equal((await processMediaRetrievalPurgeJob({ job: purgeJob, repository, workerId })).status, "succeeded");
    await service.enableMediaRetrieval({ userId, consentVersion, idempotencyKey: randomUUID() });
  }
  assert.equal((await clipRepository.getAccountState({ userId: owner })).state, "building");
  assert.equal((await clipRepository.getAccountState({ userId: outsider })).state, "rolled-back");
  await query("UPDATE station_media_assets SET byte_size = 3 WHERE user_id = ? AND id IN (?, ?)", [owner, photo, video]);
  const readAssets = [];
  const controller = new AbortController();
  let workerError;
  const worker = runMediaRetrievalWorker({ repository,
    signal: controller.signal, pollMs: 10, workerId: "all-consented-auto-fixture",
    imageClip: { repository: clipRepository, videoRepository: clipVideoRepository,
      allConsented: true, userIds: [], provider: { checkReady: async () => true, embedImage: async () => clipVector } },
    media: { loadOwnedMediaBytes: async ({ asset }) => {
      assert.equal(asset.userId, owner);
      readAssets.push(asset.mediaAssetId);
      return { bytes: Buffer.from([1, 2, 3]), mimeType: "fixture" };
    }, extractRepresentativeFrames: async () => [{ bytes: Buffer.from([4]), timestampMs: 0 }],
    deleteEphemeralProviderObject: () => assert.fail("Unexpected cleanup") },
  }).catch(error => { workerError = error; });
  try {
    const deadline = Date.now() + 5_000;
    while ((await clipRepository.getAccountState({ userId: owner })).state !== "active" && Date.now() < deadline) {
      if (workerError) throw workerError;
      await delay(10);
    }
    assert.equal((await clipRepository.getAccountState({ userId: owner })).state, "active");
  } finally {
    controller.abort();
    await worker;
  }
  if (workerError) throw workerError;
  assert.deepEqual(readAssets.sort(), [photo, video].sort());
  assert.equal((await clipRepository.getAccountState({ userId: owner })).state, "active");
  assert.equal(await clipRepository.claimNextImage(scope), null);
});

test("authenticated picture search requires active CLIP coverage and preserves scoped replay and revocation", {
  skip: !enabled && "RUN_MEDIA_RETRIEVAL_CLIP_HTTP_INTEGRATION=1 requires a disposable migrated loopback database",
}, async t => {
  const { owner, token, repository, users } = await setupDatabase(t);
  const outsider = await insertUser();
  users.push(outsider);
  const { token: otherToken } = await createSessionForUser(outsider);
  const picture = await insertAsset(owner, "image");
  const video = await insertAsset(owner, "video");
  await insertLegacySegment(owner, picture, { kind: "image" });
  await insertLegacySegment(owner, video, { kind: "video-frame", timestamp: 500 });
  const clipRepository = createMediaRetrievalClipRepository({
    query, withTransaction, modelRevision: "isolated-clip-http-test-v1",
  });
  const clipVideoRepository = createMediaRetrievalClipVideoRepository({
    query, withTransaction, modelRevision: "isolated-clip-http-test-v1",
  });

  const calls = [];
  const clipProvider = {
    ...createProviderFixture(calls),
    embedText: async ({ input }) => {
      calls.push("clip-text");
      if ([...input.semanticText].length > 64) {
        throw Object.assign(new Error("fixture reached CLIP token limit"), { code: "retrieval_query_too_long" });
      }
      return clipVector;
    },
  };
  const service = createMediaRetrievalUserService({
    repository, resolveCandidateVisuals: resolveTestCandidateVisuals,
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
    clipRepository, clipVideoRepository, clipProvider, clipUserIds: [owner],
  });
  const request = await startApi(t, service);
  const searchBody = { query: "yellow dress on a beach", kind: "image" };
  assert.equal((await request({ body: searchBody })).status, 401);
  const outsiderSearch = await request({ token: otherToken, body: searchBody });
  assert.equal(outsiderSearch.status, 409);
  assert.equal(outsiderSearch.body.error.code, "retrieval_consent_required");
  assert.deepEqual(calls, []);

  await clipRepository.startBackfill({ userId: owner });
  const building = await request({ token, body: searchBody });
  assert.equal(building.status, 503);
  assert.deepEqual(calls, []);
  const job = await clipRepository.claimNextImage({ workerId: "clip-http-fixture", userIds: [owner] });
  assert.equal(job.mediaAssetId, picture);
  assert.equal(await clipRepository.completeImage({ job, vector: clipVector }), true);
  const activated = await clipRepository.activateAccount({ userId: owner });
  assert.equal(activated.state, "active");
  assert.equal(activated.indexedAssets, 1);

  const pictureKey = randomUUID();
  const found = await request({ token, key: pictureKey, body: searchBody });
  assert.equal(found.status, 200, JSON.stringify(found.body));
  assert.equal(found.body.data.method, "chinese-clip-image-v1");
  assert.deepEqual(found.body.data.results.map(result => result.mediaAssetId), [picture]);
  assert.deepEqual(calls, ["parse", "clip-text", `rerank:${picture}`]);
  assert.deepEqual(await request({ token, key: pictureKey, body: searchBody }), found);
  assert.deepEqual(calls, ["parse", "clip-text", `rerank:${picture}`]);

  calls.length = 0;
  const selectedAlbum = randomUUID();
  const otherAlbum = randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title) VALUES(?,?,'Original album'),(?,?,'Moved album')",
    [selectedAlbum, owner, otherAlbum, owner]);
  const move = async albumId => {
    const response = await request({ path: `/api/station/media-assets/${picture}`, method: "PATCH", token, body: { albumId } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
  };
  await move(selectedAlbum);
  const scopedBody = { ...searchBody, albumId: selectedAlbum };
  const scopedKey = randomUUID();
  const scoped = await request({ token, key: scopedKey, body: scopedBody });
  assert.equal(scoped.status, 200, JSON.stringify(scoped.body));
  assert.deepEqual(scoped.body.data.results.map(item => item.mediaAssetId), [picture]);
  await move(otherAlbum);
  const scopedReplay = await request({ token, key: scopedKey, body: scopedBody });
  assert.equal(scopedReplay.status, 200, JSON.stringify(scopedReplay.body));
  assert.deepEqual(scopedReplay.body.data, { ...scoped.body.data, results: [] });
  assert.deepEqual(calls, ["parse", "clip-text", `rerank:${picture}`]);

  calls.length = 0;
  const empty = await request({ token, body: { ...searchBody, query: "giant pink elephant" } });
  assert.equal(empty.status, 200, JSON.stringify(empty.body));
  assert.equal(empty.body.data.method, "chinese-clip-image-v1");
  assert.deepEqual(empty.body.data.results, []);
  assert.deepEqual(calls, ["parse", "clip-text", `rerank:${picture}`]);

  calls.length = 0;
  const unindexedVideo = await request({ token, body: { ...searchBody, kind: "video" } });
  assert.equal(unindexedVideo.status, 503);
  assert.equal(unindexedVideo.body.error.code, "retrieval_service_unavailable");
  assert.deepEqual(calls, []);

  const lengthyBody = { ...searchBody, query: "猫".repeat(96) };
  const lengthyKey = randomUUID();
  const lengthy = await request({ token, key: lengthyKey, body: lengthyBody });
  assert.equal(lengthy.status, 422, JSON.stringify(lengthy.body));
  assert.equal(lengthy.body.error.code, "retrieval_query_too_long");
  assert.deepEqual(calls, ["parse", "clip-text"]);
  const lengthyReplay = await request({ token, key: lengthyKey, body: lengthyBody });
  assert.equal(lengthyReplay.status, 422);
  assert.equal(lengthyReplay.body.error.code, "retrieval_query_too_long");
  assert.deepEqual(calls, ["parse", "clip-text"]);

  calls.length = 0;
  await clipRepository.rollbackAccount({ userId: owner });
  for (const key of [pictureKey, randomUUID()]) {
    const paused = await request({ token, key, body: searchBody });
    assert.equal(paused.status, 503);
    assert.equal(paused.body.error.code, "retrieval_service_unavailable");
  }
  assert.deepEqual(calls, []);

  const revoked = await request({ token, path: "/api/station/media-retrieval/index", method: "DELETE" });
  assert.equal(revoked.status, 202, JSON.stringify(revoked.body));
  const afterRevocation = await request({ token, key: pictureKey, body: searchBody });
  assert.equal(afterRevocation.status, 409);
  assert.equal(afterRevocation.body.error.code, "retrieval_consent_required");
  assert.deepEqual(calls, []);
});

test("picture retrieval verifies past rank five and mixed retrieval keeps picture and video candidate sources distinct", {
  skip: !enabled && "RUN_MEDIA_RETRIEVAL_CLIP_HTTP_INTEGRATION=1 requires a disposable migrated loopback database",
}, async t => {
  const { owner, token, repository } = await setupDatabase(t);
  const selectedAlbum = randomUUID();
  const otherAlbum = randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title) VALUES(?,?,'Selected'),(?,?,'Outside selection')",
    [selectedAlbum, owner, otherAlbum, owner]);
  const pictures = [];
  for (let index = 0; index < 7; index++) pictures.push(await insertAsset(owner, "image"));
  const validPicture = pictures[5];
  const legacyPicture = pictures[6];
  const firstSix = pictures.slice(0, 6);
  const movie = await insertAsset(owner, "video");
  await insertLegacySegment(owner, movie, { kind: "video-frame", timestamp: 500 });
  await insertLegacySegment(owner, legacyPicture, { kind: "image" });
  await query("UPDATE station_media_assets SET album_id = ? WHERE user_id = ? AND id = ANY(?::char(36)[])",
    [selectedAlbum, owner, [...firstSix, movie]]);
  await query("UPDATE station_media_assets SET album_id = ? WHERE user_id = ? AND id = ?", [otherAlbum, owner, legacyPicture]);

  const clipRepository = createMediaRetrievalClipRepository({
    query, withTransaction, modelRevision: "isolated-clip-http-test-v1", legacyRepository: repository,
  });
  const clipVideoRepository = createMediaRetrievalClipVideoRepository({
    query, withTransaction, modelRevision: "isolated-clip-http-test-v1",
  });
  await clipRepository.startBackfill({ userId: owner });
  for (let index = 0; index < pictures.length; index++) {
    const job = await clipRepository.claimNextImage({ workerId: "mixed-http-fixture", userIds: [owner] });
    const rank = pictures.indexOf(job.mediaAssetId);
    assert.ok(rank >= 0);
    const cosine = 1 - rank / 10;
    const vector = [cosine, Math.sqrt(1 - cosine ** 2), ...Array(510).fill(0)];
    assert.equal(await clipRepository.completeImage({ job, vector }), true);
  }
  const videoJob = await clipVideoRepository.claimNextVideo({ workerId: "mixed-http-fixture", userIds: [owner] });
  assert.equal(videoJob.mediaAssetId, movie);
  assert.equal(await clipVideoRepository.completeVideo({ job: videoJob,
    frames: [{ timestampMs: 500, vector: clipVector }] }), true);
  assert.equal((await clipRepository.activateAccount({ userId: owner })).state, "active");

  const calls = [];
  const verifiedCandidate = (candidate, visualConstraints) => ({ ...candidate, matchReasons: ["semantic-match"], score: 0.8,
    constraintEvidence: visualConstraints.map((_, constraintIndex) => ({
      constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
    })) });
  const clipProvider = {
    ...createProviderFixture(calls),
    embedText: async () => {
      calls.push("clip-text");
      return clipVector;
    },
    rerankMediaCandidates: async ({ candidates, visualConstraints, onModelResponse }) => {
      const [candidate] = candidates;
      calls.push(`clip-rerank:${candidate.mediaAssetId}`);
      if (candidate.kind === "video" && visualConstraints.includes("video verifier failure")) {
        onModelResponse({ provider: "isolated-http-test", model: "fixture", tokenUsage: { total: 3 } });
        return [{ ...candidate, score: 0.8 }];
      }
      return [validPicture, legacyPicture, movie].includes(candidate.mediaAssetId)
        ? [verifiedCandidate(candidate, visualConstraints)] : [];
    },
  };
  const serviceDependencies = {
    repository, clipRepository, clipVideoRepository, clipProvider,
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
    resolveCandidateVisuals: resolveTestCandidateVisuals,
  };
  const service = createMediaRetrievalUserService({ ...serviceDependencies, clipUserIds: [owner] });
  const request = await startApi(t, service);
  const searchBody = { query: "yellow dress on a beach", limit: 1 };
  const confirmed = await request({ token, body: { ...searchBody, kind: "image" } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.data.method, "chinese-clip-image-v1");
  assert.deepEqual(confirmed.body.data.results.map(item => item.mediaAssetId), [validPicture]);
  assert.deepEqual(calls, ["parse", "clip-text", ...firstSix.map(id => `clip-rerank:${id}`)]);

  calls.length = 0;
  const mixedBody = { ...searchBody, kind: null, albumId: selectedAlbum, limit: 2 };
  const mixedKey = randomUUID();
  const mixed = await request({ token, key: mixedKey, body: mixedBody });
  assert.equal(mixed.status, 200, JSON.stringify(mixed.body));
  assert.equal(mixed.body.data.method, "chinese-clip-mixed-v1");
  assert.deepEqual(mixed.body.data.results.map(item => [item.mediaAssetId, item.kind, item.matchedFrameTimestampMs]),
    [[validPicture, "image", null], [movie, "video", 500]]);
  assert.deepEqual(calls.filter(call => call.startsWith("clip-rerank:")), [...firstSix, movie].map(id => `clip-rerank:${id}`));
  assert.equal(calls.filter(call => call === "parse").length, 1);
  assert.equal(calls.filter(call => call === "clip-text").length, 1);
  calls.length = 0;
  assert.deepEqual(await request({ token, key: mixedKey, body: mixedBody }), mixed);
  assert.deepEqual(calls, []);
  const unscoped = await request({ token, body: { ...searchBody, limit: 3 } });
  assert.equal(unscoped.status, 200, JSON.stringify(unscoped.body));
  assert.deepEqual(unscoped.body.data.results.map(item => item.mediaAssetId), [validPicture, movie, legacyPicture]);

  calls.length = 0;
  const noVideos = await request({ token, body: { ...mixedBody, albumId: otherAlbum } });
  assert.equal(noVideos.status, 200, JSON.stringify(noVideos.body));
  assert.equal(noVideos.body.data.method, "chinese-clip-mixed-v1");
  assert.deepEqual(noVideos.body.data.results.map(item => item.mediaAssetId), [legacyPicture]);
  assert.deepEqual(calls, ["parse", "clip-text", `clip-rerank:${legacyPicture}`]);

  calls.length = 0;
  const videoOnly = await request({ token, body: { ...mixedBody, kind: "video" } });
  assert.equal(videoOnly.status, 200, JSON.stringify(videoOnly.body));
  assert.equal(videoOnly.body.data.method, "chinese-clip-video-v1");
  assert.deepEqual(videoOnly.body.data.results.map(item => item.mediaAssetId), [movie]);
  assert.deepEqual(calls, ["parse", "clip-text", `clip-rerank:${movie}`]);

  const failingKey = randomUUID();
  const failingBody = { ...mixedBody, query: "video verifier failure" };
  const failure = await request({ token, key: failingKey, body: failingBody });
  assert.equal(failure.status, 422, JSON.stringify(failure.body));
  assert.equal(failure.body.error.code, "retrieval_policy_unverifiable");
  assert.equal(failure.body.data, undefined);
  calls.length = 0;
  const failureReplay = await request({ token, key: failingKey, body: failingBody });
  assert.equal(failureReplay.status, 422);
  assert.equal(failureReplay.body.error.code, failure.body.error.code);
  assert.deepEqual(calls, []);

  const beforeRetirement = await clipRepository.getLegacyImageRetirementState({ userId: owner });
  assert.equal(beforeRetirement.state, "serving");
  const quiescing = await clipRepository.quiesceLegacyImages({ userId: owner });
  assert.equal(quiescing.state, "quiescing");
  const retired = await clipRepository.purgeLegacyImages({ userId: owner });
  assert.equal(retired.state, "purged");
  const legacy = await query("SELECT source_kind, media_asset_id FROM media_retrieval_segments WHERE user_id = ?", [owner]);
  assert.deepEqual(legacy, [{ source_kind: "video-frame", media_asset_id: movie }]);
  const stillMixed = await request({ token, body: mixedBody });
  assert.equal(stillMixed.status, 200, JSON.stringify(stillMixed.body));
  assert.equal(stillMixed.body.data.method, "chinese-clip-mixed-v1");
  assert.deepEqual(stillMixed.body.data.results, mixed.body.data.results);
  const newPicture = await insertAsset(owner, "image");
  const uploaded = await request({
    token, path: `/api/station/media-assets/${newPicture}/upload-complete`,
    body: { storageKey: `test-only/${newPicture}` },
  });
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));
  assert.equal(uploaded.body.data.id, newPicture);
  assert.deepEqual(uploaded.body.indexing, { queued: true, method: "chinese-clip-image-v1" });
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_jobs WHERE user_id = ? AND job_type = 'index'", [owner]), []);
  const newClaim = await clipRepository.claimNextImage({ workerId: "post-retirement-worker", userIds: [owner] });
  assert.equal(newClaim.mediaAssetId, newPicture);
  assert.equal(await clipRepository.completeImage({ job: newClaim, vector: clipVector }), true);

  const disabled = createMediaRetrievalUserService({ ...serviceDependencies, clipProvider: null, clipUserIds: [] });
  const requestWithoutClip = await startApi(t, disabled);
  calls.length = 0;
  for (const kind of ["image", "video", null]) {
    const disabledSearch = await requestWithoutClip({ token, body: { ...mixedBody, kind } });
    assert.equal(disabledSearch.status, 503, JSON.stringify(disabledSearch.body));
    assert.equal(disabledSearch.body.error.code, "retrieval_service_unavailable");
  }
  assert.deepEqual(calls, []);
});

test("the real media Worker indexes an owned photo with the local encoder and serves it through authenticated search", {
  skip: (!enabled || !realEncoderUrl && !realEncoderImage) &&
    "set the HTTP integration gate plus MEDIA_RETRIEVAL_CLIP_REAL_TEST_URL and MEDIA_RETRIEVAL_CLIP_REAL_TEST_IMAGE",
}, async t => {
  assert.ok(isMediaRetrievalClipBaseUrl(realEncoderUrl), "encoder must use a numeric loopback HTTP origin");
  assert.ok(realEncoderImage, "supply an authorized public JPEG fixture");
  const bytes = await readFile(realEncoderImage);
  const requests = [];
  const modelCalls = [];
  const encoderOrigin = new URL(realEncoderUrl).origin;
  const modelBaseUrl = "https://example.invalid/v1";
  const modelEndpoint = `${modelBaseUrl}/responses`;
  const searchBody = { query: "一只皮肤有褶皱的无毛小猫", kind: "image" };
  const longQuery = "猫".repeat(96);
  const localProvider = createMediaRetrievalClipProvider({
    baseUrl: encoderOrigin, modelBaseUrl, apiKey: "test-only", model: albumModel,
    fetchImpl: (url, options) => {
      const endpoint = new URL(url);
      if (endpoint.href === modelEndpoint) {
        assert.equal(options.headers.Authorization, "Bearer test-only");
        const { model, stream, input } = JSON.parse(options.body);
        assert.equal(model, albumModel);
        assert.equal(stream, true);
        if (typeof input === "string") {
          modelCalls.push("parse");
          const { source } = JSON.parse(input.split("\n\n").at(-1));
          assert.ok([searchBody.query, longQuery].includes(source));
          return completedModelResponse({ spans: [{ text: source, role: "visual" }], parseConfidence: "high" });
        }
        modelCalls.push("rerank");
        const [text, image] = input[0].content;
        const evidenceRequest = JSON.parse(text.text.split("\n\n").at(-1));
        assert.equal(evidenceRequest.query, searchBody.query);
        assert.equal(image.type, "input_image");
        assert.match(image.image_url, /^data:image\/webp;base64,/u);
        return completedModelResponse({ matches: [{ candidateKey: "c0", relevance: "high",
          constraintEvidence: evidenceRequest.visualConstraints.map(({ constraintIndex }) => ({
            constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
          })) }] });
      }
      assert.equal(endpoint.origin, encoderOrigin, "no external dispatch is allowed");
      requests.push(endpoint.pathname);
      return fetch(url, options);
    },
  });
  await localProvider.checkReady();
  const { owner, token, repository } = await setupDatabase(t);
  const picture = await insertAsset(owner, "image");
  await query("UPDATE station_media_assets SET mime_type='image/jpeg', byte_size=? WHERE id=? AND user_id=?",
    [bytes.length, picture, owner]);
  const clipRepository = createMediaRetrievalClipRepository({
    query, withTransaction, modelRevision: CLIP_IMAGE_ENCODER.revision,
  });
  await clipRepository.startBackfill({ userId: owner });

  const loadOwnedMediaBytes = async ({ asset }) => {
    assert.equal(asset.id || asset.mediaAssetId, picture);
    assert.equal(asset.userId, owner);
    return { bytes, mimeType: "image/jpeg" };
  };
  const controller = new AbortController();
  const workerId = `clip-http-fixture-${randomUUID()}`;
  const worker = runMediaRetrievalWorker({
    repository,
    media: { loadOwnedMediaBytes, deleteEphemeralProviderObject: () => assert.fail("unexpected external cleanup") },
    imageClip: { repository: clipRepository, provider: localProvider, userIds: [owner] },
    signal: controller.signal, pollMs: 50, workerId,
  });
  // Surface an early rejection when polling ends or when cleanup awaits Worker shutdown.
  let workerFailure = null;
  const stopped = worker.catch(error => { workerFailure = error; });
  try {
    const deadline = Date.now() + 30_000;
    let current = await clipRepository.getAccountState({ userId: owner });
    while (!current.complete && Date.now() < deadline) {
      if (workerFailure) throw workerFailure;
      await delay(30);
      current = await clipRepository.getAccountState({ userId: owner });
    }
    assert.equal(current.indexedAssets, 1, JSON.stringify(current));
  } finally {
    controller.abort();
    await stopped;
  }
  if (workerFailure) throw workerFailure;
  const active = await clipRepository.activateAccount({ userId: owner });
  assert.equal(active.state, "active");
  assert.equal(requests.filter(path => path.endsWith("/embed/image")).length, 1);
  assert.deepEqual(modelCalls, []);

  const service = createMediaRetrievalUserService({
    repository, clipRepository, clipProvider: localProvider,
    clipUserIds: [owner],
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
    resolveCandidateVisuals: createMediaRetrievalVisualResolver({
      repository, media: { loadOwnedMediaBytes, normalizeImageForReranking,
        extractVideoFramesAtTimestamps: () => assert.fail("image path must not request video extraction") },
    }),
  });
  const request = await startApi(t, service);
  const result = await request({ token, body: searchBody });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.method, "chinese-clip-image-v1");
  assert.deepEqual(result.body.data.results.map(item => item.mediaAssetId), [picture]);
  const long = await request({ token, body: { ...searchBody, query: longQuery } });
  assert.equal(long.status, 422, JSON.stringify(long.body));
  assert.equal(long.body.error.code, "retrieval_query_too_long");
  assert.equal(requests.filter(path => path.endsWith("/embed/text")).length, 2);
  assert.deepEqual(modelCalls, ["parse", "rerank", "parse"]);
});

test("CLIP-only Worker indexes real video frames and authenticates seekable video and mixed search without the legacy provider", {
  skip: (!enabled || !realEncoderVideoEnabled) &&
    "set the HTTP integration gate, MEDIA_RETRIEVAL_CLIP_REAL_TEST_VIDEO=1 and MEDIA_RETRIEVAL_CLIP_REAL_TEST_URL with ffmpeg/ffprobe installed",
  timeout: 110_000,
}, async t => {
  assert.ok(isMediaRetrievalClipBaseUrl(realEncoderUrl), "encoder must use a numeric loopback HTTP origin");
  const fixtureDir = await mkdtemp(join(tmpdir(), "media-retrieval-clip-http-"));
  t.after(() => rm(fixtureDir, { recursive: true, force: true }));
  const videoPath = join(fixtureDir, "two-scenes.mp4");
  await promisify(execFile)("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=128x96:d=1:r=18",
    "-f", "lavfi", "-i", "color=c=blue:s=128x96:d=3:r=18",
    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0", "-pix_fmt", "yuv420p",
    "-c:v", "mpeg4", "-movflags", "+faststart", "-y", videoPath,
  ], { timeout: 20_000 });
  const videoBytes = await readFile(videoPath);
  const photoBytes = await sharp({ create: { width: 128, height: 96, channels: 3, background: "blue" } }).jpeg().toBuffer();
  const modelBaseUrl = "https://example.invalid/v1";
  const encoderOrigin = new URL(realEncoderUrl).origin;
  const modelCalls = [];
  const requests = [];
  const localProvider = createMediaRetrievalClipProvider({
    baseUrl: encoderOrigin, modelBaseUrl, apiKey: "test-only", model: albumModel,
    fetchImpl: async (url, options) => {
      const endpoint = new URL(url);
      if (endpoint.href === `${modelBaseUrl}/responses`) {
        assert.equal(options.headers.Authorization, "Bearer test-only");
        const { model, stream, input } = JSON.parse(options.body);
        assert.equal(model, albumModel);
        assert.equal(stream, true);
        if (typeof input === "string") {
          modelCalls.push("parse");
          const { source } = JSON.parse(input.split("\n\n").at(-1));
          return completedModelResponse({ spans: [{ text: source, role: "visual" }], parseConfidence: "high" });
        }
        const [text, image] = input[0].content;
        const { visualConstraints } = JSON.parse(text.text.split("\n\n").at(-1));
        assert.match(image.image_url, /^data:image\/webp;base64,/u);
        const { channels } = await sharp(Buffer.from(image.image_url.split(",")[1], "base64")).stats();
        const isBlue = channels[2].mean > channels[0].mean + 100;
        modelCalls.push(isBlue ? "verify-blue" : "verify-red");
        return completedModelResponse({ matches: isBlue ? [{ candidateKey: "c0", relevance: "high",
          constraintEvidence: visualConstraints.map(({ constraintIndex }) => ({
            constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
          })) }] : [] });
      }
      assert.equal(endpoint.origin, encoderOrigin, "no external dispatch is allowed");
      requests.push(endpoint.pathname);
      return fetch(url, options);
    },
  });
  await localProvider.checkReady();

  const { owner, token, repository, users } = await setupDatabase(t);
  const outsider = await insertUser();
  users.push(outsider);
  await repository.enableMediaRetrievalProfile({ userId: outsider, consentVersion });
  const { token: outsiderToken } = await createSessionForUser(outsider);
  const photo = await insertAsset(owner, "image");
  const video = await insertAsset(owner, "video");
  const consentVideo = await insertAsset(owner, "video");
  const sourceBytes = new Map([
    [photo, { bytes: photoBytes, mimeType: "image/jpeg" }],
    [video, { bytes: videoBytes, mimeType: "video/mp4" }],
    [consentVideo, { bytes: videoBytes, mimeType: "video/mp4" }],
  ]);
  const album = randomUUID();
  const consentAlbum = randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title) VALUES(?,?,'Synthetic media'),(?,?,'Synthetic consent media')",
    [album, owner, consentAlbum, owner]);
  for (const [id, { bytes, mimeType }] of sourceBytes) {
    await query("UPDATE station_media_assets SET mime_type=?, byte_size=?, album_id=? WHERE id=? AND user_id=?",
      [mimeType, bytes.length, id === consentVideo ? consentAlbum : album, id, owner]);
  }
  const clipRepository = createMediaRetrievalClipRepository({ query, withTransaction, modelRevision: CLIP_IMAGE_ENCODER.revision });
  const clipVideoRepository = createMediaRetrievalClipVideoRepository({ query, withTransaction, modelRevision: CLIP_IMAGE_ENCODER.revision });
  await clipRepository.startBackfill({ userId: owner });

  const loadOwnedMediaBytes = async ({ asset }) => {
    assert.equal(asset.userId, owner);
    const source = sourceBytes.get(asset.id || asset.mediaAssetId);
    assert.ok(source);
    return source;
  };
  const controller = new AbortController();
  let workerFailure = null;
  const worker = runMediaRetrievalWorker({
    repository,
    media: { loadOwnedMediaBytes, extractRepresentativeFrames,
      deleteEphemeralProviderObject: () => assert.fail("unexpected external cleanup") },
    imageClip: { repository: clipRepository, videoRepository: clipVideoRepository, provider: localProvider, userIds: [owner] },
    signal: controller.signal, pollMs: 100, workerId: `clip-video-http-${randomUUID()}`,
  }).catch(error => { workerFailure = error; });
  const readiness = async () => Promise.all([
    clipRepository.getAccountState({ userId: owner }), clipVideoRepository.getVideoAccountState({ userId: owner }),
  ]);
  try {
    const deadline = Date.now() + 55_000;
    let states = await readiness();
    while (states.some(state => !state.complete) && Date.now() < deadline) {
      if (workerFailure) throw workerFailure;
      await delay(100);
      states = await readiness();
    }
    assert.deepEqual(states.map(state => state.indexedAssets), [1, 2], JSON.stringify(states));
  } finally {
    controller.abort();
    await worker;
  }
  if (workerFailure) throw workerFailure;
  assert.equal((await clipRepository.activateAccount({ userId: owner })).state, "active");
  assert.deepEqual(modelCalls, []);
  const frames = await query(`SELECT timestamp_ms, vector_dims(embedding) AS dimension
    FROM media_retrieval_clip_video_frames WHERE user_id=? AND media_asset_id=? ORDER BY timestamp_ms`, [owner, video]);
  assert.equal(frames.length, 6);
  assert.ok(frames.every(frame => frame.dimension === 512));
  assert.equal(requests.filter(path => path.endsWith("/embed/image")).length, frames.length * 2 + 1);

  const service = createMediaRetrievalUserService({
    repository, clipRepository, clipVideoRepository, clipProvider: localProvider,
    clipUserIds: [owner],
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
    resolveCandidateVisuals: createMediaRetrievalVisualResolver({
      repository, media: { loadOwnedMediaBytes, normalizeImageForReranking, extractVideoFramesAtTimestamps },
    }),
  });
  const request = await startApi(t, service, 25_000);
  const body = { query: "一整片蓝色画面", albumId: album, limit: 2 };
  assert.equal((await request({ body: { ...body, kind: "video" } })).status, 401);
  const unlisted = await request({ token: outsiderToken, body: { ...body, kind: "video" } });
  assert.equal(unlisted.status, 503, JSON.stringify(unlisted.body));
  assert.deepEqual(modelCalls, []);

  const videoKey = randomUUID();
  const videoResult = await request({ token, key: videoKey, body: { ...body, kind: "video" } });
  assert.equal(videoResult.status, 200, JSON.stringify(videoResult.body));
  assert.equal(videoResult.body.data.method, "chinese-clip-video-v1");
  const [{ mediaAssetId, matchedFrameTimestampMs }] = videoResult.body.data.results;
  assert.equal(mediaAssetId, video);
  assert.ok(Number.isInteger(matchedFrameTimestampMs) && matchedFrameTimestampMs >= 1000 && matchedFrameTimestampMs < 4000);
  assert.ok(frames.some(frame => frame.timestamp_ms === matchedFrameTimestampMs));
  assert.deepEqual(await request({ token, key: videoKey, body: { ...body, kind: "video" } }), videoResult);
  const mixed = await request({ token, body });
  assert.equal(mixed.status, 200, JSON.stringify(mixed.body));
  assert.equal(mixed.body.data.method, "chinese-clip-mixed-v1");
  assert.deepEqual(mixed.body.data.results.map(item => [item.mediaAssetId, item.kind]), [[photo, "image"], [video, "video"]]);
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_jobs WHERE user_id = ? AND job_type = 'index'", [owner]), []);

  const deleted = await request({ token, path: `/api/station/media-assets/${video}`, method: "DELETE" });
  assert.equal(deleted.status, 204, JSON.stringify(deleted.body));
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_clip_video_frames WHERE user_id=? AND media_asset_id=?", [owner, video]), []);
  const deletedReplay = await request({ token, key: videoKey, body: { ...body, kind: "video" } });
  assert.equal(deletedReplay.status, 200, JSON.stringify(deletedReplay.body));
  assert.deepEqual(deletedReplay.body.data.results, []);
  const freshlyEmpty = await request({ token, body: { ...body, kind: "video" } });
  assert.equal(freshlyEmpty.status, 200, JSON.stringify(freshlyEmpty.body));
  assert.deepEqual(freshlyEmpty.body.data.results, []);
  const consentIndex = await query("SELECT 1 FROM media_retrieval_clip_video_frames WHERE user_id=? AND media_asset_id=?",
    [owner, consentVideo]);
  assert.equal(consentIndex.length, 6);
  const revoked = await request({ token, path: "/api/station/media-retrieval/index", method: "DELETE" });
  assert.equal(revoked.status, 202, JSON.stringify(revoked.body));
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_clip_images WHERE user_id=?", [owner]), []);
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_clip_video_frames WHERE user_id=?", [owner]), []);
  const [remainingAsset] = await query("SELECT status FROM station_media_assets WHERE id=? AND user_id=?", [consentVideo, owner]);
  assert.equal(remainingAsset.status, "uploaded");
  const callsBeforeRevoked = modelCalls.length;
  for (const kind of [null, "video"]) {
    const revokedSearch = await request({ token, body: { ...body, kind, albumId: consentAlbum } });
    assert.equal(revokedSearch.status, 409, JSON.stringify(revokedSearch.body));
    assert.equal(revokedSearch.body.error.code, "retrieval_consent_required");
  }
  assert.equal(modelCalls.length, callsBeforeRevoked);
  assert.deepEqual(await query("SELECT 1 FROM media_retrieval_jobs WHERE user_id = ? AND job_type = 'index'", [owner]), []);
});
