import { performance } from "node:perf_hooks";
import sharp from "sharp";
import { MEDIA_RETRIEVAL_LIMITS } from "./media-retrieval-constants.js";
import { verifyVisualEmbeddingInput } from "./media-retrieval-embedding-input.js";
import { normalizeRetrievalQuery } from "./media-retrieval-policy.js";
import { querySystemPrompt, rerankSystemPrompt } from "./media-retrieval-prompts.js";
import { MediaRetrievalProviderError } from "./media-retrieval-provider-error.js";
import {
  projectMediaRetrievalRerankCandidates,
  validateMediaRetrievalRerankResponse,
} from "./media-retrieval-reranker.js";
import { createMediaRetrievalResponses } from "./media-retrieval-responses.js";
import { normalizeVisualRawQuery } from "./media-retrieval-visual-language.js";

export const CLIP_IMAGE_ENCODER = Object.freeze({
  model: "OFA-Sys/chinese-clip-vit-base-patch16",
  revision: "36e679e65c2a2fead755ae21162091293ad37834",
  dimension: 512,
  normalization: "l2",
});
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 32 * 1024;
const CLIP_TIMEOUT_MS = 15_000;
const providerUnavailable = () => new MediaRetrievalProviderError("retrieval_service_unavailable");
const policyError = () => new MediaRetrievalProviderError(
  "retrieval_policy_unverifiable", "The retrieval request could not be safely verified.", 422,
);

export function isMediaRetrievalClipBaseUrl(value) {
  if (typeof value !== "string" ||
    !/^http:\/\/(?:127\.0\.0\.1|\[::1\])(?::[1-9]\d{0,4})?\/?$/u.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

export async function normalizeImageForClip({ bytes }) {
  if (Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= MEDIA_RETRIEVAL_LIMITS.sourceImageMaxBytes) {
    try {
      const input = sharp(bytes, {
        limitInputPixels: MEDIA_RETRIEVAL_LIMITS.decodedImageMaxPixels,
      }).rotate().flatten({ background: "#ffffff" }).resize(2048, 2048, {
        fit: "inside", withoutEnlargement: true,
      });
      for (const quality of [91, 78, 65, 52]) {
        const jpeg = await input.clone().jpeg({ quality }).toBuffer();
        if (jpeg.length && jpeg.length <= MAX_IMAGE_BYTES) return jpeg;
      }
    } catch {
      // Keep decoder output out of user-visible errors.
    }
  }
  throw new MediaRetrievalProviderError("asset_not_indexable", "The selected media is not available for retrieval.", 409);
}

function assertClipIdentity(value, withEmbedding) {
  const identityKeys = Object.keys(CLIP_IMAGE_ENCODER);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== identityKeys.length + Number(withEmbedding) ||
    identityKeys.some(key => value[key] !== CLIP_IMAGE_ENCODER[key])) throw providerUnavailable();
  if (!withEmbedding) return CLIP_IMAGE_ENCODER;
  const { embedding } = value;
  if (!Array.isArray(embedding) || embedding.length !== CLIP_IMAGE_ENCODER.dimension ||
    embedding.some(item => !Number.isFinite(item)) ||
    Math.abs(Math.hypot(...embedding) - 1) > 1e-5) throw providerUnavailable();
  return embedding;
}

async function readClipJson(body, signal) {
  if (!body) throw providerUnavailable();
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_RESPONSE_BYTES) throw providerUnavailable();
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks, length).toString("utf8"));
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

