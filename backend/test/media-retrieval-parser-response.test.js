import assert from "node:assert/strict";
import test from "node:test";

import { createMediaRetrievalClipProvider } from "../src/media-retrieval-clip-provider.js";
import { createMediaRetrievalUserService, MediaRetrievalServiceError } from "../src/media-retrieval-user-service.js";
import { toPublicMediaRetrievalError } from "../src/media-retrieval-errors.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const modelUrl = "https://query-model.example/v1";
const model = "test-album-model";
const query = "yellow dress on a beach";
const reservation = { reserved: true, reservationId: "fixture-reservation", amountFen: 1 };
const active = async () => ({ state: "active", complete: true });

const malformedResponse = (candidate) => new Response("data: " + JSON.stringify({
  type: "response.completed", response: {
    status: "completed", model,
    output: [{ type: "message", role: "assistant", status: "completed", content: [
      { type: "output_text", text: JSON.stringify(candidate) },
    ] }],
  },
}) + "\n\n", { headers: { "Content-Type": "text/event-stream" } });

const repositoryForSearch = (transitions, settlements) => ({
  getMediaRetrievalProfile: async () => ({ indexState: "enabled", consentVersion: "media-retrieval-consent-v1", indexEpoch: 1 }),
  createOrGetMediaRetrievalRun: async () => ({
    reused: false,
    run: { id: "33333333-3333-4333-8333-333333333333", traceId: "a".repeat(32) },
  }),
  transitionMediaRetrievalRun: async (input) => {
    transitions.push(input);
    return { id: input.agentRunId };
  },
  reserveProviderBudget: async () => reservation,
  settleProviderBudget: async (input) => { settlements.push(input); },
});

const malformedCases = [
  ...[
    { parseConfidence: "high" },
    { spans: "private-provider-marker", parseConfidence: "high" },
    { spans: [null], parseConfidence: "high" },
    { spans: [{ text: 7, role: "visual" }], parseConfidence: "high" },
    { spans: [{ text: "", role: "visual" }], parseConfidence: "high" },
    { spans: [{ text: "x".repeat(241), role: "visual" }], parseConfidence: "high" },
    { spans: [{ text: "private-provider-marker", role: "unknown" }], parseConfidence: "high" },
    { spans: [{ text: "private-provider-marker", role: "visual", extra: true }], parseConfidence: "high" },
    { spans: Array(37).fill({ text: "x", role: "visual" }), parseConfidence: "high" },
    { spans: [], parseConfidence: "unsupported" },
    { spans: [], parseConfidence: 1 },
    { spans: [] },
    { spans: [], parseConfidence: "high", extra: true },
    { spans: [{ text: "beach yellow dress", role: "visual" }], parseConfidence: "high" },
  ].map((candidate, index) => ({ label: "v3 malformed source " + index, marker: "private-provider-marker", candidate })),
  {
    label: "missing visual constraints",
    marker: "provider-body-missing-constraints",
    candidate: { visualQuery: "provider-body-missing-constraints", identityTerms: [], parseConfidence: "high" },
  },
  {
    label: "non-array visual constraints",
    marker: "provider-body-invalid-constraints",
    candidate: { visualQuery: "provider-body-invalid-constraints", visualConstraints: "provider-body-invalid-constraints", identityTerms: [], parseConfidence: "high" },
  },
  {
    label: "too many visual constraints",
    marker: "provider-body-many-constraints",
    candidate: { visualQuery: "provider-body-many-constraints", visualConstraints: Array(12).fill("provider-body-many-constraints"), identityTerms: [], parseConfidence: "high" },
  },
  {
    label: "string identityTerms",
    marker: "Summer",
    candidate: { visualQuery: "provider-body-string-marker", visualConstraints: ["provider-body-string-marker"], identityTerms: "Summer", parseConfidence: "high" },
  },
  {
    label: "missing identityTerms",
    marker: "provider-body-missing-marker",
    candidate: { visualQuery: "provider-body-missing-marker", visualConstraints: ["provider-body-missing-marker"], parseConfidence: "high" },
  },
  {
    label: "missing visualQuery",
    marker: "provider-body-missing-visual-marker",
    candidate: { identityTerms: ["provider-body-missing-visual-marker"], parseConfidence: "high" },
  },
  {
    label: "missing parseConfidence",
    marker: "provider-body-missing-confidence-marker",
    candidate: { visualQuery: "provider-body-missing-confidence-marker", visualConstraints: ["provider-body-missing-confidence-marker"], identityTerms: [] },
  },
  {
    label: "null identityTerms",
    marker: "provider-body-null-marker",
    candidate: { visualQuery: "provider-body-null-marker", visualConstraints: ["provider-body-null-marker"], identityTerms: null, parseConfidence: "high" },
  },
  {
    label: "object identityTerms",
    marker: "provider-body-object-marker",
    candidate: { visualQuery: "provider-body-object-marker", visualConstraints: ["provider-body-object-marker"], identityTerms: { value: "Summer" }, parseConfidence: "high" },
  },
  {
    label: "mixed-type identityTerms",
    marker: "provider-body-mixed-marker",
    candidate: { visualQuery: "provider-body-mixed-marker", visualConstraints: ["provider-body-mixed-marker"], identityTerms: ["Summer", 7], parseConfidence: "high" },
  },
  {
    label: "overlong identity term",
    marker: "overlong-provider-marker",
    candidate: { visualQuery: "overlong-provider-marker", visualConstraints: ["overlong-provider-marker"], identityTerms: ["overlong-provider-marker".repeat(4)], parseConfidence: "high" },
  },
  {
    label: "too many identity terms",
    marker: "overflow-provider-marker-0",
    candidate: {
      visualQuery: "provider-body-overflow-marker", visualConstraints: ["provider-body-overflow-marker"],
      identityTerms: Array.from({ length: 13 }, (_, index) => `overflow-provider-marker-${index}`),
      parseConfidence: "high",
    },
  },
  {
    label: "unsupported parse confidence",
    marker: "provider-body-confidence-marker",
    candidate: { visualQuery: "provider-body-confidence-marker", visualConstraints: ["provider-body-confidence-marker"], identityTerms: [], parseConfidence: "unsupported" },
  },
  {
    label: "non-string visualQuery",
    marker: "provider-body-visual-marker",
    candidate: { visualQuery: { marker: "provider-body-visual-marker" }, identityTerms: [], parseConfidence: "high" },
  },
];

