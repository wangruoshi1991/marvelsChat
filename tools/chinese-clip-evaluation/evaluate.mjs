import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { buildVisualEmbeddingInput, verifyVisualEmbeddingInput } from "../../backend/src/media-retrieval-embedding-input.js";
import { rerankMediaRetrievalVisualCandidates } from "../../backend/src/media-retrieval-reranker.js";
import { normalizeImageForReranking } from "../../backend/src/media-retrieval-media.js";
import { createAlbumAssistantTools } from "../../backend/src/album-assistant-tools.js";
import { MediaRetrievalServiceError } from "../../backend/src/media-retrieval-user-service.js";

const [poc] = process.argv.slice(2);
if (!poc || process.argv.length !== 3) throw new Error("Usage: node evaluate.mjs <poc>");
const require = createRequire(new URL("../../backend/package.json", import.meta.url));
const sharp = require("sharp");

const base = "http://127.0.0.1:18772/internal/clip/v1";
const modelInfo = { model: "OFA-Sys/chinese-clip-vit-base-patch16", revision: "36e679e65c2a2fead755ae21162091293ad37834", dimension: 512, normalization: "l2" };
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
async function readPinnedJson(path, digest) {
  const bytes = await readFile(path);
  assert.equal(sha256(bytes), digest, "dataset digest");
  return JSON.parse(bytes);
}
async function clip(path, content = null, mimeType = null) {
  const response = await fetch(base + path, {
    method: content === null ? "GET" : "POST",
    ...(content === null ? {} : { headers: { "Content-Type": mimeType }, body: content }),
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  assert.equal(response.status, 200);
  const { embedding, ...details } = await response.json();
  assert.deepEqual(details, modelInfo);
  if (path === "/ready") return;
  assert.equal(embedding.length, 512);
  assert.ok(embedding.every(Number.isFinite));
  assert.ok(Math.abs(Math.hypot(...embedding) - 1) < 0.00001);
  return embedding;
}

const readTests = name => join(poc, "tests", name);
const extra = JSON.parse(await readFile(new URL("hard-negative-cases.json", import.meta.url), "utf8"));
const assetsManifest = await readPinnedJson(readTests("public-library/SOURCES.json"), extra.source_manifest_sha256);
const sourceCases = await readPinnedJson(readTests("validation-round2/queries.json"), extra.round2_queries_sha256);
const allCases = [...sourceCases.queries, ...extra.cases.map(item => ({ ...item, group: "hard-negative" }))];
await clip("/ready");
const assets = new Map();
for (const entry of assetsManifest.images) {
  const bytes = await readFile(readTests("public-library/" + entry.file));
  assert.equal(sha256(bytes), entry.sha256, "sample digest");
  const jpeg = await sharp(bytes).rotate().flatten({ background: "#ffffff" }).resize({
    width: 2048, height: 2048, fit: "inside", withoutEnlargement: true,
  }).jpeg({ quality: 91 }).toBuffer();
  assets.set(entry.id, { bytes, vector: await clip("/embed/image", jpeg, "image/jpeg") });
}
assert.equal(assets.size, 60);

function fixtureParse(rawQuery) {
  return buildVisualEmbeddingInput({ rawQuery, candidate: {
    spans: [{ role: "visual", text: rawQuery.normalize("NFKC").trim() }], parseConfidence: "high",
  } });
}
async function rank(definition) {
  const input = verifyVisualEmbeddingInput(fixtureParse(definition.text));
  const vector = await clip("/embed/text", JSON.stringify({ text: input.semanticText }), "application/json");
  return [...assets].map(([id, asset]) => ({
    id,
    score: vector.reduce((sum, value, index) => sum + value * asset.vector[index], 0),
  })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 5);
}

const measured = [];
for (const item of allCases) {
  const ranked = await rank(item);
  measured.push({ id: item.id, group: item.group, expectedIds: item.expected_ids, ranked });
}
const positives = measured.filter(item => item.expectedIds.length);
const negatives = measured.filter(item => !item.expectedIds.length);
const ranksById = new Map(measured.map(item => [item.id, item.ranked]));

const owner = "7346de07-ebed-4d00-af70-327ba1669000";
const album = "05d52c89-4f8f-4117-a0bc-fc5fd7062327";
const denied = new MediaRetrievalServiceError("retrieval_consent_required");
let calls = 0;
async function checkTool(caseId, allowedId = null, revokeOnDispatch = false) {
  const definition = allCases.find(item => item.id === caseId);
  let access = true;
  const tool = createAlbumAssistantTools({
    userId: owner,
    allowedAlbumIds: [album],
    operationKey: `clip-proof:${caseId}`,
    listAlbums: async () => [{ id: album, title: "公开图片隔离测试" }],
    assertAccess: async () => { if (!access) throw denied; },
    service: {
      getMediaRetrievalStatus: async () => ({ enabled: access, availability: { canStartRun: true }, backfill: { totalAssets: 60, indexedAssets: 60, skippedAssets: 0 } }),
      searchMediaRetrieval: async args => {
        assert.equal(args.userId, owner);
        assert.equal(args.albumId, album);
        await args.beforeModelCall();
        const input = verifyVisualEmbeddingInput(fixtureParse(args.query));
        const rows = ranksById.get(caseId);
        if (revokeOnDispatch) access = false;
        await args.beforeModelCall();
        const candidates = [];
        for (const { id, score } of rows) {
          const { bytes } = await normalizeImageForReranking({ bytes: assets.get(id).bytes });
          candidates.push({ mediaAssetId: id, kind: "image", matchedFrameTimestampMs: null, score,
            imageUrl: `data:image/webp;base64,${bytes.toString("base64")}`, imageSha256: sha256(bytes) });
        }
        const results = await rerankMediaRetrievalVisualCandidates({
          candidates, visualConstraints: input.visualConstraints,
          invoke: async ([candidate]) => {
            await args.beforeModelCall();
            calls++;
            // Explicit fixed labels exercise the production response projection.
            // This function does not infer anything from the image or call a provider.
            return candidate.mediaAssetId === allowedId ? [{
              mediaAssetId: candidate.mediaAssetId, matchedFrameTimestampMs: null,
              score: 0.8, matchReasons: ["semantic-match"],
              constraintEvidence: input.visualConstraints.map((_, constraintIndex) => ({
                constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
              })),
            }] : [];
          },
        });
        return { agentRunId: `local-contract-${caseId}`, results };
      },
    },
  });
  assert.deepEqual((await tool.execute("list_albums", {})).albums.map(item => item.id), [album]);
  const args = { kind: "image", query: definition.text, albumId: album, limit: 5 };
  if (revokeOnDispatch) {
    assert.equal((await tool.execute("search_media", args)).code, "retrieval_consent_required");
    return;
  }
  const result = await tool.execute("search_media", args);
  assert.equal(result.state, allowedId ? "found" : "empty");
  assert.deepEqual(result.results.map(item => item.mediaAssetId), allowedId ? [allowedId] : []);
}
await checkTool("s09", "photo-030");
await checkTool("hn03");
const before = calls;
await checkTool("s09", null, true);
assert.equal(calls, before);
console.log(JSON.stringify({
  modelInfo,
  photos: assets.size,
  positives: positives.length,
  top1: positives.filter(item => item.expectedIds.includes(item.ranked[0]?.id)).length,
  top5: positives.filter(item => item.ranked.some(candidate => item.expectedIds.includes(candidate.id))).length,
  rawRetrievalEmpty: negatives.filter(item => !item.ranked.length).length,
  negatives: negatives.length,
  validatedToolCases: ["green-sign-found", "red-sign-empty", "revoked-before-visual-dispatch"],
  fixtures: { parser: "visual-span fixture", imageReview: "frozen labels", productStorage: "none" },
  cases: measured,
}, null, 2));
