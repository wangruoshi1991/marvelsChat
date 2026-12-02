import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test, { before, after, beforeEach } from "node:test";
import express from "express";
import { getAgent } from "../../agents/registry.js";
import { assertAgentProductEntitlement } from "../src/ai-agent-access.js";
import { createAlbumChangePreviewService } from "../src/album-change-preview-service.js";
import { authenticate, hashToken } from "../src/auth.js";
import { sourceMessageSnapshot } from "../src/chat-content-provenance.js";
import { closeDatabase, query, withTransaction } from "../src/db.js";
import { createProductCatalogRepository } from "../src/product-catalog-repository.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { registerAlbumChangePreviewRoutes } from "../src/routes/album-change-preview-routes.js";
import { registerStationMediaRoutes } from "../src/routes/station-media-routes.js";
import { createStationAlbum } from "../src/station-library-repository.js";
import { cleanupPublishedAgentConsent, seedPublishedAgentConsent } from "./helpers/agent-publishing-fixture.js";

const enabled = process.env.RUN_ALBUM_CHANGES_POSTGRES === "1";
const integration = (name, run) => test(name, { skip: !enabled && "Requires migrated disposable loopback *_migration_test PostgreSQL" }, run);
const service = createAlbumChangePreviewService({ isEnabled: () => changesEnabled, loadAgent: async id => {
  const agent = await getAgent(id);
  return versionOverride ? { ...agent, version: versionOverride } : agent;
} });
const catalog = createProductCatalogRepository();
const users = [];
const publications = [];
let server, baseUrl, changesEnabled, versionOverride;

async function createOwner() {
  const userId = randomUUID();
  const threadId = randomUUID();
  const sessionId = randomUUID();
  const token = randomUUID();
  users.push(userId);
  await query(`INSERT INTO users (id, email, password_hash, display_name, ai_id)
    VALUES (?, ?, 'test-only', ?, ?)`,
  [userId, `${userId}@example.invalid`, `Album owner ${userId}`, String(randomInt(100_000_000_000, 999_999_999_999))]);
  await query(`INSERT INTO chat_threads(id, user_id, title, agent_id, kind)
    VALUES (?, ?, 'Album Agent', 'album-manager', 'agent')`, [threadId, userId]);
  await query(`INSERT INTO auth_sessions(id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, clock_timestamp() + INTERVAL '1 hour')`, [sessionId, userId, hashToken(token)]);
  const publication = await seedPublishedAgentConsent({ userId, agentKeys: ["album-manager"] });
  publications.push(publication);
  const agent = await getAgent("album-manager");
  const entitlement = await assertAgentProductEntitlement({ userId, agent });
  return { userId, threadId, sessionId, token, authority: { agentId: agent.key, agentVersion: agent.version, entitlement }, agent };
}

async function prepare(owner, options, { missingBinding = false, historicalSource = false } = {}) {
  const { userId, threadId, authority } = owner;
  const inputMessageId = randomUUID();
  const outputMessageId = randomUUID();
  return withTransaction(async connection => {
    await connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`specialist-message:${userId}:${threadId}`]);
    await service.supersedePendingInTransaction({ connection, userId, threadId });
    const historyId = randomUUID();
    const sources = [];
    if (historicalSource) {
      const [past] = await connection.query(`INSERT INTO chat_messages(id,user_id,thread_id,sender_type,sender_name,content,created_at)
        VALUES (?,?,?,'user','Owner','Original context',clock_timestamp()-INTERVAL '1 microsecond') RETURNING id,sender_type,content`,
      [historyId, userId, threadId]);
      sources.push(sourceMessageSnapshot(past));
    }
    const [input] = await connection.query(`INSERT INTO chat_messages(id,user_id,thread_id,sender_type,sender_name,content,created_at)
      VALUES (?,?,?,'user','Owner','Please rename',clock_timestamp()) RETURNING id,sender_type,content`, [inputMessageId, userId, threadId]);
    sources.push(sourceMessageSnapshot(input));
    const preview = await service.prepareInTransaction({ connection, userId, threadId, inputMessageId, authority, sources, ...options });
    if (!preview) return null;
    await connection.query(`INSERT INTO chat_messages(id,user_id,thread_id,sender_type,sender_name,content,metadata)
      VALUES (?,?,?,'agent','Album Agent','Please confirm',?::jsonb)`, [outputMessageId, userId, threadId,
      JSON.stringify(missingBinding ? {} : { albumChangePreview: { version: 1, id: preview.id } })]);
    await service.bindOutputInTransaction(connection, { previewId: preview.id, outputMessageId });
    return { id: preview.id, inputMessageId, outputMessageId, historyId };
  });
}

