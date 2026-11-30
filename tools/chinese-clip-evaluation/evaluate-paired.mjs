import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

import { normalizeImageForReranking } from "../../backend/src/media-retrieval-media.js";
import { querySystemPrompt, rerankSystemPrompt } from "../../backend/src/media-retrieval-prompts.js";
import { normalizeVisualRawQuery } from "../../backend/src/media-retrieval-visual-language.js";
import { projectMediaRetrievalRerankCandidates, validateMediaRetrievalRerankResponse } from "../../backend/src/media-retrieval-reranker.js";
import { comparePairedRetrieval, estimateMaxExternalCalls } from "./compare-core.mjs";
import { createEvaluationResponses, EVALUATION_RESPONSES_MODEL } from "./shared-responses.mjs";

const args = parseArgs({ options: {
  "fixture-root": { type: "string" },
  "shared-key-file": { type: "string" },
  "candidate-only": { type: "boolean", default: false },
  "max-calls": { type: "string" },
  report: { type: "string" },
  "allow-paid": { type: "boolean", default: false },
  "check-fixtures": { type: "boolean", default: false },
} }).values;
const sha256 = value => createHash("sha256").update(value).digest("hex");
const readJson = async file => JSON.parse(await readFile(file, "utf8"));
const metadata = await readJson(new URL("./hard-negative-cases.json", import.meta.url));
const slice = await readJson(new URL("./paired-slice.json", import.meta.url));
const maxRequired = estimateMaxExternalCalls(slice.assetCount, slice.cases.length, slice.shortlistLimit);
const plan = {
  dataset: slice.version,
  mode: "candidate-only",
  remoteModel: EVALUATION_RESPONSES_MODEL,
  assets: slice.assetCount,
  queries: slice.cases.length,
  queryIds: slice.cases,
  shortlistLimit: slice.shortlistLimit,
  externalCallMaximum: maxRequired,
  maximumByStage: {
    sharedQueryParsing: slice.cases.length,
    visualReview: maxRequired - slice.cases.length,
  },
  billing: "The request cap does not bound provider charges.",
};

if (!args["allow-paid"] && !args["check-fixtures"]) {
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

const clip = Object.freeze({
  model: "OFA-Sys/chinese-clip-vit-base-patch16",
  revision: metadata.model_revision,
  dimension: 512,
  normalization: "l2",
});
const localUrl = "http://127.0.0.1:18772/internal/clip/v1";
async function callClip(suffix, body, type) {
  const response = await fetch(localUrl + suffix, {
    ...(body === undefined ? {} : { method: "POST", body, headers: { "Content-Type": type } }),
    signal: AbortSignal.timeout(15_000), redirect: "error",
  });
  if (!response.ok) throw new Error("Local Chinese-CLIP unavailable");
  const { embedding, ...identity } = await response.json();
  assert.deepEqual(identity, clip);
  if (body === undefined) return;
  assert.ok(Array.isArray(embedding) && embedding.length === clip.dimension && embedding.every(Number.isFinite));
  assert.ok(Math.abs(Math.hypot(...embedding) - 1) < 1e-5);
  return embedding;
}

async function checkedBytes(file, digest, maxBytes) {
  const descriptor = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await descriptor.stat();
    assert.ok(info.isFile() && info.size > 0 && info.size <= maxBytes, "Expected a bounded public fixture");
    const bytes = await descriptor.readFile();
    assert.equal(sha256(bytes), digest, "Public fixture SHA-256 mismatch");
    return bytes;
  } finally {
    await descriptor.close();
  }
}

async function loadCases(poc) {
  const fixtures = path.join(poc, "tests");
  const manifestBytes = await checkedBytes(path.join(fixtures, "public-library/SOURCES.json"), metadata.source_manifest_sha256, 1024 * 1024);
  const queriesBytes = await checkedBytes(path.join(fixtures, "validation-round2/queries.json"), metadata.round2_queries_sha256, 256 * 1024);
  const manifest = JSON.parse(manifestBytes);
  const { queries } = JSON.parse(queriesBytes);
  const all = new Map([...queries, ...metadata.cases].map(row => [row.id, row]));
  const selection = slice.cases.map(id => {
    const row = all.get(id);
    assert.ok(row, "Unknown frozen case");
    return { id, query: row.text, expectedIds: row.expected_ids };
  });
  assert.equal(manifest.images.length, slice.assetCount);
  const sharp = createRequire(new URL("../../backend/package.json", import.meta.url))("sharp");
  const assets = [];
  for (const row of manifest.images) {
    assert.match(row.id, /^photo-\d{3}$/u);
    assert.equal(row.file, `images/${row.id}.jpg`);
    const source = await checkedBytes(path.join(fixtures, "public-library", row.file), row.sha256, 1024 * 1024);
    const bytes = await sharp(source).rotate().flatten({ background: "#ffffff" })
      .resize(2048, 2048, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 91 }).toBuffer();
    assert.ok(bytes.length > 0 && bytes.length <= 1024 * 1024, "Normalized image exceeds the shared input limit");
    const visual = await normalizeImageForReranking({ bytes: source });
    assets.push({ id: row.id, bytes, rerankCandidate: {
      mediaAssetId: row.id, kind: "image", matchedFrameTimestampMs: null,
      imageUrl: `data:image/webp;base64,${visual.bytes.toString("base64")}`, imageSha256: sha256(visual.bytes),
    } });
  }
  return { assets, queries: selection };
}

