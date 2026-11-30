import crypto from "crypto";
import { config } from "./config.js";
import { query, withTransaction } from "./db.js";
import {
  extractRepresentativeFrames,
  loadOwnedMediaBytes,
} from "./media-retrieval-media.js";
import { createMediaRetrievalClipRuntime } from "./media-retrieval-clip-runtime.js";
import { createMediaRetrievalRepository } from "./media-retrieval-repository.js";
import { processMediaRetrievalPurgeJob } from "./media-retrieval-purge-job.js";
import { createWorkerHealthReporter } from "./worker-health.js";
import {
  deleteOssObject,
  fetchOssObject,
} from "./oss-service.js";

const sleep = (milliseconds, signal) =>
  new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    if (signal?.aborted) {
      finish();
      return;
    }
    signal?.addEventListener?.("abort", finish, { once: true });
  });

const WORKER_FAILURE_MESSAGES = Object.freeze({
  ENOTFOUND: "Dependency DNS lookup failed.",
  EAI_AGAIN: "Dependency DNS lookup is temporarily unavailable.",
  ECONNREFUSED: "Dependency connection was refused.",
  ETIMEDOUT: "Dependency connection timed out.",
  ENETUNREACH: "Dependency network is unreachable.",
  "28P01": "Database authentication was rejected.",
  "3D000": "Configured database does not exist.",
  "57P03": "Database is not accepting connections.",
});

const safeDiagnosticValue = (value, fallback) => {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim();
  return /^[A-Za-z0-9_.-]{1,64}$/.test(normalized) ? normalized : fallback;
};

export function createMediaRetrievalWorkerFailureLog(error) {
  const errorCode = safeDiagnosticValue(error?.code, "UNKNOWN");
  return {
    type: "media_retrieval_worker_failure",
    errorName: safeDiagnosticValue(error?.name, "Error"),
    errorCode,
    errorMessage:
      WORKER_FAILURE_MESSAGES[errorCode] || "Media retrieval worker stopped unexpectedly.",
  };
}

export function createMediaRetrievalWorkerDependencies({
  repository = createMediaRetrievalRepository({ query, withTransaction }),
  imageClip = createMediaRetrievalClipRuntime(),
  media,
} = {}) {
  return {
    repository,
    imageClip,
    media: media || {
      loadOwnedMediaBytes: (input) => loadOwnedMediaBytes({ ...input, fetchOssObject }),
      extractRepresentativeFrames,
      deleteEphemeralProviderObject: ({ objectKey }) => deleteOssObject({ objectKey }),
    },
  };
}

async function processNextClipImage({ imageClip, media, workerId, signal }) {
  const { repository, provider, userIds, allConsented } = imageClip;
  const job = await repository.claimNextImage({ workerId, userIds, ...(allConsented ? { allConsented } : {}) });
  if (!job) return false;
  try {
    const { bytes } = await media.loadOwnedMediaBytes({ asset: job });
    if (!Buffer.isBuffer(bytes) || bytes.length !== job.byteSize) {
      throw new Error("Media retrieval source changed during read.");
    }
    if (signal?.aborted || !await repository.assertCurrentImageClaim({ job })) return true;
    const vector = await provider.embedImage({ bytes, signal });
    await repository.completeImage({ job, vector });
  } catch (error) {
    if (!signal?.aborted) await repository.failImage({ job, retryable: error?.code !== "asset_not_indexable" });
  }
  return true;
}

async function processNextClipVideo({ imageClip, media, workerId, signal, maxVideoFrames }) {
  const { videoRepository, provider, userIds, allConsented } = imageClip;
  const job = await videoRepository.claimNextVideo({ workerId, userIds, ...(allConsented ? { allConsented } : {}) });
  if (!job) return false;
  try {
    const { bytes, mimeType } = await media.loadOwnedMediaBytes({ asset: job });
    if (!Buffer.isBuffer(bytes) || bytes.length !== job.byteSize) {
      throw new Error("Media retrieval video source changed during read.");
    }
    if (signal?.aborted || !await videoRepository.assertCurrentVideoClaim({ job })) return true;
    const sourceFrames = await media.extractRepresentativeFrames({ bytes, mimeType, maxFrames: maxVideoFrames });
    const frames = [];
    for (const frame of sourceFrames) {
      if (signal?.aborted || !await videoRepository.assertCurrentVideoClaim({ job })) return true;
      const vector = await provider.embedImage({ bytes: frame.bytes, signal });
      frames.push({ timestampMs: frame.timestampMs, vector });
    }
    await videoRepository.completeVideo({ job, frames });
  } catch (error) {
    if (!signal?.aborted) await videoRepository.failVideo({ job, retryable: error?.code !== "asset_not_indexable" });
  }
  return true;
}

