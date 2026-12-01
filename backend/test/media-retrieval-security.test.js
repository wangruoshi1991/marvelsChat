import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const {
  createMediaRetrievalUserService: createUserService,
  MediaRetrievalServiceError,
} = await import("../src/media-retrieval-user-service.js");
const { toPublicMediaRetrievalError } = await import("../src/media-retrieval-errors.js");

const userId = "11111111-1111-4111-8111-111111111111";
const availableCoverage = { state: "active", complete: true, indexedAssets: 0, totalAssets: 0 };
const enabledProfile = { indexState: "enabled", consentVersion: "media-retrieval-consent-v1", indexEpoch: 1 };
const createMediaRetrievalUserService = (input) => createUserService({
  clipUserIds: [userId],
  clipRepository: { getAccountState: async () => availableCoverage },
  clipVideoRepository: { getVideoAccountState: async () => availableCoverage },
  getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
  ...input,
});

test("media retrieval public errors always expose only code, message, and retryable", () => {
  const error = new MediaRetrievalServiceError("retrieval_service_unavailable");
  assert.deepEqual(toPublicMediaRetrievalError(error), {
    code: "retrieval_service_unavailable",
    message: "Media retrieval is temporarily unavailable.",
    retryable: true,
  });
  assert.deepEqual(toPublicMediaRetrievalError(new Error("database password=secret")), {
    code: "retrieval_service_unavailable",
    message: "Media retrieval is temporarily unavailable.",
    retryable: true,
  });
});

test("another user receives a safe not-found result for an Agent run and no events", async () => {
  let eventQueryCalled = false;
  const service = createMediaRetrievalUserService({
    repository: {
      getAgentRunForUser: async () => null,
      listAgentRunEventsForUser: async () => {
        eventQueryCalled = true;
        return [];
      },
    },
  });

  await assert.rejects(
    () => service.getAgentRunEvents({
      userId: "22222222-2222-4222-8222-222222222222",
      agentRunId: "11111111-1111-4111-8111-111111111111",
      afterSequence: 0,
    }),
    (error) => error.code === "run_not_found" && error.status === 404,
  );
  assert.equal(eventQueryCalled, false);
});

test("a disabled provider rejects a generic visual query instead of silently falling back to loose local matching", async () => {
  const service = createMediaRetrievalUserService({
    clipProvider: null,
    repository: {
      getMediaRetrievalProfile: async () => enabledProfile,
      createOrGetMediaRetrievalRun: async () => assert.fail("disabled provider must not create a run"),
    },
  });
  await assert.rejects(service.searchMediaRetrieval({ userId, kind: "image", query: "黄色连衣裙" }),
    { code: "retrieval_service_unavailable" });
});

test("incomplete model source coverage rejects without embedding or exact identity fallback", async () => {
  const embeddedTexts = [];
  const service = createMediaRetrievalUserService({
    clipProvider: {
      parseRetrievalQuery: async () => ({ spans: [{ text: "Alice wearing a yellow dress", role: "visual" }], parseConfidence: "high" }),
      embedText: async ({ input }) => { embeddedTexts.push(input.text); },
    },
    repository: {
      getMediaRetrievalProfile: async () => ({ indexState: "enabled", consentVersion: "media-retrieval-consent-v1", indexEpoch: 1 }),
      createOrGetMediaRetrievalRun: async () => ({ reused: false, run: { id: "33333333-3333-4333-8333-333333333333", traceId: "a".repeat(32) } }),
      transitionMediaRetrievalRun: async ({ agentRunId }) => ({ id: agentRunId }),
      reserveProviderBudget: async () => ({ reserved: true, reservationId: "reservation" }),
      settleProviderBudget: async () => null,
    },
  });

  await assert.rejects(service.searchMediaRetrieval({
    userId: "11111111-1111-4111-8111-111111111111",
    query: "celebrity Alice wearing a yellow dress",
  }), error => error.code === "retrieval_policy_unverifiable");

  assert.equal(embeddedTexts.length, 0);
});

test("a non-routeable runtime blocks a new run and model dispatch", async () => {
  let repositoryCalled = false;
  const service = createMediaRetrievalUserService({
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: false } }),
    clipProvider: { parseRetrievalQuery: async () => { throw new Error("must not be called"); } },
    repository: {
      getMediaRetrievalProfile: async () => enabledProfile,
      createOrGetMediaRetrievalRun: async () => { repositoryCalled = true; },
    },
  });

  await assert.rejects(
    () => service.searchMediaRetrieval({
      userId: "11111111-1111-4111-8111-111111111111",
      query: "穿黄裙子的照片",
    }),
    (error) => error.code === "retrieval_service_unavailable" && error.status === 503,
  );
  assert.equal(repositoryCalled, false);
});

test("user status projects only safe public availability from the runtime", async () => {
  const service = createMediaRetrievalUserService({
    getRuntimeStatus: async () => ({
      publicAvailability: {
        state: "temporarily-unavailable",
        canStartRun: false,
        reasonCodes: ["not-ready"],
      },
      apiKey: "must-not-leak",
      apiBaseUrl: "https://must-not-leak.example",
    }),
    repository: {
      getMediaRetrievalStatusForUser: async () => ({
        profile: null,
        recentRuns: [],
        jobs: {},
        quota: {},
      }),
    },
  });

  const status = await service.getMediaRetrievalStatus({ userId: "11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(status.availability, {
    state: "temporarily-unavailable",
    canStartRun: false,
    reasonCodes: ["not-ready"],
  });
  assert.equal(JSON.stringify(status).includes("must-not-leak"), false);
});

test("user status derives remaining quota from persisted operator controls instead of fixed product constants", async () => {
  const service = createMediaRetrievalUserService({
    repository: {
      getMediaRetrievalStatusForUser: async () => ({
        profile: { indexState: "enabled", consentVersion: "media-retrieval-consent-v1" },
        recentRuns: [],
        jobs: {},
        quota: { action_count: 2, monthly_committed_fen: 125 },
        limits: { userDailyRequestLimit: 9, userMonthlyBudgetFen: 900 },
      }),
    },
  });

  const status = await service.getMediaRetrievalStatus({ userId: "11111111-1111-4111-8111-111111111111" });

  assert.deepEqual(status.quota, { dailyRemaining: 7, monthlyRemainingFen: 775 });
});

test("user status returns NULL for explicitly unlimited search and spending limits", async () => {
  const service = createMediaRetrievalUserService({
    repository: {
      getMediaRetrievalStatusForUser: async () => ({
        profile: { indexState: "enabled", consentVersion: "media-retrieval-consent-v1" },
        recentRuns: [],
        jobs: {},
        quota: { action_count: 500, monthly_committed_fen: 500000 },
        limits: { userDailyRequestLimit: null, userMonthlyBudgetFen: null },
      }),
    },
  });

  const status = await service.getMediaRetrievalStatus({ userId: "11111111-1111-4111-8111-111111111111" });

  assert.deepEqual(status.quota, { dailyRemaining: null, monthlyRemainingFen: null });
});

test("upload indexing exposes a recoverable not-queued outcome instead of silently returning null", async () => {
  const service = createMediaRetrievalUserService({
    getRuntimeStatus: async () => ({ routeEligibility: { canRouteNewRun: true } }),
    clipProvider: null,
    repository: {},
  });

  const outcome = await service.enqueueUploadedMediaAsset({
    userId: "11111111-1111-4111-8111-111111111111",
    mediaAssetId: "22222222-2222-4222-8222-222222222222",
  });

  assert.deepEqual(outcome, { queued: false, reasonCode: "retrieval_not_enabled" });
});
