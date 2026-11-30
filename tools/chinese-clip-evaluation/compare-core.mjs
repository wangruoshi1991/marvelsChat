import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  buildVisualEmbeddingInput,
} from "../../backend/src/media-retrieval-embedding-input.js";
import {
  projectMediaRetrievalRerankCandidates,
  rerankMediaRetrievalVisualCandidates,
} from "../../backend/src/media-retrieval-reranker.js";

const operations = ["query-parse", "query-rerank"];
const usageFields = ["input_tokens", "output_tokens", "image_tokens", "total_tokens"];
const roundMs = (value) => Math.round(value * 10) / 10;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const safeCode = (error, fallback) =>
  typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,80}$/u.test(error.code) ? error.code : fallback;

export class PairedEvaluationStopped extends Error {
  constructor(code, report) {
    super(`Paired retrieval evaluation stopped: ${code}`);
    this.name = "PairedEvaluationStopped";
    this.code = code;
    this.report = report;
  }
}

export function estimateMaxExternalCalls(assetCount, queryCount, shortlistLimit = 20) {
  return queryCount * (1 + Math.min(assetCount, shortlistLimit));
}

function requireId(id) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/u.test(id)) {
    throw new TypeError("A dataset id is invalid");
  }
}

function normalizeVector(raw, dimension = undefined) {
  if ((!Array.isArray(raw) && !ArrayBuffer.isView(raw)) || !raw.length ||
    (dimension !== undefined && raw.length !== dimension)) {
    throw new TypeError("An embedding has the wrong dimension");
  }
  const values = Array.from(raw);
  const norm = Math.hypot(...values);
  if (!Number.isFinite(norm) || !norm || values.some(value => !Number.isFinite(value))) {
    throw new TypeError("An embedding is not finite and nonzero");
  }
  return values.map(value => value / norm);
}

