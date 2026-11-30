import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const { buildMediaRetrievalRuntimeStatus } = await import("../src/media-retrieval-runtime-status.js");
const { registerAdminMediaRetrievalRoutes } = await import("../src/routes/admin-media-retrieval-routes.js");
const { config } = await import("../src/config.js");

test("runtime status remains temporarily unavailable when provider, worker, vector, budget, or controls are not ready", async () => {
  const status = await buildMediaRetrievalRuntimeStatus({
    evaluatedAt: new Date("2026-08-06T00:00:00.000Z"),
    configStatus: {
      configured: true,
      enabled: true,
      providerCallsEnabled: false,
      globalDailyBudgetFen: 1000,
      missing: ["provider-calls-disabled"],
      apiKey: "must-not-serialize",
      apiBaseUrl: "https://must-not-serialize.example/api/v1",
    },
    vectorReady: true,
    ossReady: true,
    overview: {
      controls: {
        agent_enabled: true,
        provider_calls_enabled: false,
        index_requests_enabled: true,
        lifecycle: "sandbox",
        global_daily_budget_fen: 1000,
      },
      workerLastSeenAt: "2026-08-05T23:59:50.000Z",
      globalCost: { reserved_fen: 0, estimated_fen: 0, unknown_fen: 0 },
    },
  });

  assert.equal(status.publicAvailability.state, "temporarily-unavailable");
  assert.equal(status.publicAvailability.canStartRun, false);
  assert.ok(status.publicAvailability.reasonCodes.includes("not-ready"));
  assert.equal(JSON.stringify(status).includes("must-not-serialize"), false);
});

test("runtime status becomes route-eligible only for a live, ready, budgeted limited release", async () => {
  const status = await buildMediaRetrievalRuntimeStatus({
    evaluatedAt: new Date("2026-08-06T00:00:00.000Z"),
    configStatus: {
      configured: true,
      enabled: true,
      providerCallsEnabled: true,
      globalDailyBudgetFen: 1000,
      missing: [],
    },
    vectorReady: true,
    ossReady: true,
    overview: {
      controls: {
        agent_enabled: true,
        provider_calls_enabled: true,
        index_requests_enabled: true,
        lifecycle: "limited_release",
        global_daily_budget_fen: 1000,
      },
      workerLastSeenAt: "2026-08-05T23:59:50.000Z",
      globalCost: { reserved_fen: 0, estimated_fen: 0, unknown_fen: 0 },
    },
  });
  assert.equal(status.routeEligibility.canRouteNewRun, true);
  assert.equal(status.publicAvailability.state, "available");
});

test("a stalled loopback encoder probe leaves the worker live and media retrieval not ready", { timeout: 5_000 }, async (t) => {
  const { mediaRetrieval, mediaRetrievalClip, newApi } = config;
  t.after(() => Object.assign(config, { mediaRetrieval, mediaRetrievalClip, newApi }));
  Object.assign(config, {
    mediaRetrieval: { ...mediaRetrieval, enabled: true, providerCallsEnabled: true },
    mediaRetrievalClip: { baseUrl: "http://127.0.0.1:18772", userIds: ["test-account"] },
    newApi: { ...newApi, baseUrl: "https://responses.example.invalid", apiKey: "test-only-key", albumModel: "fixture-album-model" },
  });
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const readinessDeadline = t.mock.method(AbortSignal, "timeout", () => timeout(10));
  const fetch = t.mock.method(globalThis, "fetch", async () => new Promise(() => {}));

  const evaluatedAt = new Date("2026-08-06T00:00:00.000Z");
  const status = await buildMediaRetrievalRuntimeStatus({
    evaluatedAt,
    vectorReady: true,
    ossReady: true,
    overview: {
      controls: { agent_enabled: true, provider_calls_enabled: true, index_requests_enabled: true, lifecycle: "available" },
      workerLastSeenAt: evaluatedAt,
    },
  });

  assert.deepEqual(readinessDeadline.mock.calls.map(call => call.arguments), [[2_000]]);
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), ["http://127.0.0.1:18772/internal/clip/v1/ready"]);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(status.liveness.state, "healthy");
  assert.equal(status.readiness.state, "not-ready");
  assert.equal(status.routeEligibility.canRouteNewRun, false);
});

test("runtime status treats NULL cost ceiling as available without hiding actual spend", async () => {
  const status = await buildMediaRetrievalRuntimeStatus({
    evaluatedAt: new Date("2026-08-06T00:00:00.000Z"),
    configStatus: {
      configured: true,
      enabled: true,
      providerCallsEnabled: true,
      missing: [],
    },
    vectorReady: true,
    ossReady: true,
    overview: {
      controls: {
        agent_enabled: true,
        provider_calls_enabled: true,
        index_requests_enabled: true,
        lifecycle: "available",
        global_daily_budget_fen: null,
      },
      workerLastSeenAt: "2026-08-05T23:59:50.000Z",
      globalCost: { reserved_fen: 10_000_000, estimated_fen: 50_000_000, unknown_fen: 0 },
    },
  });

  assert.equal(status.capacity.state, "available");
  assert.equal(status.routeEligibility.canRouteNewRun, true);
});

test("admin media retrieval routes expose only overview, runs, and bounded controls", () => {
  const routes = [];
  const app = {
    get: (path, ...handlers) => routes.push({ method: "GET", path, handlers }),
    patch: (path, ...handlers) => routes.push({ method: "PATCH", path, handlers }),
  };
  const authenticate = () => {};
  const requireAdmin = () => () => {};
  registerAdminMediaRetrievalRoutes(app, {
    authenticate,
    requireAdmin,
    asyncHandler: (handler) => handler,
    dependencies: {},
  });
  assert.deepEqual(routes.map((route) => `${route.method} ${route.path}`), [
    "GET /api/admin/media-retrieval/overview",
    "GET /api/admin/media-retrieval/runs",
    "PATCH /api/admin/media-retrieval/controls",
  ]);
});

test("admin overview publishes the frozen minimum App build and operator-only diagnostics", async () => {
  const routes = [];
  const permissionChecks = [];
  const diagnostic = { agentRunId: "test-run", stage: "timeout", operation: "image-description" };
  const app = {
    get: (path, ...handlers) => routes.push({ method: "GET", path, handlers }),
    patch: () => {},
  };
  registerAdminMediaRetrievalRoutes(app, {
    authenticate: () => {},
    requireAdmin: (permission) => { permissionChecks.push(permission); return () => {}; },
    asyncHandler: (handler) => handler,
    dependencies: {
      listDiagnostics: async () => [diagnostic],
      getOverview: async () => ({
        controls: {},
        queue: {},
        globalCost: {},
        recentRuns: [],
      }),
      buildRuntimeStatus: async () => ({
        publicAvailability: {
          state: "temporarily-unavailable",
          canStartRun: false,
          reasonCodes: ["not-ready"],
        },
      }),
    },
  });

  const overview = routes.find((route) => route.path === "/api/admin/media-retrieval/overview");
  let responseBody;
  await overview.handlers.at(-1)({}, { json: (body) => { responseBody = body; } });

  assert.equal(responseBody.data.agentCard.minimumAppBuild, 45);
  assert.deepEqual(responseBody.data.diagnostics, [diagnostic]);
  assert.ok(permissionChecks.every((permission) => permission === "agents:manage"));
});
