import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const { processMediaRetrievalPurgeJob } = await import("../src/media-retrieval-purge-job.js");
const {
  createMediaRetrievalWorkerFailureLog,
  runMediaRetrievalWorker,
} = await import("../src/media-retrieval-worker.js");
const USER_ID = "11111111-1111-4111-8111-111111111111";
const RUN_ID = "22222222-2222-4222-8222-222222222222";

const PROCESS_REPOSITORY_CONTRACT = {
  heartbeatMediaRetrievalJob: async () => true,
};

const WORKER_REPOSITORY_CONTRACT = {
  heartbeatMediaRetrievalWorker: async () => null,
  runMediaRetrievalRetentionSweep: async () => null,
  reclaimExpiredMediaRetrievalJobs: async () => null,
  claimMediaRetrievalTemporaryCleanup: async () => null,
  completeMediaRetrievalTemporaryCleanup: async () => true,
  retryMediaRetrievalTemporaryCleanup: async () => true,
  claimMediaRetrievalLifecycleOutbox: async () => null,
  createAssetPurgeRunAndJob: async () => null,
  claimNextMediaRetrievalJob: async () => null,
};

const WORKER_MEDIA_CONTRACT = {
  deleteEphemeralProviderObject: async () => null,
};

test("worker startup failures expose a useful category without leaking connection details", () => {
  const error = new Error(
    "getaddrinfo ENOTFOUND postgres://database-user:database-password@removed.internal/app",
  );
  error.code = "ENOTFOUND";

  const diagnostic = createMediaRetrievalWorkerFailureLog(error);

  assert.deepEqual(diagnostic, {
    type: "media_retrieval_worker_failure",
    errorName: "Error",
    errorCode: "ENOTFOUND",
    errorMessage: "Dependency DNS lookup failed.",
  });
  const serialized = JSON.stringify(diagnostic);
  assert.equal(serialized.includes("database-password"), false);
  assert.equal(serialized.includes("removed.internal"), false);
});

test("worker startup failures do not copy unknown messages or unsafe codes into logs", () => {
  const error = new Error("token=secret-value");
  error.name = "Unsafe Error Name: secret-value";
  error.code = "postgres://user:password@host/database";

  assert.deepEqual(createMediaRetrievalWorkerFailureLog(error), {
    type: "media_retrieval_worker_failure",
    errorName: "Error",
    errorCode: "UNKNOWN",
    errorMessage: "Media retrieval worker stopped unexpectedly.",
  });
});

test("the worker prioritizes deletion outbox work before index jobs and stops cleanly", async () => {
  const controller = new AbortController();
  const states = [];
  const lifecycleCalls = [];
  let retentionRuns = 0;
  let indexClaimed = false;
  const repository = {
    ...WORKER_REPOSITORY_CONTRACT,
    heartbeatMediaRetrievalWorker: async ({ state }) => states.push(state),
    runMediaRetrievalRetentionSweep: async () => { retentionRuns += 1; },
    reclaimExpiredMediaRetrievalJobs: async () => lifecycleCalls.push("reclaim"),
    claimMediaRetrievalLifecycleOutbox: async () => {
      lifecycleCalls.push("outbox");
      return { id: "outbox-1" };
    },
    createAssetPurgeRunAndJob: async () => controller.abort(),
    claimNextMediaRetrievalJob: async () => { indexClaimed = true; return null; },
  };

  await runMediaRetrievalWorker({
    repository,
    provider: {},
    media: WORKER_MEDIA_CONTRACT,
    signal: controller.signal,
    workerId: "worker-test",
    now: () => 24 * 60 * 60 * 1000,
    pollMs: 1,
  });

  assert.equal(retentionRuns, 1);
  assert.equal(indexClaimed, false);
  assert.deepEqual(states, ["starting", "ready", "stopped"]);
  assert.deepEqual(lifecycleCalls, ["reclaim", "outbox"]);
});

test("the worker claims and retries durable temporary-object cleanup before new indexing work", async () => {
  const controller = new AbortController();
  const calls = [];
  const repository = {
    ...WORKER_REPOSITORY_CONTRACT,
    heartbeatMediaRetrievalWorker: async ({ state }) => calls.push(`heartbeat:${state}`),
    runMediaRetrievalRetentionSweep: async () => null,
    reclaimExpiredMediaRetrievalJobs: async () => null,
    claimMediaRetrievalTemporaryCleanup: async () => ({
      id: "cleanup-task",
      object_key: "users/test/media-retrieval-tmp/object.webp",
    }),
    completeMediaRetrievalTemporaryCleanup: async ({ cleanupTaskId, workerId }) => {
      calls.push(`complete:${cleanupTaskId}:${workerId}`);
      controller.abort();
      return true;
    },
    claimMediaRetrievalLifecycleOutbox: async () => {
      throw new Error("must not reach lifecycle outbox before cleanup");
    },
  };

  await runMediaRetrievalWorker({
    repository,
    provider: {},
    media: {
      ...WORKER_MEDIA_CONTRACT,
      deleteEphemeralProviderObject: async ({ objectKey }) => calls.push(`delete:${objectKey}`),
    },
    signal: controller.signal,
    workerId: "worker-cleanup",
    now: () => 24 * 60 * 60 * 1000,
    pollMs: 1,
  });

  assert.deepEqual(calls, [
    "heartbeat:starting",
    "heartbeat:ready",
    "delete:users/test/media-retrieval-tmp/object.webp",
    "complete:cleanup-task:worker-cleanup",
    "heartbeat:stopped",
  ]);
});