function recall(vectors, vector, limit) {
  return [...vectors.entries()].map(([id, image]) => {
    if (image.length !== vector.length) throw new TypeError("Image and text embeddings use different dimensions");
    return { id, score: image.reduce((sum, value, i) => sum + value * vector[i], 0) };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}

function p95(samples) {
  if (!samples.length) return null;
  const ordered = [...samples].sort((a, b) => a - b);
  return roundMs(ordered[Math.ceil(ordered.length * 0.95) - 1]);
}

function sanitizedUsage(source) {
  const aliases = {
    input_tokens: source?.input_tokens ?? source?.prompt,
    output_tokens: source?.output_tokens ?? source?.completion,
    image_tokens: source?.image_tokens,
    total_tokens: source?.total_tokens ?? source?.total,
  };
  return Object.fromEntries(usageFields.map(key => [
    key, Number.isSafeInteger(aliases[key]) && aliases[key] >= 0 ? aliases[key] : null,
  ]));
}

function summarizeCandidate(cases, queries) {
  const positives = cases.filter(item => item.expectedIds.length);
  const negatives = cases.filter(item => !item.expectedIds.length);
  const results = cases.filter(item => item.candidate);
  const positiveCases = queries.filter(query => query.expectedIds.length).length;
  const hits = top => positives.filter(item => item.candidate?.shortlist.slice(0, top)
    .some(candidate => item.expectedIds.includes(candidate.id))).length;
  return {
    positiveCases,
    negativeCases: queries.length - positiveCases,
    attemptedCases: cases.length,
    unattemptedCases: queries.length - cases.length,
    completedCases: results.length,
    errors: cases.length - results.length,
    recallTop1: hits(1),
    recallTop3: hits(3),
    recallTop5: hits(5),
    finalTop1: positives.filter(item => item.expectedIds.includes(item.candidate?.resultIds[0])).length,
    finalPositivePasses: positives.filter(item => item.expectedIds.includes(item.candidate?.resultIds[0]) &&
      item.candidate.resultIds.every(id => item.expectedIds.includes(id))).length,
    finalCorrectEmpty: negatives.filter(item => item.candidate?.resultIds.length === 0).length,
    finalNegativeWithResults: negatives.filter(item => item.candidate?.resultIds.length > 0).length,
  };
}

/**
 * Evaluate local visual recall and shared model verification. The model adapters run
 * at most once per call and may either return values directly or {value, usage}.
 * An external exception without a provider response receipt is always unknown.
 */
export async function comparePairedRetrieval({
  assets, queries, candidate, parse, rerank, maxExternalCalls, shortlistLimit = 20,
  checkpoint = async () => {}, reservationAmountFen = 1,
}) {
  if (!Array.isArray(assets) || !assets.length || !Array.isArray(queries) || !queries.length ||
    !Number.isInteger(shortlistLimit) || shortlistLimit < 1 || shortlistLimit > 20 ||
    !Number.isSafeInteger(maxExternalCalls) || maxExternalCalls < 1 ||
    !Number.isSafeInteger(reservationAmountFen) || reservationAmountFen < 1 ||
    [candidate?.image, candidate?.text, parse, rerank, checkpoint]
      .some(adapter => typeof adapter !== "function")) {
    throw new TypeError("Incomplete paired retrieval inputs, adapters or budget");
  }
  const worstCaseExternalCalls = estimateMaxExternalCalls(assets.length, queries.length, shortlistLimit);
  if (worstCaseExternalCalls > maxExternalCalls) {
    throw new RangeError(`Paired retrieval requires at most ${worstCaseExternalCalls} external calls, cap is ${maxExternalCalls}`);
  }
  const preparedAssets = new Map();
  for (const asset of assets) {
    requireId(asset.id);
    const visual = asset.rerankCandidate;
    if (preparedAssets.has(asset.id) || !Buffer.isBuffer(asset.bytes) || !asset.bytes.length ||
      visual?.mediaAssetId !== asset.id || visual.kind !== "image" || visual.matchedFrameTimestampMs !== null) {
      throw new TypeError("A dataset image is missing its frozen bytes or visual candidate");
    }
    const rerankCandidate = { ...visual };
    projectMediaRetrievalRerankCandidates([rerankCandidate]);
    preparedAssets.set(asset.id, { ...asset, bytes: Buffer.from(asset.bytes), rerankCandidate });
  }
  const queryIds = new Set();
  const preparedQueries = queries.map(definition => {
    requireId(definition.id);
    const expectedIds = definition.expectedIds ?? definition.expectedAssetIds;
    if (queryIds.has(definition.id) || typeof definition.query !== "string" ||
      !definition.query.trim() || definition.query.length > 240 || !Array.isArray(expectedIds) ||
      expectedIds.some(id => !preparedAssets.has(id)) || new Set(expectedIds).size !== expectedIds.length) {
      throw new TypeError("A dataset query or expected id is invalid");
    }
    queryIds.add(definition.id);
    return { ...definition, expectedIds: [...expectedIds] };
  });
  const timing = Object.fromEntries([
    "candidateIndex", "sharedParse", "candidateQueryRecall", "sharedRerank", "pairedCase",
  ].map(key => [key, []]));
  const report = {
    schemaVersion: 1,
    comparisonMode: "candidate-only",
    status: "running",
    shortlistLimit,
    maxExternalCalls,
    worstCaseExternalCalls,
    dataset: {
      assets: [...preparedAssets.values()].map(asset => ({
        id: asset.id,
        preparedImageSha256: sha256(asset.bytes),
        rerankImageSha256: asset.rerankCandidate.imageSha256,
      })),
      queryCount: preparedQueries.length,
    },
    calls: [],
    cases: [],
  };
  const summarize = () => {
    report.metrics = { candidate: summarizeCandidate(report.cases, preparedQueries) };
    report.latencyP95Ms = Object.fromEntries(Object.entries(timing).map(([key, values]) => [key, p95(values)]));
    report.usage = {
      externalCalls: report.calls.length,
      unknownCalls: report.calls.filter(call => call.status === "unknown").length,
      actualCostFen: null,
      byOperation: Object.fromEntries(operations.map(operation => {
        const calls = report.calls.filter(call => call.operation === operation);
        const receipted = calls.filter(call => call.usage && usageFields.some(key => call.usage[key] !== null));
        return [operation, {
          count: calls.length,
          callsWithTokenUsage: receipted.length,
          p95Ms: p95(calls.filter(call => Number.isFinite(call.latencyMs)).map(call => call.latencyMs)),
          tokens: Object.fromEntries(usageFields.map(key => {
            const available = receipted.map(call => call.usage[key]).filter(value => value !== null);
            return [key, available.length ? available.reduce((sum, value) => sum + value, 0) : null];
          })),
        }];
      })),
    };
  };
  const save = async () => {
    summarize();
    try {
      await checkpoint(structuredClone(report));
    } catch {
      const error = new Error("Could not persist the paired evaluation checkpoint");
      error.code = "checkpoint_failed";
      throw error;
    }
  };
  const measure = async (key, action) => {
    const start = performance.now();
    try {
      return await action();
    } finally {
      timing[key].push(performance.now() - start);
    }
  };
  const external = async (operation, { queryId, assetId }, invoke) => {
    if (report.calls.length >= maxExternalCalls) {
      const error = new Error("External call budget exhausted");
      error.code = "budget_exhausted";
      throw error;
    }
    const sequence = report.calls.length + 1;
    const entry = { sequence, operation, queryId, assetId, status: "reserved", usage: null };
    report.calls.push(entry);
    await save();
    const reservation = { reserved: true, amountFen: reservationAmountFen, reservationId: `clip-paired-${sequence}` };
    let received = false;
    const recordUsage = (usage) => {
      received = true;
      const observed = sanitizedUsage(usage);
      entry.usage = Object.fromEntries(usageFields.map(key => [key, observed[key] ?? entry.usage?.[key] ?? null]));
    };
    const started = performance.now();
    try {
      const result = await invoke({ reservation, recordUsage, onModelResponse: receipt => recordUsage(receipt?.tokenUsage) });
      if (result && typeof result === "object" && (Object.hasOwn(result, "value") ||
        Object.hasOwn(result, "status"))) {
        if (result.usage) recordUsage(result.usage);
        if (result.status && result.status !== "succeeded") {
          const error = new Error("External response did not complete");
          const unknown = ["unknown", "failed-billing-unknown", "provider_outcome_unknown"].includes(result.status);
          error.code = unknown ? "provider_outcome_unknown" : "provider_reported_failure";
          throw error;
        }
        entry.status = "succeeded";
        return result.value;
      }
      entry.status = "succeeded";
      return result;
    } catch (error) {
      const usage = error?.usage ?? error?.receipt?.tokenUsage;
      if (usage && typeof usage === "object") recordUsage(usage);
      if (error?.responseReceived === true) received = true;
      if (["provider_outcome_unknown", "retrieval_unknown_charge_no_retry"].includes(error?.code)) received = false;
      entry.status = received ? "known-failure" : "unknown";
      entry.error = safeCode(error, received ? "provider_known_failure" : "provider_outcome_unknown");
      if (!received) {
        const stopped = new Error("Provider outcome is unknown");
        stopped.code = "provider_outcome_unknown";
        throw stopped;
      }
      throw error;
    } finally {
      entry.latencyMs = roundMs(performance.now() - started);
      await save();
    }
  };

  try {
    await save();
    const index = new Map();
    // Verify the local index before making the first model request.
    for (const asset of preparedAssets.values()) {
      const embedding = await measure("candidateIndex", () => candidate.image(Buffer.from(asset.bytes), asset));
      index.set(asset.id, normalizeVector(embedding, candidate.dimension));
    }
    for (const query of preparedQueries) {
      const item = { id: query.id, expectedIds: query.expectedIds, status: "running" };
      report.cases.push(item);
      const started = performance.now();
      try {
        const parsed = await measure("sharedParse", () => external("query-parse", { queryId: query.id },
          context => parse(query.query, query, context)));
        const input = buildVisualEmbeddingInput({ rawQuery: query.query, candidate: parsed });
        if (input.mode !== "semantic" || input.identityTerms.length) {
          const error = new Error("Query cannot be included in this visual comparison");
          error.code = input.identityTerms.length ? "identity_outside_visual_comparison" : input.reasonCode || "visual_input_unverifiable";
          throw error;
        }
        const candidateShortlist = await measure("candidateQueryRecall", async () => {
          const vector = normalizeVector(await candidate.text(input, query), candidate.dimension);
          return recall(index, vector, shortlistLimit);
        });
        item.unionCount = candidateShortlist.length;
        const verified = await measure("sharedRerank", async () => {
          const passed = new Set();
          for (const { id } of candidateShortlist) {
            const asset = preparedAssets.get(id);
            const results = await rerankMediaRetrievalVisualCandidates({
              candidates: [asset.rerankCandidate],
              visualConstraints: input.visualConstraints,
              invoke: candidates => external("query-rerank", { queryId: query.id, assetId: asset.id },
                context => rerank({ parsed: input, query, asset, candidates }, context)),
            });
            for (const result of results) passed.add(result.mediaAssetId);
          }
          return passed;
        });
        item.candidate = {
          shortlist: candidateShortlist,
          resultIds: candidateShortlist.filter(result => verified.has(result.id)).map(result => result.id),
        };
        item.status = "completed";
      } catch (error) {
        item.status = "error";
        item.error = safeCode(error, "paired_case_failed");
        if (["provider_outcome_unknown", "budget_exhausted", "checkpoint_failed"].includes(item.error)) throw error;
      } finally {
        timing.pairedCase.push(performance.now() - started);
      }
      await save();
    }
    report.status = report.cases.some(item => item.status === "error") ? "completed-with-errors" : "completed";
    await save();
    return report;
  } catch (error) {
    report.status = "stopped";
    report.stopCode = safeCode(error, "paired_evaluation_failed");
    if (report.stopCode !== "checkpoint_failed") {
      try { await save(); } catch { report.checkpointFailed = true; }
    } else {
      summarize();
    }
    throw new PairedEvaluationStopped(report.stopCode, report);
  }
}