async function readOwnerConfig(file) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    assert.ok(info.isFile() && info.size <= 16384 && !(info.mode & 0o077) && info.uid === process.getuid(),
      "Expected an owner-only local evaluation configuration");
    return (await handle.readFile()).toString("utf8");
  } finally {
    await handle.close();
  }
}

async function exclusiveJson(file, data) {
  const handle = await open(file, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(data, null, 2) + "\n");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function saveJson(file, data) {
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await exclusiveJson(temporary, data);
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

let published = null;
async function main() {
  if (process.env.MIAOXUN_DOTENV_ENABLED !== "false" || process.env.NODE_ENV !== "test") {
    throw new Error("Run with MIAOXUN_DOTENV_ENABLED=false and NODE_ENV=test.");
  }
  if (args["check-fixtures"]) {
    assert.ok(args["fixture-root"] && !args["allow-paid"], "Fixture check is local only and requires --fixture-root");
    const { assets, queries } = await loadCases(args["fixture-root"]);
    await callClip("/ready");
    for (const asset of assets) await callClip("/embed/image", asset.bytes, "image/jpeg");
    for (const query of queries) {
      await callClip("/embed/text", JSON.stringify({ text: query.query }), "application/json");
    }
    console.log(JSON.stringify({ status: "local-check-passed", ...plan, externalDispatches: 0 }, null, 2));
    return;
  }
  const cap = Number(args["max-calls"]);
  const requiredConfig = args["shared-key-file"];
  if (!args["fixture-root"] || !requiredConfig || !args.report || cap !== maxRequired) {
    throw new Error(`Provide --fixture-root, --shared-key-file, --report and --max-calls ${maxRequired}.`);
  }
  const sharedConfig = JSON.parse(await readOwnerConfig(requiredConfig));
  let dispatches = 0;
  const shared = createEvaluationResponses({
    baseUrl: sharedConfig.baseUrl, apiKey: sharedConfig.apiKey,
    fetchImpl: (url, options) => {
      assert.ok(dispatches < cap && options.method === "POST", "Evaluation dispatch cap reached");
      dispatches++;
      return fetch(url, { ...options, redirect: "error" });
    },
  });
  await callClip("/ready");
  const { assets, queries } = await loadCases(args["fixture-root"]);
  const report = path.resolve(args.report);
  const blind = report + ".blind.json";
  await exclusiveJson(report, { status: "prepared", plan, externalDispatches: 0 });
  published = report;
  await exclusiveJson(blind, { status: "prepared" });
  const checkpoint = state => saveJson(report, {
    ...state, plan, externalDispatches: dispatches,
    model: { comparison: clip,
      parser: { model: EVALUATION_RESPONSES_MODEL, protocol: "responses-stream" },
      rerank: { model: EVALUATION_RESPONSES_MODEL, protocol: "responses-stream" },
    },
    corpusManifestSha256: metadata.source_manifest_sha256,
    round2QueriesSha256: metadata.round2_queries_sha256,
  });
  const paired = await comparePairedRetrieval({
    assets, queries, maxExternalCalls: cap, shortlistLimit: slice.shortlistLimit, checkpoint,
    candidate: {
      dimension: clip.dimension,
      image: bytes => callClip("/embed/image", bytes, "image/jpeg"),
      text: input => callClip("/embed/text", JSON.stringify({ text: input.semanticText }), "application/json"),
    },
    parse: query => shared.complete(
      querySystemPrompt + "\n\n" + JSON.stringify({ source: normalizeVisualRawQuery(query) }),
    ),
    rerank: async ({ parsed, candidates }, context) => {
      const [visual] = projectMediaRetrievalRerankCandidates(candidates);
      const { value, usage } = await shared.complete([{ role: "user", content: [
        { type: "input_text", text: rerankSystemPrompt + "\n\n" + JSON.stringify({
          query: parsed.semanticText, visualConstraints: parsed.visualConstraints.map((text, constraintIndex) => ({ constraintIndex, text })),
          candidateKey: visual.candidateKey, imageItemIndex: 0,
        }) },
        { type: "input_image", image_url: visual.imageUrl },
      ] }]);
      context.recordUsage(usage);
      const matches = validateMediaRetrievalRerankResponse(value, [visual], parsed.visualConstraints);
      if (matches === null) throw Object.assign(new Error("Unverifiable visual judgment"), { code: "retrieval_policy_unverifiable" });
      return matches.map(match => ({ ...candidates[0], score: 0.8, matchReasons: ["semantic-match"],
        constraintEvidence: match.constraintEvidence }));
    },
  });
  const review = paired.cases.map(item => ({
    id: item.id,
    query: queries.find(query => query.id === item.id).query,
    status: item.status,
    results: item.candidate?.resultIds ?? null,
  }));
  await saveJson(blind, { dataset: slice.version, cases: review });
  console.log(JSON.stringify({ status: paired.status, externalDispatches: dispatches, metrics: paired.metrics, report, blind }, null, 2));
}

try {
  await main();
} catch (error) {
  const code = typeof error?.code === "string" && /^[a-zA-Z0-9_-]+$/u.test(error.code) ? error.code : "preflight_or_run_failed";
  console.error(JSON.stringify({ status: "stopped", code,
    ...(published ? { report: published } : {}) }));
  process.exitCode = 1;
}