export function createMediaRetrievalClipProvider({
  baseUrl, modelBaseUrl, apiKey, model, fetchImpl = globalThis.fetch,
}) {
  if (!isMediaRetrievalClipBaseUrl(baseUrl)) throw providerUnavailable();
  const endpoint = new URL("/internal/clip/v1/", baseUrl).href;
  let responses;
  try {
    responses = createMediaRetrievalResponses({ baseUrl: modelBaseUrl, apiKey, model, fetchImpl });
  } catch {
    throw providerUnavailable();
  }

  const requestClip = async (path, request = {}, signal) => {
    signal?.throwIfAborted();
    const url = new URL(path, endpoint).href;
    const controller = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    let timer;
    let onAbort;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(providerUnavailable());
        controller.abort();
      }, CLIP_TIMEOUT_MS);
    });
    const stopped = signal && new Promise((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    try {
      const execute = async () => {
        const response = await fetchImpl(url, {
          ...request, redirect: "error", signal: requestSignal,
        });
        if (response.redirected || (response.url && response.url !== url) ||
          !/^application\/json(?:\s*;|$)/iu.test(response.headers.get("content-type") || "")) {
          throw providerUnavailable();
        }
        if (!response.ok && (path !== "embed/text" || response.status !== 422)) throw providerUnavailable();
        const value = await readClipJson(response.body, requestSignal);
        if (response.status === 422) {
          if (value?.detail === "Text exceeds 64 model tokens") {
            throw new MediaRetrievalProviderError(
              "retrieval_query_too_long", "The search description is too long. Shorten it and try again.", 422,
            );
          }
          throw providerUnavailable();
        }
        return assertClipIdentity(value, path !== "ready");
      };
      return await Promise.race(stopped ? [execute(), deadline, stopped] : [execute(), deadline]);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof MediaRetrievalProviderError) throw error;
      throw providerUnavailable();
    } finally {
      if (onAbort) signal.removeEventListener("abort", onAbort);
      clearTimeout(timer);
      controller.abort();
    }
  };

  const complete = async (input, { reservation, onModelResponse, assertDispatchAllowed, signal }) => {
    if (reservation?.reserved !== true) {
      throw new MediaRetrievalProviderError("retrieval_budget_exhausted", "Media retrieval budget is unavailable.");
    }
    const startedAt = performance.now();
    const report = (usage, servedModel) => onModelResponse?.({
      provider: "responses-stream",
      model,
      servedModel,
      tokenUsage: {
        prompt: usage?.input_tokens ?? null, completion: usage?.output_tokens ?? null, total: usage?.total_tokens ?? null,
      },
      latencyMs: Math.round(performance.now() - startedAt),
    });
    let completion;
    try {
      completion = await responses.complete(input, { assertDispatchAllowed, signal });
    } catch (error) {
      if (error?.responseReceived) {
        report(error.usage, error.servedModel ?? null);
        throw policyError();
      }
      if (error?.code === "invalid_responses_input") throw policyError();
      if (error?.undispatched === true) throw error.cause;
      throw new MediaRetrievalProviderError(
        "retrieval_unknown_charge_no_retry", "The previous retrieval task requires review before it can continue.", 409,
      );
    }
    report(completion.usage, model);
    return completion.value;
  };

  return Object.freeze({
    checkReady: ({ signal } = {}) => requestClip("ready", {}, signal),
    async embedImage({ bytes, signal }) {
      signal?.throwIfAborted();
      return requestClip("embed/image", {
        method: "POST", headers: { "Content-Type": "image/jpeg" }, body: await normalizeImageForClip({ bytes }),
      }, signal);
    },
    async embedText({ input, signal }) {
      let verified;
      try { verified = verifyVisualEmbeddingInput(input); } catch { throw policyError(); }
      return requestClip("embed/text", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: verified.semanticText }),
      }, signal);
    },
    async parseRetrievalQuery({ query, ...options }) {
      const source = normalizeVisualRawQuery(query);
      if (!source || source.length > 240) {
        throw new MediaRetrievalProviderError("retrieval_request_invalid", "The media retrieval request is invalid.", 400);
      }
      const response = await complete(querySystemPrompt + "\n\n" + JSON.stringify({ source }), options);
      const parsed = normalizeRetrievalQuery(response);
      if (!parsed || (parsed.parseConfidence === "high" && parsed.spans.map(item => item.text).join("") !== source)) {
        throw policyError();
      }
      return parsed;
    },
    async rerankMediaCandidates({ query, visualConstraints, candidates, ...options }) {
      let projected;
      try { projected = projectMediaRetrievalRerankCandidates(candidates); } catch { throw policyError(); }
      const [source] = candidates;
      const validSource = source?.kind === "image"
        ? source.matchedFrameTimestampMs === null
        : source?.kind === "video" && Number.isSafeInteger(source.matchedFrameTimestampMs) && source.matchedFrameTimestampMs >= 0;
      if (projected.length !== 1 || !validSource ||
        !validateMediaRetrievalRerankResponse({ matches: [] }, projected, visualConstraints) ||
        typeof query !== "string" || !query.trim() || query.length > 240 ||
        visualConstraints.some(constraint => !query.includes(constraint.replace(/\s+/gu, " ").trim()))) {
        throw policyError();
      }
      const [visual] = projected;
      const text = rerankSystemPrompt + "\n\n" + JSON.stringify({
        query,
        visualConstraints: visualConstraints.map((text, constraintIndex) => ({ constraintIndex, text })),
        candidateKey: visual.candidateKey, imageItemIndex: 0,
      });
      const response = await complete([{ role: "user", content: [
        { type: "input_text", text }, { type: "input_image", image_url: visual.imageUrl },
      ] }], options);
      const matches = validateMediaRetrievalRerankResponse(response, projected, visualConstraints);
      if (!matches) throw policyError();
      return matches.map(({ constraintEvidence }) => ({
        ...source, matchReasons: ["semantic-match"], constraintEvidence, score: 0.8,
      }));
    },
  });
}