export async function runMediaRetrievalWorker({
  repository,
  media,
  imageClip = null,
  signal,
  workerId = `media-retrieval-clip-${crypto.randomUUID()}`,
  maxVideoFrames = config.mediaRetrieval.maxVideoFrames,
  pollMs = config.mediaRetrieval.workerPollMs,
  now = () => Date.now(),
  reportHealth = null,
} = {}) {
  if (!repository || !media || (imageClip?.videoRepository &&
    typeof media.extractRepresentativeFrames !== "function")) {
    throw new TypeError("Media retrieval worker dependencies are incomplete.");
  }
  const requiredRepositoryMethods = [
    "heartbeatMediaRetrievalWorker",
    "runMediaRetrievalRetentionSweep",
    "reclaimExpiredMediaRetrievalJobs",
    "claimMediaRetrievalTemporaryCleanup",
    "completeMediaRetrievalTemporaryCleanup",
    "retryMediaRetrievalTemporaryCleanup",
    "claimMediaRetrievalLifecycleOutbox",
    "createAssetPurgeRunAndJob",
    "claimNextMediaRetrievalJob",
  ];
  if (requiredRepositoryMethods.some((name) => typeof repository[name] !== "function")) {
    throw new TypeError("Media retrieval worker repository contract is incomplete.");
  }
  if (typeof media.deleteEphemeralProviderObject !== "function") {
    throw new TypeError("Media retrieval worker media contract is incomplete.");
  }
  let lastRetentionAt = 0;
  await repository.heartbeatMediaRetrievalWorker({ workerId, state: "starting" });
  let heartbeatInFlight = null;
  let heartbeatFailure = null;
  let processing = false;
  // Video extraction and model calls can exceed the readiness freshness window.
  // Liveness must continue independently of the currently leased job.
  const heartbeatTimer = setInterval(() => {
    if (heartbeatInFlight || heartbeatFailure || signal?.aborted) return;
    heartbeatInFlight = Promise.resolve()
      .then(() => repository.heartbeatMediaRetrievalWorker({ workerId, state: "ready" }))
      .then(() => { if (processing && !signal?.aborted) reportHealth?.(true); })
      .catch(error => { heartbeatFailure = error; })
      .finally(() => { heartbeatInFlight = null; });
  }, 10_000);
  heartbeatTimer.unref?.();
  try {
    while (!signal?.aborted) {
      if (heartbeatFailure) throw heartbeatFailure;
      await repository.heartbeatMediaRetrievalWorker({ workerId, state: "ready" });
      if (now() - lastRetentionAt >= 24 * 60 * 60 * 1000) {
        await repository.runMediaRetrievalRetentionSweep({ now: new Date(now()) });
        lastRetentionAt = now();
      }
      await repository.reclaimExpiredMediaRetrievalJobs();
      const cleanupTask = await repository.claimMediaRetrievalTemporaryCleanup({ workerId });
      if (cleanupTask) {
        reportHealth?.(true);
        processing = true;
        try {
          await media.deleteEphemeralProviderObject({ objectKey: cleanupTask.objectKey || cleanupTask.object_key });
          await repository.completeMediaRetrievalTemporaryCleanup({ cleanupTaskId: cleanupTask.id, workerId });
        } catch {
          await repository.retryMediaRetrievalTemporaryCleanup({ cleanupTaskId: cleanupTask.id, workerId });
        } finally {
          processing = false;
        }
        continue;
      }
      const outbox = await repository.claimMediaRetrievalLifecycleOutbox({ workerId });
      if (outbox) {
        await repository.createAssetPurgeRunAndJob({ outboxId: outbox.id, workerId });
        reportHealth?.(true);
        continue;
      }
      let processedClip = false;
      if (imageClip?.provider) {
        let ready = false;
        try {
          await imageClip.provider.checkReady({ signal });
          ready = true;
        } catch {
          // Keep purge and existing maintenance runnable during encoder outages.
        }
        if (ready && !signal?.aborted) {
          processing = true;
          try {
            const enrolled = imageClip.allConsented
              ? await imageClip.repository.enrollConsentedAccounts() : 0;
            const processedImage = await processNextClipImage({ imageClip, media, workerId, signal });
            const processedVideo = imageClip.videoRepository && !signal?.aborted
              && await processNextClipVideo({ imageClip, media, workerId, signal, maxVideoFrames });
            const activated = imageClip.allConsented && !signal?.aborted
              ? await imageClip.repository.activateCoveredConsentedAccounts() : 0;
            processedClip = processedImage || processedVideo || enrolled > 0 || activated > 0;
          } finally {
            processing = false;
          }
        }
        if (signal?.aborted) break;
      }
      const job = await repository.claimNextMediaRetrievalJob({ workerId });
      reportHealth?.(true);
      if (job) {
        processing = true;
        try {
          await processMediaRetrievalPurgeJob({ job, repository, workerId });
        } finally {
          processing = false;
        }
        continue;
      }
      if (!processedClip) await sleep(pollMs, signal);
    }
    if (heartbeatFailure) throw heartbeatFailure;
  } finally {
    clearInterval(heartbeatTimer);
    if (heartbeatInFlight) await heartbeatInFlight;
    reportHealth?.(false);
    if (!heartbeatFailure) await repository.heartbeatMediaRetrievalWorker({ workerId, state: "stopped" });
  }
  if (heartbeatFailure) throw heartbeatFailure;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const dependencies = createMediaRetrievalWorkerDependencies();
  runMediaRetrievalWorker({
    ...dependencies,
    signal: controller.signal,
    reportHealth: createWorkerHealthReporter(),
  }).catch((error) => {
    console.error(JSON.stringify(createMediaRetrievalWorkerFailureLog(error)));
    process.exitCode = 1;
  });
}