test("worker liveness stays fresh during long processing and stops after shutdown", async (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const controller = new AbortController();
  const states = [];
  let signalBusy;
  let finishWork;
  const busy = new Promise(resolve => { signalBusy = resolve; });
  const pending = new Promise(resolve => { finishWork = resolve; });
  const repository = {
    ...WORKER_REPOSITORY_CONTRACT,
    heartbeatMediaRetrievalWorker: async ({ state }) => states.push(state),
    claimMediaRetrievalTemporaryCleanup: async () => ({ id: "long-cleanup", objectKey: "test-only-object" }),
    completeMediaRetrievalTemporaryCleanup: async () => { controller.abort(); return true; },
  };
  const worker = runMediaRetrievalWorker({
    repository, provider: {}, signal: controller.signal, workerId: "long-work-test", pollMs: 1,
    media: { deleteEphemeralProviderObject: async () => { signalBusy(); await pending; } },
  });
  await busy;
  try {
    context.mock.timers.tick(10_000);
    await Promise.resolve();
    assert.deepEqual(states, ["starting", "ready", "ready"]);
  } finally {
    finishWork();
    await worker;
  }
  assert.equal(states.at(-1), "stopped");
  const count = states.length;
  context.mock.timers.tick(60_000);
  await Promise.resolve();
  assert.equal(states.length, count);
});

test("background heartbeat failure stops dispatch after the current bounded operation", async (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const controller = new AbortController();
  let calls = 0;
  let signalBusy;
  let finishWork;
  const busy = new Promise(resolve => { signalBusy = resolve; });
  const pending = new Promise(resolve => { finishWork = resolve; });
  const failure = new Error("test-only-heartbeat-failure");
  const worker = runMediaRetrievalWorker({
    signal: controller.signal, workerId: "heartbeat-error-test", pollMs: 1, provider: {},
    repository: {
      ...WORKER_REPOSITORY_CONTRACT,
      heartbeatMediaRetrievalWorker: async () => { if (++calls >= 3) throw failure; },
      claimMediaRetrievalTemporaryCleanup: async () => ({ id: "long-cleanup", objectKey: "test-only-object" }),
      completeMediaRetrievalTemporaryCleanup: async () => { controller.abort(); return true; },
    },
    media: { deleteEphemeralProviderObject: async () => { signalBusy(); await pending; } },
  });
  const rejected = assert.rejects(worker, error => error === failure);
  await busy;
  try {
    context.mock.timers.tick(10_000);
    await Promise.resolve();
    assert.equal(calls, 3);
  } finally {
    finishWork();
    await rejected;
  }
  const count = calls;
  context.mock.timers.tick(60_000);
  await Promise.resolve();
  assert.equal(calls, count);
});

test("a purge job only succeeds after physical derived-artifact deletion reports zero residue", async () => {
  const calls = [];
  const repository = {
    ...PROCESS_REPOSITORY_CONTRACT,
    appendAgentRunEvent: async (event) => calls.push({ type: "event", event }),
    purgeMediaRetrievalArtifacts: async (input) => {
      calls.push({ type: "purge", input });
      return { deletedSegments: 2, residueCount: 0 };
    },
    completeMediaRetrievalJob: async (input) => calls.push({ type: "complete", input }),
    failMediaRetrievalJob: async (input) => calls.push({ type: "fail", input }),
  };

  const result = await processMediaRetrievalPurgeJob({
    job: { id: "purge-job", userId: USER_ID, agentRunId: RUN_ID, jobType: "purge-user" },
    repository,
    workerId: "worker-1",
  });

  assert.deepEqual(result, { status: "succeeded" });
  assert.equal(calls.filter((call) => call.type === "purge").length, 1);
  assert.equal(calls.filter((call) => call.type === "complete").length, 1);
  assert.equal(calls.filter((call) => call.type === "fail").length, 0);
});

test("a purge job fails closed when the repository cannot prove zero derived-artifact residue", async () => {
  const calls = [];
  const repository = {
    ...PROCESS_REPOSITORY_CONTRACT,
    appendAgentRunEvent: async () => null,
    purgeMediaRetrievalArtifacts: async () => ({ deletedSegments: 0, residueCount: 1 }),
    completeMediaRetrievalJob: async () => calls.push("complete"),
    failMediaRetrievalJob: async (input) => calls.push(input),
  };

  const result = await processMediaRetrievalPurgeJob({
    job: { id: "purge-job", userId: USER_ID, agentRunId: RUN_ID, jobType: "purge-asset", mediaAssetId: "asset-a" },
    repository,
    workerId: "worker-1",
  });

  assert.deepEqual(result, { status: "failed", failureCode: "retrieval_purge_incomplete" });
  assert.deepEqual(calls, [{
    jobId: "purge-job",
    workerId: "worker-1",
    lifecycleStatus: "failed",
    failureCode: "retrieval_purge_incomplete",
  }]);
});
