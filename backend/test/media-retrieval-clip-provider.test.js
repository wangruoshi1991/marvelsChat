import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import {
  CLIP_IMAGE_ENCODER,
  createMediaRetrievalClipProvider,
  isMediaRetrievalClipBaseUrl,
} from "../src/media-retrieval-clip-provider.js";
import { buildVisualEmbeddingInput } from "../src/media-retrieval-embedding-input.js";

const clipOrigin = "http://127.0.0.1:18772";
const modelBaseUrl = "https://models.example.test/v1";
const apiKey = "test-key";
const albumModel = "fixture-album-model-v2";
const vector = [1, ...Array(511).fill(0)];
const reservation = { reserved: true };
const query = "绿色的64路牌";
const parserOutput = { spans: [{ text: query, role: "visual" }], parseConfidence: "high" };
const visualInput = buildVisualEmbeddingInput({ rawQuery: query, candidate: parserOutput });
const providerUsing = (fetchImpl, options = {}) => createMediaRetrievalClipProvider({
  baseUrl: clipOrigin, modelBaseUrl, apiKey, model: albumModel, fetchImpl, ...options,
});

const responseEvent = (output, responseOverrides = {}) => {
  const response = {
    status: "completed", model: albumModel,
    output: [{ type: "message", status: "completed", role: "assistant", content: [
      { type: "output_text", text: JSON.stringify(output) },
    ] }],
    usage: { input_tokens: 20, output_tokens: 6, total_tokens: 26 },
    ...responseOverrides,
  };
  return new Response("data: " + JSON.stringify({ type: "response.completed", response }) + "\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
};

const fixtureCandidate = () => {
  const source = Buffer.from("fixture-original-picture");
  return {
    mediaAssetId: "internal-private-id",
    kind: "image",
    matchedFrameTimestampMs: null,
    imageUrl: "data:image/webp;base64," + source.toString("base64"),
    imageSha256: createHash("sha256").update(source).digest("hex"),
  };
};

test("local inference requires an exact loopback origin and the remote model requires HTTPS and explicit configuration", () => {
  for (const origin of [clipOrigin, "http://[::1]:18772/"]) {
    assert.equal(isMediaRetrievalClipBaseUrl(origin), true);
  }
  for (const origin of [
    "http://localhost:18772", "http://127.1:18772", "http://2130706433:18772",
    "http://127.0.0.2:18772", "http://127.0.0.1@outside.example:18772",
    "http://[::ffff:127.0.0.1]:18772", "http://127.0.0.1:65536", "http://127.0.0.1:18772/x",
    "http://127.0.0.1:18772?x=1", "https://127.0.0.1:18772",
  ]) {
    assert.equal(isMediaRetrievalClipBaseUrl(origin), false);
    assert.throws(() => providerUsing(() => assert.fail(), { baseUrl: origin }), { code: "retrieval_service_unavailable" });
  }
  assert.throws(() => providerUsing(() => assert.fail(), {
    modelBaseUrl: "http://models.example.test",
  }), { code: "retrieval_service_unavailable" });
  assert.throws(() => providerUsing(() => assert.fail(), {
    model: undefined,
  }), { code: "retrieval_service_unavailable" });
});

test("checks readiness, locally encodes a bounded JPEG, and embeds only verified semantic text", async () => {
  const bytes = await sharp({
    create: { width: 2300, height: 38, channels: 4, background: "#12ab40" },
  }).png().toBuffer();
  const called = [];
  const provider = providerUsing(async (url, options) => {
    assert.equal(new URL(url).origin, clipOrigin);
    assert.equal(options.redirect, "error");
    assert.notEqual(options.headers?.Authorization, "Bearer " + apiKey);
    const step = new URL(url).pathname;
    called.push(step);
    if (step.endsWith("/ready")) return Response.json(CLIP_IMAGE_ENCODER);
    if (step.endsWith("/image")) {
      assert.equal(options.headers["Content-Type"], "image/jpeg");
      const { format, width } = await sharp(options.body).metadata();
      assert.equal(format, "jpeg");
      assert.equal(width, 2048);
      assert.ok(options.body.length <= 1024 * 1024);
    } else {
      assert.deepEqual(JSON.parse(options.body), { text: query });
    }
    return Response.json({ ...CLIP_IMAGE_ENCODER, embedding: vector });
  });
  assert.deepEqual(await provider.checkReady(), CLIP_IMAGE_ENCODER);
  assert.deepEqual(await provider.embedImage({ bytes }), vector);
  assert.deepEqual(await provider.embedText({ input: visualInput }), vector);
  await assert.rejects(provider.embedText({ input: { ...visualInput, semanticText: "tampered" } }), {
    code: "retrieval_policy_unverifiable",
  });
  await assert.rejects(provider.embedImage({ bytes: Buffer.from("invalid") }), { code: "asset_not_indexable" });
  assert.deepEqual(called, ["/internal/clip/v1/ready", "/internal/clip/v1/embed/image", "/internal/clip/v1/embed/text"]);
});

test("rejects unhealthy identity, invalid dimension or norm, redirects and malformed local outcomes", async () => {
  for (const identity of [
    { ...CLIP_IMAGE_ENCODER, revision: "foreign" },
    { ...CLIP_IMAGE_ENCODER, extra: true },
  ]) {
    await assert.rejects(providerUsing(async () => Response.json(identity)).checkReady(), {
      code: "retrieval_service_unavailable",
    });
  }
  for (const value of [
    { ...CLIP_IMAGE_ENCODER, embedding: Array(1024).fill(0) },
    { ...CLIP_IMAGE_ENCODER, embedding: Array(512).fill(0) },
    { ...CLIP_IMAGE_ENCODER, embedding: [null, ...vector.slice(1)] },
  ]) {
    await assert.rejects(providerUsing(async () => Response.json(value)).embedText({ input: visualInput }), {
      code: "retrieval_service_unavailable",
    });
  }
  for (const response of [
    Response.redirect("http://outside.example"), new Response("{}", { status: 200 }),
    Response.json({ detail: "private fixture failure" }, { status: 422 }),
    new Response('{"oversized":"' + "x".repeat(32 * 1024) + '"}', { headers: { "Content-Type": "application/json" } }),
  ]) {
    await assert.rejects(providerUsing(async () => response).embedText({ input: visualInput }), {
      code: "retrieval_service_unavailable",
    });
  }
  await assert.rejects(providerUsing(async () => Response.json(
    { detail: "Text exceeds 64 model tokens" }, { status: 422 },
  )).embedText({ input: visualInput }), { code: "retrieval_query_too_long", status: 422 });
});

test("caller abort cancels stalled local image response and pre-abort never dispatches", async () => {
  const bytes = await sharp({
    create: { width: 1, height: 1, channels: 3, background: "#ffffff" },
  }).png().toBuffer();
  const caller = new AbortController();
  const shutdown = new Error("worker shutdown");
  let calls = 0;
  let cancelled = false;
  let requestSignal;
  let bodyRead;
  const reading = new Promise(resolve => { bodyRead = resolve; });
  const provider = providerUsing(async (_url, { signal }) => {
    calls++;
    requestSignal = signal;
    return new Response(new ReadableStream({
      pull() { bodyRead(); },
      cancel() { cancelled = true; },
    }), { headers: { "Content-Type": "application/json" } });
  });
  const request = provider.embedImage({ bytes, signal: caller.signal });
  await reading;
  caller.abort(shutdown);
  await assert.rejects(request, error => error === shutdown);
  assert.ok(requestSignal.aborted);
  assert.equal(cancelled, true);
  await assert.rejects(provider.embedImage({ bytes, signal: caller.signal }), error => error === shutdown);
  assert.equal(calls, 1);
});

test("reuses one exact remote model for parser and one-image evidence, reporting per-call usage", async () => {
  const candidate = fixtureCandidate();
  const receipts = [];
  const onModelResponse = receipt => receipts.push(receipt);
  const evidence = [{ constraintIndex: 0, citations: [{ field: "image", itemIndex: 0 }] }];
  const provider = providerUsing(async (url, options) => {
    assert.equal(url, modelBaseUrl + "/responses");
    assert.equal(options.headers.Authorization, "Bearer " + apiKey);
    assert.equal(options.redirect, "error");
    const body = JSON.parse(options.body);
    assert.deepEqual(Object.keys(body), ["model", "stream", "input"]);
    assert.equal(body.model, albumModel);
    if (typeof body.input === "string") {
      assert.deepEqual(JSON.parse(body.input.split("\n\n").at(-1)), { source: query });
      return responseEvent(parserOutput);
    }
    const [text, image] = body.input[0].content;
    assert.deepEqual(image, { type: "input_image", image_url: candidate.imageUrl });
    assert.equal(text.text.includes(candidate.mediaAssetId), false);
    assert.deepEqual(JSON.parse(text.text.split("\n\n").at(-1)), {
      query, visualConstraints: [{ constraintIndex: 0, text: query }], candidateKey: "c0", imageItemIndex: 0,
    });
    return responseEvent({ matches: [{ candidateKey: "c0", relevance: "high", constraintEvidence: evidence }] });
  });
  assert.deepEqual(await provider.parseRetrievalQuery({ query, reservation, onModelResponse }), parserOutput);
  assert.deepEqual(await provider.rerankMediaCandidates({
    query, visualConstraints: [query], candidates: [candidate], reservation, onModelResponse,
  }), [{ ...candidate, score: 0.8, matchReasons: ["semantic-match"], constraintEvidence: evidence }]);
  assert.equal(receipts.length, 2);
  for (const receipt of receipts) {
    assert.equal(receipt.model, albumModel);
    assert.equal(receipt.servedModel, albumModel);
    assert.deepEqual(receipt.tokenUsage, { prompt: 20, completion: 6, total: 26 });
    assert.ok(receipt.latencyMs >= 0);
  }
});

test("a completed response from a different model is rejected and retains only numeric usage", async () => {
  const receipts = [];
  const provider = providerUsing(async () => responseEvent(parserOutput, { model: "different-fixture-model" }));
  await assert.rejects(provider.parseRetrievalQuery({
    query, reservation, onModelResponse: receipt => receipts.push(receipt),
  }), { code: "retrieval_policy_unverifiable" });
  assert.deepEqual(receipts.map(({ latencyMs, ...receipt }) => receipt), [{
    provider: "responses-stream", model: albumModel, servedModel: null,
    tokenUsage: { prompt: 20, completion: 6, total: 26 },
  }]);
});

test("invalid evidence fails closed, a known malformed terminal is receipted, and unknown isn't replayed", async () => {
  const candidate = fixtureCandidate();
  const receipts = [];
  const input = {
    query, visualConstraints: [query], candidates: [candidate], reservation,
    onModelResponse: receipt => receipts.push(receipt),
  };
  let calls = 0;
  const provider = providerUsing(async () => {
    calls++;
    if (calls === 1) return responseEvent({ matches: [{ candidateKey: "other" }] });
    if (calls === 2) return responseEvent({ matches: [] });
    return new Response("data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
  });
  await assert.rejects(provider.rerankMediaCandidates({
    ...input, candidates: [{ ...candidate, imageSha256: "tampered" }],
  }), { code: "retrieval_policy_unverifiable" });
  await assert.rejects(provider.rerankMediaCandidates({ ...input, candidates: [{ ...candidate, kind: "video" }] }),
    { code: "retrieval_policy_unverifiable" });
  await assert.rejects(provider.rerankMediaCandidates({ ...input, reservation: null }),
    { code: "retrieval_budget_exhausted" });
  await assert.rejects(provider.rerankMediaCandidates({
    ...input, assertDispatchAllowed: () => { throw new Error("fixture revoked"); },
  }), /fixture revoked/u);
  assert.equal(calls, 0);
  await assert.rejects(provider.rerankMediaCandidates(input), { code: "retrieval_policy_unverifiable" });
  assert.equal(receipts.length, 1);
  assert.deepEqual(await provider.rerankMediaCandidates(input), []);
  await assert.rejects(provider.rerankMediaCandidates(input), { code: "retrieval_unknown_charge_no_retry" });
  assert.equal(calls, 3);
  assert.equal(receipts.length, 2);
});

test("video frame verification keeps exact frame identity local and requires all evidence", async () => {
  const candidate = {
    ...fixtureCandidate(), kind: "video", matchedFrameTimestampMs: 8173,
    contentRevisionAt: "2026-11-27T12:00:00.123Z", summary: "private fixture summary",
  };
  const videoQuery = "黄色自行车在桥上";
  const constraints = ["黄色自行车", "桥上", videoQuery];
  const evidence = constraints.map((_, constraintIndex) => ({
    constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
  }));
  const receipts = [];
  let calls = 0;
  const provider = providerUsing(async (_url, options) => {
    const body = JSON.parse(options.body);
    const [text, image] = body.input[0].content;
    assert.deepEqual(image, { type: "input_image", image_url: candidate.imageUrl });
    assert.deepEqual(JSON.parse(text.text.split("\n\n").at(-1)), {
      query: videoQuery,
      visualConstraints: constraints.map((text, constraintIndex) => ({ constraintIndex, text })),
      candidateKey: "c0", imageItemIndex: 0,
    });
    for (const value of [candidate.mediaAssetId, String(candidate.matchedFrameTimestampMs), candidate.contentRevisionAt, candidate.summary]) {
      assert.equal(options.body.includes(value), false);
    }
    const constraintEvidence = ++calls === 2 ? evidence.slice(0, -1) : evidence;
    return responseEvent({ matches: [{ candidateKey: "c0", relevance: "high", constraintEvidence }] });
  });
  const input = { query: videoQuery, visualConstraints: constraints, candidates: [candidate], reservation,
    onModelResponse: receipt => receipts.push(receipt) };
  for (const matchedFrameTimestampMs of [null, undefined, -1, 1.5, "8173", Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(provider.rerankMediaCandidates({
      ...input, candidates: [{ ...candidate, matchedFrameTimestampMs }],
    }), { code: "retrieval_policy_unverifiable" });
  }
  assert.equal(calls, 0);
  assert.deepEqual(await provider.rerankMediaCandidates(input), [
    { ...candidate, score: 0.8, matchReasons: ["semantic-match"], constraintEvidence: evidence },
  ]);
  await assert.rejects(provider.rerankMediaCandidates(input), { code: "retrieval_policy_unverifiable" });
  assert.equal(calls, 2);
  assert.equal(receipts.length, 2);
});
