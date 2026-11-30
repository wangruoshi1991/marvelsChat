export const OWNED_MEDIA_METADATA_METHOD = "owned-media-metadata-v1";

export const MEDIA_RETRIEVAL_CONSENT_VERSION = "media-retrieval-consent-v1";
export const MEDIA_RETRIEVAL_MINIMUM_APP_BUILD = 45;

export const MEDIA_RETRIEVAL_LIFECYCLE_STATUSES = Object.freeze([
  "accepted",
  "queued",
  "running",
  "awaiting_user",
  "purging",
  "succeeded",
  "failed",
  "cancelled",
  "blocked",
]);

export const MEDIA_RETRIEVAL_LIMITS = Object.freeze({
  maxVideoFrames: 6,
  sourceImageMaxBytes: 25 * 1024 * 1024,
  sourceVideoMaxBytes: 250 * 1024 * 1024,
  decodedImageMaxPixels: 40_000_000,
  videoMaxDurationSeconds: 600,
  mediaToolTimeoutMs: 60_000,
  maxDescriptorSummaryLength: 160,
  maxDescriptorItemLength: 160,
  maxDescriptorArrayItems: 12,
  rerankImageLongestEdge: 1024,
  rerankImageMaxBytes: 512 * 1024,
  rerankBatchSize: 1,
});

export const MEDIA_RETRIEVAL_RUNTIME_LIMITS = Object.freeze({
  minWorkerPollMs: 1000,
  maxWorkerPollMs: 60_000,
});