async function call(owner, id, operation, body, { contract = "1", drop = false } = {}) {
  const response = await fetch(`${baseUrl}/api/album-change-previews/${id}${operation ? `/${operation}` : ""}`, {
    method: operation ? "POST" : "GET",
    headers: {
      ...(owner ? { Authorization: `Bearer ${owner.token}` } : {}),
      ...(contract ? { "X-Miaoxun-Album-Changes": contract } : {}),
      ...(drop ? { "X-Drop-Receipt": "yes" } : {}),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return { status: response.status, ...await response.json() };
}
const readEvents = albumId => query("SELECT payload FROM usage_events WHERE event_type = 'station.album.update' AND target_id = ?", [albumId]);
const readAlbum = async albumId => (await query("SELECT title, description, visibility FROM station_albums WHERE id = ?", [albumId]))[0];
const confirmation = dto => ({ revision: dto.revision, snapshotHash: dto.snapshotHash, idempotencyKey: `album-change:${dto.id}:${dto.revision}` });
const code = response => response.error?.details?.code;

async function ownerWithProposal(extra = {}) {
  const owner = await createOwner();
  const album = await createStationAlbum({ userId: owner.userId, title: "Before", description: "Keep", visibility: "friends" });
  const preview = await prepare(owner, { albumId: album.id, newTitle: "After" }, extra);
  assert.ok(preview);
  const { status, data } = await call(owner, preview.id);
  assert.equal(status, 200);
  return { owner, album, preview, data, confirm: confirmation(data) };
}

before(async () => {
  if (!enabled) return;
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  assert.match(url.pathname, /_migration_test$/);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    if (req.get("X-Drop-Receipt") === "yes") res.json = () => req.socket.destroy();
    next();
  });
  const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  registerAlbumChangePreviewRoutes(app, { authenticate, service, asyncHandler });
  registerStationMediaRoutes(app, { authenticate, asyncHandler });
  app.use(createRequestErrorHandler({ production: true, logger: { error() {} } }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => { changesEnabled = true; versionOverride = null; });
after(async () => {
  if (!enabled) return;
  if (server) await new Promise(resolve => server.close(resolve));
  await cleanupPublishedAgentConsent({ userIds: users });
  await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [users]);
  for (const fixture of publications.reverse()) await fixture.cleanup();
  await closeDatabase();
});

integration("preview is immutable, owner-only and usable only through the negotiated API", async () => {
  const { owner, album, preview, data, confirm } = await ownerWithProposal();
  const second = await createOwner();
  assert.equal(data.status, "pending");
  assert.deepEqual(data.snapshot, { albumId: album.id, oldTitle: "Before", newTitle: "After", visibility: "friends" });
  assert.deepEqual(data.allowedActions, ["confirm", "reject"]);
  assert.equal(data.threadId, owner.threadId);
  assert.equal(data.outputMessageId, preview.outputMessageId);
  assert.equal(data.result, null);
  assert.equal(await call(null, preview.id).then(value => value.status), 401);
  for (const contract of [null, "2"]) assert.equal(await call(owner, preview.id, null, undefined, { contract }).then(value => value.status), 426);
  for (const operation of [null, "confirm", "reject"]) {
    const body = operation === "confirm" ? confirm : operation === "reject" ? { revision: data.revision } : undefined;
    assert.equal(await call(second, preview.id, operation, body).then(value => value.status), 404);
  }
  assert.equal(await call(owner, preview.id, "confirm", { ...confirm, newTitle: "changed in request" }).then(value => value.status), 400);
  assert.equal(await call(owner, preview.id, "confirm", { ...confirm, snapshotHash: "a".repeat(64) }).then(value => value.status), 409);
  await assert.rejects(query("UPDATE album_change_previews SET new_title = 'tampered' WHERE id = ?", [preview.id]), { code: "23514" });
  await assert.rejects(query("UPDATE album_change_previews SET revision = 8 WHERE id = ?", [preview.id]), { code: "23514" });
  assert.equal((await readAlbum(album.id)).title, "Before");
  assert.deepEqual(await readEvents(album.id), []);
});

integration("only an exact unique owned album name or an explicitly selected owner ID can produce a preview", async () => {
  const owner = await createOwner();
  const other = await createOwner();
  const foreign = await createStationAlbum({ userId: other.userId, title: "Other", visibility: "public" });
  const album = await createStationAlbum({ userId: owner.userId, title: "Same" });
  await createStationAlbum({ userId: owner.userId, title: "Same" });
  assert.equal(await prepare(owner, { albumId: foreign.id, newTitle: "After" }), null);
  assert.equal(await prepare(owner, { albumTitle: "Other", newTitle: "After" }), null);
  assert.equal(await prepare(owner, { albumTitle: "same", newTitle: "After" }), null);
  assert.equal(await prepare(owner, { albumTitle: "Same", newTitle: "After" }), null);
  assert.equal(await prepare(owner, { albumId: album.id, newTitle: " Same " }), null);
  const preview = await prepare(owner, { albumId: album.id, albumTitle: "Same", newTitle: "After" });
  assert.equal((await call(owner, preview.id)).data.snapshot.albumId, album.id);
  const unique = await createStationAlbum({ userId: owner.userId, title: "Unique" });
  const found = await prepare(owner, { albumTitle: "Unique", newTitle: "After" });
  assert.equal((await call(owner, found.id)).data.snapshot.albumId, unique.id);
  assert.equal((await call(owner, preview.id)).data.status, "superseded");
  assert.deepEqual(await readEvents(album.id), []);
});

integration("output binding failure rolls back the entire proposal", async () => {
  const owner = await createOwner();
  const album = await createStationAlbum({ userId: owner.userId, title: "Before" });
  await assert.rejects(prepare(owner, { albumId: album.id, newTitle: "After" }, { missingBinding: true }),
    { details: { code: "ALBUM_CHANGE_CHANGED" } });
  assert.deepEqual(await query("SELECT id FROM album_change_previews WHERE user_id = ?", [owner.userId]), []);
  assert.deepEqual(await query("SELECT id FROM chat_messages WHERE user_id = ? AND sender_type = 'user'", [owner.userId]), []);
});

integration("lost receipts and concurrent same-key confirmations rename once and replay only a minimal receipt", async () => {
  const { owner, album, preview, data, confirm } = await ownerWithProposal();
  await assert.rejects(call(owner, preview.id, "confirm", confirm, { drop: true }), TypeError);
  const replays = await Promise.all([call(owner, preview.id, "confirm", confirm), call(owner, preview.id, "confirm", confirm)]);
  assert.equal(replays[0].status, 200);
  assert.deepEqual(replays[0], replays[1]);
  const receipt = replays[0].data;
  assert.deepEqual(receipt, { ...data, revision: 2, status: "confirmed", snapshot: null, allowedActions: [], result: { albumId: album.id } });
  assert.deepEqual(await readAlbum(album.id), { title: "After", description: "Keep", visibility: "friends" });
  assert.deepEqual(await readEvents(album.id), [{ payload: { visibility: "friends", changePreviewId: preview.id } }]);
  assert.equal(await call(owner, preview.id, "confirm", { ...confirm, idempotencyKey: randomUUID() }).then(value => value.status), 409);
  await query("UPDATE user_agents SET enabled = false WHERE user_id = ? AND agent_id = 'album-manager'", [owner.userId]);
  assert.deepEqual((await call(owner, preview.id, "confirm", confirm)).data, receipt);
  assert.deepEqual((await call(owner, preview.id)).data, receipt);
});

integration("concurrent first confirmations serialize and one confirmation event commits", async () => {
  const { owner, album, preview, confirm } = await ownerWithProposal();
  const results = await Promise.all([call(owner, preview.id, "confirm", confirm), call(owner, preview.id, "confirm", confirm)]);
  assert.deepEqual(results.map(value => value.status), [200, 200]);
  assert.deepEqual(results[0].data, results[1].data);
  assert.equal((await readEvents(album.id)).length, 1);
});

integration("an audit failure rolls back title and confirmation state before safe retry", async () => {
  const { owner, album, preview, confirm } = await ownerWithProposal();
  await query(`ALTER TABLE usage_events ADD CONSTRAINT test_album_preview_audit_unavailable
    CHECK (event_type <> 'station.album.update' OR jsonb_extract_path_text(payload, 'changePreviewId') IS NULL) NOT VALID`);
  try {
    assert.equal(await call(owner, preview.id, "confirm", confirm).then(value => value.status), 500);
    assert.equal((await readAlbum(album.id)).title, "Before");
    assert.equal((await call(owner, preview.id)).data.status, "pending");
    assert.deepEqual(await readEvents(album.id), []);
  } finally {
    await query("ALTER TABLE usage_events DROP CONSTRAINT test_album_preview_audit_unavailable");
  }
  assert.equal(await call(owner, preview.id, "confirm", confirm).then(value => value.status), 200);
  assert.equal((await readAlbum(album.id)).title, "After");
  assert.equal((await readEvents(album.id)).length, 1);
});

integration("cancel, operational pause and session revocation never write a rename", async () => {
  const { owner, album, preview, data, confirm } = await ownerWithProposal();
  changesEnabled = false;
  const paused = await call(owner, preview.id, "confirm", confirm);
  assert.equal(paused.status, 503);
  assert.equal(code(paused), "ALBUM_CHANGES_UNAVAILABLE");
  const pausedPreview = (await call(owner, preview.id)).data;
  assert.equal(pausedPreview.status, "pending");
  assert.deepEqual(pausedPreview.allowedActions, ["reject"]);
  await query("UPDATE auth_sessions SET revoked_at = clock_timestamp() WHERE id = ?", [owner.sessionId]);
  assert.equal(await call(owner, preview.id, "confirm", confirm).then(value => value.status), 401);
  const newToken = randomUUID();
  await query(`INSERT INTO auth_sessions(id,user_id,token_hash,expires_at)
    VALUES (?,?,?,clock_timestamp()+INTERVAL '1 hour')`, [randomUUID(), owner.userId, hashToken(newToken)]);
  const current = { ...owner, token: newToken };
  const reject = { revision: data.revision };
  const canceled = await call(current, preview.id, "reject", reject);
  assert.equal(canceled.status, 200);
  assert.equal(canceled.data.status, "rejected");
  assert.equal(canceled.data.snapshot, null);
  assert.deepEqual(await call(current, preview.id, "reject", reject), canceled);
  assert.equal(await call(current, preview.id, "confirm", confirm).then(value => value.status), 409);
  assert.equal((await readAlbum(album.id)).title, "Before");
  assert.deepEqual(await readEvents(album.id), []);
});

integration("expired, superseded, stale microsecond version, and changed visibility invalidate pending writes", async () => {
  for (const scenario of ["expired", "superseded", "version", "visibility", "deleted"]) {
    const { owner, album, preview, confirm } = await ownerWithProposal();
    if (scenario === "expired") {
      // Rebase wall clock via a transaction-local initial fixture row update,
      // retaining exactly the same production state transition on request.
      await query("ALTER TABLE album_change_previews DISABLE TRIGGER trg_protect_album_change_preview");
      try {
        await query("UPDATE album_change_previews SET expires_at = clock_timestamp() - INTERVAL '1 second' WHERE id = ?", [preview.id]);
      } finally {
        await query("ALTER TABLE album_change_previews ENABLE TRIGGER trg_protect_album_change_preview");
      }
    } else if (scenario === "superseded") {
      await withTransaction(connection => service.supersedePendingInTransaction({ connection, userId: owner.userId, threadId: owner.threadId }));
    } else if (scenario === "version") {
      await query("ALTER TABLE station_albums DISABLE TRIGGER trg_station_albums_touch_updated_at");
      try {
        await query("UPDATE station_albums SET updated_at = updated_at + INTERVAL '1 microsecond' WHERE id = ?", [album.id]);
      } finally {
        await query("ALTER TABLE station_albums ENABLE TRIGGER trg_station_albums_touch_updated_at");
      }
    } else if (scenario === "visibility") {
      await query("UPDATE station_albums SET visibility = 'public' WHERE id = ?", [album.id]);
    } else {
      await query("UPDATE station_albums SET deleted_at = clock_timestamp() WHERE id = ?", [album.id]);
    }
    const denied = await call(owner, preview.id, "confirm", confirm);
    assert.equal(denied.status, 409);
    assert.equal(code(denied), scenario === "expired" ? "ALBUM_CHANGE_EXPIRED" : "ALBUM_CHANGE_CHANGED");
    const terminal = (await call(owner, preview.id)).data;
    assert.equal(terminal.status, ["expired", "superseded"].includes(scenario) ? scenario : "changed");
    assert.equal(terminal.snapshot, null);
    assert.equal((await readAlbum(album.id)).title, "Before");
    assert.deepEqual(await readEvents(album.id), []);
  }
});

integration("hidden or changed source messages and any later admitted input prevent confirmation", async () => {
  for (const scenario of ["recalled-input", "deleted-output", "changed-history", "later-recalled"]) {
    const { owner, album, preview, confirm } = await ownerWithProposal({ historicalSource: true });
    if (scenario === "recalled-input") await query("UPDATE chat_messages SET recalled_at = clock_timestamp() WHERE id = ?", [preview.inputMessageId]);
    if (scenario === "deleted-output") await query("UPDATE chat_messages SET deleted_at = clock_timestamp() WHERE id = ?", [preview.outputMessageId]);
    if (scenario === "changed-history") await query("UPDATE chat_messages SET content = 'Different' WHERE id = ?", [preview.historyId]);
    if (scenario === "later-recalled") await query(`INSERT INTO chat_messages(id,user_id,thread_id,sender_type,sender_name,content,created_at,recalled_at)
      VALUES (?,?,?,'user','Owner','Do something else',clock_timestamp(),clock_timestamp())`, [randomUUID(), owner.userId, owner.threadId]);
    const denied = await call(owner, preview.id, "confirm", confirm);
    assert.equal(denied.status, scenario === "deleted-output" ? 404 : 409);
    assert.equal((await readAlbum(album.id)).title, "Before");
    assert.deepEqual(await readEvents(album.id), []);
  }
});

integration("revoked or reconsented authority, changed runtime, and paused publication invalidate the original confirmation intent", async () => {
  for (const scenario of ["projection", "reconsent", "runtime", "product"]) {
    const { owner, album, preview, confirm } = await ownerWithProposal();
    const { productId, productVersionId } = owner.authority.entitlement;
    if (scenario === "projection") await query("UPDATE user_agents SET enabled = false WHERE user_id = ? AND agent_id = 'album-manager'", [owner.userId]);
    if (scenario === "reconsent") {
      await catalog.disableEntitlement({ userId: owner.userId, productId, productVersionId, idempotencyKey: randomUUID() });
      await catalog.createEntitlement({ userId: owner.userId, productId, productVersionId,
        grantedScopes: owner.agent.permissions, consentVersion: "reconsented", idempotencyKey: randomUUID() });
    }
    if (scenario === "runtime") versionOverride = "99.0.0";
    if (scenario === "product") await catalog.transitionProduct({ productId, productVersionId, toStatus: "paused" });
    try {
      const denied = await call(owner, preview.id, "confirm", confirm);
      assert.equal(denied.status, 403);
      assert.equal(code(denied), "ALBUM_CHANGE_ACCESS_REVOKED");
      assert.equal((await call(owner, preview.id)).data.status, "revoked");
      assert.equal((await readAlbum(album.id)).title, "Before");
      assert.deepEqual(await readEvents(album.id), []);
    } finally {
      versionOverride = null;
      if (scenario === "product") await catalog.transitionProduct({ productId, productVersionId, toStatus: "published" });
    }
  }
});

const mediaEvent = { move_photo: "station.media.update", append_tags: "station.media.tags.update" };
const privateAlbum = (owner, title) => createStationAlbum({ userId: owner.userId, title, visibility: "private" });

async function createPhoto(owner, {
  albumId = null, tags = ["旧标签", "Work"], kind = "image", status = "uploaded",
} = {}) {
  const id = randomUUID();
  await query(`INSERT INTO station_media_assets
    (id,user_id,album_id,kind,status,original_filename,caption,storage_provider,storage_key,mime_type,byte_size,tags,metadata)
    VALUES (?,?,?,?,?,'示例.jpg','Keep caption','local',?,'image/jpeg',321,?::jsonb,'{"uploadEtag":"keep", "other":true}')`,
  [id, owner.userId, albumId, kind, status, `isolated/photo/${id}`, JSON.stringify(tags)]);
  return id;
}

async function readPhoto(mediaId) {
  const [photo] = await query(`SELECT album_id, caption, tags, metadata, storage_provider, storage_key, content_revision_at::text
    FROM station_media_assets WHERE id = ?`, [mediaId]);
  return photo;
}

const readMediaEvents = (mediaId, kind) => query(
  "SELECT target_type, payload FROM usage_events WHERE target_id = ? AND event_type = ?", [mediaId, mediaEvent[kind]],
);

function manualChange(owner, mediaId, kind, body) {
  return fetch(`${baseUrl}/api/station/media-assets/${mediaId}${kind === "append_tags" ? "/tags" : ""}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function prepareMediaChange(owner, options) {
  const preview = await prepare(owner, options);
  assert.ok(preview);
  const response = await call(owner, preview.id);
  assert.equal(response.status, 200);
  assert.equal(response.data.kind, options.kind);
  assert.equal(response.data.status, "pending");
  return { ...preview, data: response.data, confirm: confirmation(response.data) };
}

integration("move and append show frozen snapshots and confirm only the intended field with one audit", async () => {
  const owner = await createOwner();
  const source = await privateAlbum(owner, "原相册");
  const target = await privateAlbum(owner, "目标相册");
  const mediaId = await createPhoto(owner, { albumId: source.id });
  const original = await readPhoto(mediaId);
  const move = await prepareMediaChange(owner, { kind: "move_photo", mediaId, targetAlbumTitle: " 目标相册 " });
  assert.deepEqual(move.data.snapshot, {
    mediaId, filename: "示例.jpg",
    sourceAlbum: { id: source.id, title: "原相册", visibility: "private" },
    targetAlbum: { id: target.id, title: "目标相册", visibility: "private" },
  });
  await assert.rejects(query("UPDATE album_change_previews SET media_snapshot = '{}' WHERE id = ?", [move.id]), { code: "23514" });
  await assert.rejects(query("UPDATE album_change_previews SET source_album_id = NULL WHERE id = ?", [move.id]), { code: "23514" });
  await assert.rejects(query("UPDATE album_change_previews SET media_state_hash = repeat('c', 64) WHERE id = ?", [move.id]), { code: "23514" });
  assert.deepEqual(await readPhoto(mediaId), original);
  const moved = await Promise.all([call(owner, move.id, "confirm", move.confirm), call(owner, move.id, "confirm", move.confirm)]);
  assert.equal(moved[0].status, 200);
  assert.deepEqual(moved[0], moved[1]);
  assert.deepEqual(moved[0].data, { ...move.data, revision: 2, snapshot: null, allowedActions: [], status: "confirmed", result: { mediaId, albumId: target.id } });
  const afterMove = { ...original, album_id: target.id };
  assert.deepEqual(await readPhoto(mediaId), afterMove);
  assert.deepEqual(await readMediaEvents(mediaId, "move_photo"), [{
    target_type: "station_media_asset", payload: { albumId: target.id, changePreviewId: move.id },
  }]);

  const append = await prepareMediaChange(owner, { kind: "append_tags", mediaId, tags: [" 旅行 ", "旧标签", "work", "旅行"] });
  assert.deepEqual(append.data.snapshot, {
    mediaId, filename: "示例.jpg", existingTags: ["旧标签", "Work"], addedTags: ["旅行", "work"], finalTags: ["旧标签", "Work", "旅行", "work"],
  });
  assert.deepEqual(await readPhoto(mediaId), afterMove);
  await assert.rejects(call(owner, append.id, "confirm", append.confirm, { drop: true }), TypeError);
  const appended = await call(owner, append.id, "confirm", append.confirm);
  assert.equal(appended.status, 200);
  assert.deepEqual(appended.data, { ...append.data, revision: 2, snapshot: null, allowedActions: [], status: "confirmed", result: { mediaId } });
  assert.deepEqual(await readPhoto(mediaId), { ...afterMove, tags: append.data.snapshot.finalTags });
  assert.deepEqual(await readMediaEvents(mediaId, "append_tags"), [{
    target_type: "station_media_asset", payload: { tagCount: 4, changePreviewId: append.id },
  }]);
});

integration("move only prepares owned uploaded images with matching private destinations and supports unfiled photos", async () => {
  const owner = await createOwner();
  const other = await createOwner();
  const source = await privateAlbum(owner, "原相册");
  const target = await privateAlbum(owner, "目标相册");
  const duplicate = await privateAlbum(owner, "目标相册");
  const foreign = await privateAlbum(other, "他人相册");
  const publicAlbum = await createStationAlbum({ userId: owner.userId, title: "公开相册", visibility: "public" });
  const friendsAlbum = await createStationAlbum({ userId: owner.userId, title: "好友相册", visibility: "friends" });
  const mediaId = await createPhoto(owner, { albumId: source.id });
  for (const options of [
    { mediaId, targetAlbumTitle: target.title },
    { mediaId, targetAlbumId: duplicate.id, targetAlbumTitle: source.title },
    { mediaId, targetAlbumId: source.id },
    { mediaId, targetAlbumId: foreign.id },
    { mediaId, targetAlbumId: publicAlbum.id },
    { mediaId, targetAlbumId: friendsAlbum.id },
    { mediaId: await createPhoto(other), targetAlbumId: target.id },
    { mediaId: await createPhoto(owner, { albumId: publicAlbum.id }), targetAlbumId: target.id },
    { mediaId: await createPhoto(owner, { albumId: foreign.id }), targetAlbumId: target.id },
    { mediaId: await createPhoto(owner, { status: "pending_upload" }), targetAlbumId: target.id },
    { mediaId: await createPhoto(owner, { kind: "video" }), targetAlbumId: target.id },
  ]) assert.equal(await prepare(owner, { kind: "move_photo", ...options }), null);

  const unfiled = await createPhoto(owner);
  const move = await prepareMediaChange(owner, { kind: "move_photo", mediaId: unfiled, targetAlbumId: target.id, targetAlbumTitle: target.title });
  assert.equal(move.data.snapshot.sourceAlbum, null);
  assert.equal((await call(other, move.id, "confirm", move.confirm)).status, 404);
  assert.equal((await call(owner, move.id, "confirm", move.confirm)).status, 200);
  assert.equal((await readPhoto(unfiled)).album_id, target.id);
});

integration("append rejects foreign or unavailable assets, empty or invalid additions, duplicates and overflow", async () => {
  const owner = await createOwner();
  const other = await createOwner();
  const mediaId = await createPhoto(owner);
  for (const tags of [[], ["旧标签", " Work "], ["x".repeat(41)], [" "], ["A\u0000B"], Array(13).fill("x")]) {
    assert.equal(await prepare(owner, { kind: "append_tags", mediaId, tags }), null);
  }
  for (const rejectedMediaId of [
    await createPhoto(other),
    await createPhoto(owner, { kind: "video" }),
    await createPhoto(owner, { status: "pending_upload" }),
    await createPhoto(owner, { tags: Array.from({ length: 12 }, (_, index) => String(index)) }),
  ]) assert.equal(await prepare(owner, { kind: "append_tags", mediaId: rejectedMediaId, tags: ["new"] }), null);
  assert.equal(await prepare(owner, { kind: "delete_photo", mediaId, tags: ["new"] }), null);
  assert.deepEqual(await readMediaEvents(mediaId, "append_tags"), []);
});

integration("media, source and destination edits invalidate frozen photo proposals", async () => {
  for (const scenario of ["media-version", "media-replaced", "media-deleted", "source-visibility", "target-title", "manual-tags", "manual-move"]) {
    const owner = await createOwner();
    const source = await privateAlbum(owner, "Before");
    const target = await privateAlbum(owner, "Target");
    const mediaId = await createPhoto(owner, { albumId: source.id });
    const kind = ["manual-tags", "manual-move"].includes(scenario) ? "append_tags" : "move_photo";
    const options = { kind, mediaId, targetAlbumId: target.id, tags: ["new"] };
    const preview = await prepareMediaChange(owner, options);
    if (scenario === "media-version") {
      await withTransaction(async connection => {
        await connection.query("ALTER TABLE station_media_assets DISABLE TRIGGER trg_station_media_touch_updated_at");
        await connection.query("UPDATE station_media_assets SET updated_at = updated_at + INTERVAL '1 microsecond' WHERE id = ?", [mediaId]);
        await connection.query("ALTER TABLE station_media_assets ENABLE TRIGGER trg_station_media_touch_updated_at");
      });
    } else if (scenario === "media-replaced") {
      await query("UPDATE station_media_assets SET storage_key = 'isolated/replaced' WHERE id = ?", [mediaId]);
    } else if (scenario === "media-deleted") {
      await query("UPDATE station_media_assets SET status = 'deleted', deleted_at = clock_timestamp() WHERE id = ?", [mediaId]);
    } else if (scenario === "source-visibility") {
      await query("UPDATE station_albums SET visibility = 'friends' WHERE id = ?", [source.id]);
    } else if (scenario === "target-title") {
      await query("UPDATE station_albums SET title = 'Different' WHERE id = ?", [target.id]);
    } else if (scenario === "manual-tags") {
      assert.equal((await manualChange(owner, mediaId, "append_tags", { tags: ["manual"], metadata: { other: false } })).status, 200);
      assert.deepEqual(await readMediaEvents(mediaId, kind), [{ target_type: "station_media_asset", payload: { tagCount: 1 } }]);
    } else {
      assert.equal((await manualChange(owner, mediaId, "move_photo", { albumId: target.id })).status, 200);
      assert.deepEqual(await readMediaEvents(mediaId, "move_photo"), [{ target_type: "station_media_asset", payload: { albumId: target.id } }]);
    }
    const current = await readPhoto(mediaId);
    const denied = await call(owner, preview.id, "confirm", preview.confirm);
    assert.equal(denied.status, 409, scenario);
    assert.equal(code(denied), "ALBUM_CHANGE_CHANGED");
    const terminal = (await call(owner, preview.id)).data;
    assert.equal(terminal.status, "changed");
    assert.equal(terminal.snapshot, null);
    assert.deepEqual(await readPhoto(mediaId), current);
    assert.ok((await readMediaEvents(mediaId, kind)).every(event => !event.payload.changePreviewId));
  }
});

integration("an audit failure rolls back both API write paths for move and tags", async () => {
  for (const kind of ["move_photo", "append_tags"]) {
    const owner = await createOwner();
    const target = await privateAlbum(owner, "Target");
    const mediaId = await createPhoto(owner);
    const input = kind === "move_photo" ? { targetAlbumId: target.id } : { tags: ["new"] };
    const manualBody = kind === "move_photo" ? { albumId: target.id } : { tags: ["manual"], caption: "manual" };
    const preview = await prepareMediaChange(owner, { kind, mediaId, ...input });
    const original = await readPhoto(mediaId);
    await query(`ALTER TABLE usage_events ADD CONSTRAINT test_album_photo_audit_unavailable
      CHECK (event_type NOT IN ('station.media.update', 'station.media.tags.update')) NOT VALID`);
    try {
      assert.equal((await manualChange(owner, mediaId, kind, manualBody)).status, 500);
      assert.equal((await call(owner, preview.id, "confirm", preview.confirm)).status, 500);
      assert.deepEqual(await readPhoto(mediaId), original);
      assert.equal((await call(owner, preview.id)).data.status, "pending");
      assert.deepEqual(await readMediaEvents(mediaId, kind), []);
    } finally {
      await query("ALTER TABLE usage_events DROP CONSTRAINT test_album_photo_audit_unavailable");
    }
    assert.equal((await call(owner, preview.id, "confirm", preview.confirm)).status, 200);
    assert.equal((await readMediaEvents(mediaId, kind)).length, 1);
  }
});

integration("photo moves in opposite directions and concurrent tag edits serialize across threads", async () => {
  const owner = await createOwner();
  const second = { ...owner, threadId: randomUUID() };
  await query(`INSERT INTO chat_threads(id, user_id, title, agent_id, kind)
    VALUES (?, ?, 'Another Album Agent', 'album-manager', 'agent')`, [second.threadId, owner.userId]);
  const left = await privateAlbum(owner, "Left");
  const right = await privateAlbum(owner, "Right");
  const leftPhoto = await createPhoto(owner, { albumId: left.id });
  const rightPhoto = await createPhoto(owner, { albumId: right.id });
  const moves = await Promise.all([
    prepareMediaChange(owner, { kind: "move_photo", mediaId: leftPhoto, targetAlbumId: right.id }),
    prepareMediaChange(second, { kind: "move_photo", mediaId: rightPhoto, targetAlbumId: left.id }),
  ]);
  const moved = await Promise.all(moves.map(preview => call(owner, preview.id, "confirm", preview.confirm)));
  assert.deepEqual(moved.map(result => result.status), [200, 200]);
  assert.equal((await readPhoto(leftPhoto)).album_id, right.id);
  assert.equal((await readPhoto(rightPhoto)).album_id, left.id);

  const tagged = await Promise.all([
    prepareMediaChange(owner, { kind: "append_tags", mediaId: leftPhoto, tags: ["left"] }),
    prepareMediaChange(second, { kind: "append_tags", mediaId: leftPhoto, tags: ["right"] }),
  ]);
  const outcomes = await Promise.all(tagged.map(preview => call(owner, preview.id, "confirm", preview.confirm)));
  assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 409]);
  assert.equal((await readPhoto(leftPhoto)).tags.length, 3);
  assert.equal((await readMediaEvents(leftPhoto, "append_tags")).length, 1);
});

integration("confirmation rechecks privacy and media fields after waiting on concurrent writes", async () => {
  for (const resource of ["source", "target", "asset"]) {
    const owner = await createOwner();
    const source = await privateAlbum(owner, "Source");
    const target = await privateAlbum(owner, "Target");
    const mediaId = await createPhoto(owner, { albumId: source.id });
    const preview = await prepareMediaChange(owner, { kind: "move_photo", mediaId, targetAlbumId: target.id });
    let confirming;
    await withTransaction(async connection => {
      if (resource === "asset") {
        await connection.query("UPDATE station_media_assets SET tags = '[\"concurrent\"]' WHERE id = ?", [mediaId]);
      } else {
        await connection.query("UPDATE station_albums SET visibility = 'public' WHERE id = ?", [resource === "source" ? source.id : target.id]);
      }
      confirming = call(owner, preview.id, "confirm", preview.confirm);
      const table = resource === "asset" ? "station_media_assets" : "station_albums";
      let waiting;
      const deadline = Date.now() + 5_000;
      do {
        [waiting] = await query(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND query LIKE ? LIMIT 1`, [`SELECT id FROM ${table}%FOR UPDATE%`]);
        if (!waiting) await delay(15);
      } while (!waiting && Date.now() < deadline);
      assert.ok(waiting, `Confirmation must wait for ${resource}`);
    });
    assert.equal((await confirming).status, 409);
    assert.equal((await call(owner, preview.id)).data.status, "changed");
    assert.equal((await readPhoto(mediaId)).album_id, source.id);
    assert.deepEqual(await readMediaEvents(mediaId, "move_photo"), []);
  }
});
