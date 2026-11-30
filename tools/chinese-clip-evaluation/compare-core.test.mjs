import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  comparePairedRetrieval, estimateMaxExternalCalls, PairedEvaluationStopped,
} from "./compare-core.mjs";

const expectedUsage = { input_tokens: 2, output_tokens: 3, image_tokens: 0, total_tokens: 5 };
const positive = { id: "positive", query: "狗在草地上", expectedIds: ["dog"] };
const negative = { id: "negative", query: "大象站在草地上", expectedIds: [] };

function asset(id) {
  const bytes = Buffer.from(id);
  return {
    id, bytes,
    rerankCandidate: {
      mediaAssetId: id, kind: "image", matchedFrameTimestampMs: null,
      imageUrl: "data:image/webp;base64," + bytes.toString("base64"),
      imageSha256: createHash("sha256").update(bytes).digest("hex"),
    },
  };
}

function fixtures(queries = [positive, negative]) {
  const trace = [];
  const checkpoints = [];
  const assets = ["dog", "cat", "truck"].map(asset);
  const axis = {
    dog: [1, 0, 0], cat: [0, 1, 0], truck: [0, 0, 1],
  };
  const external = (operation, context, id) => {
    const state = checkpoints.at(-1);
    assert.equal(state.calls.at(-1).operation, operation);
    assert.equal(state.calls.at(-1).status, "reserved");
    assert.equal(context.reservation.reservationId, "clip-paired-" + state.calls.length);
    trace.push([operation, id]);
    context.recordUsage(expectedUsage);
  };
  return {
    trace, checkpoints,
    input: {
      assets, queries, shortlistLimit: 2, maxExternalCalls: 3 * queries.length,
      checkpoint: async report => { checkpoints.push(report); },
      candidate: {
        dimension: 3,
        image(bytes, input) {
          assert.equal(bytes.toString(), input.id);
          bytes[0] = 0;
          return axis[input.id];
        },
        text(parsed, query) {
          assert.equal(parsed.semanticText, query.query);
          return [0.9, 0, 0.6];
        },
      },
      parse(raw, query, context) {
        external("query-parse", context, query.id);
        return { spans: [{ text: raw, role: "visual" }], parseConfidence: "high" };
      },
      rerank({ parsed, query, asset: input, candidates }, context) {
        external("query-rerank", context, query.id + ":" + input.id);
        assert.equal(candidates.length, 1);
        return query.id === "positive" && input.id === "dog"
          ? [{
            ...candidates[0], matchReasons: ["semantic-match"], score: 0.8,
            constraintEvidence: parsed.visualConstraints.map((_, constraintIndex) => ({
              constraintIndex, citations: [{ field: "image", itemIndex: 0 }],
            })),
          }]
          : [];
      },
    },
  };
}

test("candidate-only uses a shared model for parse and review without paid embeddings", async () => {
  const { input, trace } = fixtures();
  const report = await comparePairedRetrieval(input);
  assert.equal(report.comparisonMode, "candidate-only");
  assert.equal(report.worstCaseExternalCalls, 6);
  assert.equal(report.usage.externalCalls, 6);
  assert.deepEqual(Object.keys(report.metrics), ["candidate"]);
  assert.equal(report.metrics.candidate.finalTop1, 1);
  assert.equal(report.metrics.candidate.finalCorrectEmpty, 1);
  assert.ok(trace.every(([operation]) => ["query-parse", "query-rerank"].includes(operation)));
});

test("parses each query once and verifies each shortlisted image once", async () => {
  const { input, trace, checkpoints } = fixtures();
  const report = await comparePairedRetrieval(input);
  assert.equal(report.status, "completed");
  assert.equal(report.worstCaseExternalCalls, 6);
  assert.equal(report.usage.externalCalls, 6);
  assert.equal(report.usage.byOperation["query-rerank"].callsWithTokenUsage, 4);
  assert.equal(report.usage.byOperation["query-rerank"].tokens.total_tokens, 20);
  assert.equal(report.usage.byOperation["query-parse"].count, 2);
  assert.deepEqual(trace.filter(([operation]) => operation === "query-rerank").map(([, id]) => id), [
    "positive:dog", "positive:truck", "negative:dog", "negative:truck",
  ]);
  assert.equal(report.metrics.candidate.recallTop1, 1);
  assert.equal(report.metrics.candidate.finalPositivePasses, 1);
  assert.equal(report.metrics.candidate.finalCorrectEmpty, 1);
  assert.ok(Number.isFinite(report.latencyP95Ms.pairedCase));
  assert.equal(checkpoints[0].calls.length, 0);
  assert.equal(checkpoints.at(-1).status, "completed");
  assert.equal(JSON.stringify(report).includes(negative.query), false);
});

test("stops after unknown Provider outcome and keeps a prior response receipt on known errors", async () => {
  const { input, checkpoints } = fixtures([positive, negative, { ...negative, id: "unattempted" }]);
  input.parse = (_raw, query, context) => {
    const error = new Error("private upstream details must not be written");
    if (query.id === positive.id) {
      context.onModelResponse({ tokenUsage: { prompt: 55, completion: 11, total: 66 } });
      error.code = "retrieval_policy_unverifiable";
    }
    throw error;
  };
  await assert.rejects(comparePairedRetrieval(input), error => {
    assert.ok(error instanceof PairedEvaluationStopped);
    assert.equal(error.code, "provider_outcome_unknown");
    const { report } = error;
    assert.equal(report.metrics.candidate.unattemptedCases, 1);
    assert.equal(report.metrics.candidate.finalCorrectEmpty, 0);
    assert.deepEqual(report.cases.map(({ id, error: code }) => [id, code]), [
      ["positive", "retrieval_policy_unverifiable"], ["negative", "provider_outcome_unknown"],
    ]);
    assert.equal(report.calls.at(-2).status, "known-failure");
    assert.equal(report.calls.at(-2).usage.total_tokens, 66);
    assert.equal(report.calls.at(-1).status, "unknown");
    assert.equal(report.usage.externalCalls, 2);
    assert.doesNotMatch(JSON.stringify(report), /private upstream details/u);
    assert.equal(checkpoints.at(-1).status, "stopped");
    return true;
  });
});

test("budget preflight and failed durable reservations prevent dispatch", async () => {
  assert.equal(estimateMaxExternalCalls(60, 10, 5), 60);
  const fixture = fixtures();
  await assert.rejects(comparePairedRetrieval({ ...fixture.input, maxExternalCalls: 5 }), RangeError);
  fixture.input.checkpoint = async report => {
    if (report.calls.length) throw new Error("fixture disk unavailable");
  };
  await assert.rejects(comparePairedRetrieval(fixture.input), { code: "checkpoint_failed" });
  assert.equal(fixture.trace.length, 0);
});

test("unverifiable rerank output as a case failure, never as a correct empty", async () => {
  const { input } = fixtures([negative]);
  input.rerank = () => [{ mediaAssetId: "unknown", score: 0.8 }];
  const report = await comparePairedRetrieval(input);
  assert.equal(report.status, "completed-with-errors");
  assert.equal(report.cases[0].error, "retrieval_policy_unverifiable");
  assert.equal(report.metrics.candidate.finalCorrectEmpty, 0);
});