test("production parser schema rejects every malformed response before retrieval or embedding", async () => {
  for (const scenario of malformedCases) {
    const requests = [];
    const transitions = [];
    const settlements = [];
    const clipProvider = createMediaRetrievalClipProvider({
      baseUrl: "http://127.0.0.1:18772", modelBaseUrl: modelUrl, apiKey: "fixture-key", model,
      fetchImpl: async (url) => {
        requests.push(url);
        assert.equal(url, modelUrl + "/responses");
        return malformedResponse(scenario.candidate);
      },
    });

    await assert.rejects(() => clipProvider.parseRetrievalQuery({ query, reservation }), (error) => {
      assert.equal(error.code, "retrieval_policy_unverifiable", scenario.label);
      assert.equal(error.status, 422, scenario.label);
      assert.equal(String(error.message).includes(scenario.marker), false, scenario.label);
      return true;
    });
    assert.deepEqual(requests.splice(0), [modelUrl + "/responses"], scenario.label);

    const service = createMediaRetrievalUserService({
      clipProvider,
      clipAllConsented: true,
      clipRepository: {
        getAccountState: active,
        searchImageSegments: async () => assert.fail("Malformed parser output reached retrieval"),
      },
      clipVideoRepository: { getVideoAccountState: active },
      getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
      repository: repositoryForSearch(transitions, settlements),
    });
    let serviceError = null;
    await assert.rejects(
      () => service.searchMediaRetrieval({ userId: USER_ID, kind: "image", query }),
      (error) => {
        serviceError = error;
        return error instanceof MediaRetrievalServiceError && error.code === "retrieval_policy_unverifiable";
      },
    );

    assert.deepEqual(requests, [modelUrl + "/responses"], scenario.label);
    assert.equal(settlements.length, 1, scenario.label);
    assert.equal(settlements[0].disposition, "estimated", scenario.label);
    assert.equal(transitions.at(-1)?.failureCode, "retrieval_policy_unverifiable", scenario.label);
    const publicError = toPublicMediaRetrievalError(serviceError);
    assert.deepEqual(Object.keys(publicError).sort(), ["code", "message", "retryable"], scenario.label);
    assert.equal(publicError.code, "retrieval_policy_unverifiable", scenario.label);
    const safeOutput = JSON.stringify({ publicError, transitions, error: {
      code: serviceError.code,
      message: serviceError.message,
    } });
    assert.equal(safeOutput.includes(JSON.stringify(scenario.candidate)), false, scenario.label);
    assert.equal(safeOutput.includes(scenario.marker), false, scenario.label);
  }
});
