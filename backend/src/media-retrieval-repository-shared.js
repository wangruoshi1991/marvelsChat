import { OWNED_MEDIA_METADATA_METHOD } from "./media-retrieval-constants.js";
import crypto from "crypto";
import { assertMediaRetrievalSearchResponse } from "../../shared/media-retrieval-public-contract.js";
import { MEDIA_RETRIEVAL_LIFECYCLE_STATUSES } from "./media-retrieval-constants.js";
import { parseJson, toIso } from "./repository-mappers.js";

export const TERMINAL_LIFECYCLE_STATUSES = new Set(["succeeded", "failed", "cancelled", "blocked"]);
export const CLIENT_EVENT_VISIBILITY = "client";

export const defaultIdFactory = () => crypto.randomUUID();
export const defaultTraceIdFactory = () => crypto.randomBytes(16).toString("hex");

export const toInteger = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
};

export const toNonNegativeInteger = (value, fallback = 0) => Math.max(0, toInteger(value, fallback));

export const mapRun = (row = {}) => ({
  id: row.id,
  agentId: row.agent_id,
  runType: row.run_type || "chat",
  status: row.status,
  lifecycleStatus: row.lifecycle_status || (row.status === "error" ? "failed" : "succeeded"),
  traceId: row.trace_id || null,
  attempt: toInteger(row.attempt, 1),
  failureCode: row.failure_code || null,
  createdAt: toIso(row.created_at),
  finishedAt: toIso(row.finished_at),
});

const publicEventPayload = value => {
  const payload = { ...parseJson(value, {}) };
  if (payload.searchResponse?.method === OWNED_MEDIA_METADATA_METHOD || payload.matchedMediaVersions) {
    delete payload.searchResponse;
    delete payload.matchedMediaVersions;
    delete payload.matchedAlbumId;
  }
  return payload;
};

export const mapEvent = (row = {}) => ({
  id: row.id,
  sequence: toInteger(row.sequence),
  lifecycleStatus: row.lifecycle_status,
  eventType: row.event_type,
  visibility: row.visibility,
  payload: publicEventPayload(row.payload),
  createdAt: toIso(row.created_at),
});

export const mapProfile = (row = {}) => ({
  userId: row.user_id,
  consentVersion: row.consent_version || null,
  consentGrantedAt: toIso(row.consent_granted_at),
  indexState: row.index_state || "disabled",
  indexEpoch: toNonNegativeInteger(row.index_epoch, 1),
  indexedAt: toIso(row.indexed_at),
  disabledAt: toIso(row.disabled_at),
  purgeRequestedAt: toIso(row.purge_requested_at),
  updatedAt: toIso(row.updated_at),
});

export const mapJob = (row = {}) => ({
  id: row.id,
  userId: row.user_id,
  agentRunId: row.agent_run_id || null,
  mediaAssetId: row.media_asset_id || null,
  jobType: row.job_type,
  status: row.status,
  source: row.source,
  contentFingerprint: row.content_fingerprint || null,
  processingVersion: row.processing_version,
  profileEpoch: toNonNegativeInteger(row.profile_epoch, 1),
  attempt: toInteger(row.attempt, 1),
  progress: toNonNegativeInteger(row.progress),
  checkpoint: parseJson(row.checkpoint, {}),
  availableAt: toIso(row.available_at),
  claimedAt: toIso(row.claimed_at),
  claimedBy: row.claimed_by || null,
  leaseExpiresAt: toIso(row.lease_expires_at),
  heartbeatAt: toIso(row.heartbeat_at),
  finishedAt: toIso(row.finished_at),
  failureCode: row.failure_code || null,
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
});

export const mapSegment = (row = {}) => {
  const descriptor = parseJson(row.descriptor, {});
  const tags = parseJson(row.tags, []);
  const metadata = parseJson(row.metadata, {});
  const matchReasons = parseJson(row.match_reasons, []);
  return {
    mediaAssetId: row.media_asset_id,
    contentRevisionAt: toIso(row.content_revision_at),
    kind: row.kind,
    matchedFrameTimestampMs:
      row.frame_timestamp_ms === null || row.frame_timestamp_ms === undefined
        ? null
        : toNonNegativeInteger(row.frame_timestamp_ms),
    summary: String(descriptor.summary || "").slice(0, 160),
    matchReasons: Array.isArray(matchReasons)
      ? matchReasons.slice(0, 4).map((value) => String(value).slice(0, 64))
      : [],
    score: row.score !== null && row.score !== undefined && Number.isFinite(Number(row.score)) ? Number(row.score) : null,
    // Internal-only B7 fields. The user service projects a safe public shape.
    caption: String(row.caption || "").slice(0, 240),
    tags: Array.isArray(tags) ? tags.slice(0, 24).map((value) => String(value).slice(0, 80)) : [],
    descriptor: descriptor && typeof descriptor === "object" ? descriptor : {},
    metadata: metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {},
  };
};

export const isSafeLifecycleStatus = (value) => MEDIA_RETRIEVAL_LIFECYCLE_STATUSES.includes(value);

export const fingerprintAsset = (asset) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        id: asset.id,
        storageKey: asset.storage_key || "",
        byteSize: toNonNegativeInteger(asset.byte_size),
        updatedAt: toIso(asset.content_revision_at),
      }),
    )
    .digest("hex");

// SQL counterpart for persisted station_media_assets rows (aliased as asset).
// Keep JSON key order, escaping and Date's UTC millisecond precision identical
// to fingerprintAsset above. PostgreSQL byte_size is a nonnegative INTEGER.
export const ASSET_CONTENT_FINGERPRINT_SQL = `encode(sha256(convert_to(
  '{"id":' || to_json(asset.id::text)::text ||
  ',"storageKey":' || to_json(COALESCE(asset.storage_key, ''))::text ||
  ',"byteSize":' || COALESCE(asset.byte_size, 0)::text ||
  ',"updatedAt":' || to_json(to_char(asset.content_revision_at AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))::text || '}',
  'UTF8'
)), 'hex')`;

export const redactInputSummary = (input = {}) => {
  const summary = {};
  for (const key of ["assetCount", "requestedAssetCount", "scope", "kind", "source", "operation"]) {
    const value = input[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      summary[key] = Math.max(0, Math.trunc(value));
    } else if (typeof value === "string" && /^[a-z0-9._-]{1,40}$/i.test(value)) {
      summary[key] = value;
    }
  }
  if (["chinese-clip-image-v1", "chinese-clip-mixed-v1", "chinese-clip-video-v1", OWNED_MEDIA_METADATA_METHOD].includes(input.method)) {
    summary.method = input.method;
  }
  if (typeof input.requestHash === "string" && /^[a-f0-9]{64}$/.test(input.requestHash)) {
    summary.requestHash = input.requestHash;
  }
  return summary;
};

export const safeEventPayload = (payload = {}) => {
  const safe = {};
  for (const key of [
    "indexedAssets",
    "skippedAssets",
    "totalAssets",
    "progress",
    "succeededCount",
    "failedCount",
    "blockedCount",
    "cancelledCount",
    "totalJobs",
    "estimatedFen",
    "unknownFen",
    "reasonCode",
    "jobType",
    "enqueued",
    "reused",
    "indexEpoch",
  ]) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = Math.max(0, Math.trunc(value));
    } else if (typeof value === "string" && /^[a-z0-9._-]{1,100}$/i.test(value)) {
      safe[key] = value;
    }
  }
  if (Object.hasOwn(payload, "searchResponse")) {
    safe.searchResponse = assertMediaRetrievalSearchResponse(payload.searchResponse);
    if (safe.searchResponse.method === OWNED_MEDIA_METADATA_METHOD) {
      if (typeof payload.matchedAlbumId === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(payload.matchedAlbumId)) {
        safe.matchedAlbumId = payload.matchedAlbumId;
      }
      safe.matchedMediaVersions = Object.fromEntries(safe.searchResponse.results.map(({ mediaAssetId }) => {
        const version = payload.matchedMediaVersions?.[mediaAssetId];
        if (typeof version !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(version)) {
          throw new TypeError("Metadata search results require exact source versions.");
        }
        return [mediaAssetId, version];
      }));
    }
  }
  return safe;
};

export const vectorLiteral = (vector) => {
  if (!Array.isArray(vector) || vector.length !== 1024 || vector.some((value) => !Number.isFinite(value))) {
    return null;
  }
  return `[${vector.join(",")}]`;
};

export const statusForLifecycle = (lifecycleStatus) => {
  if (lifecycleStatus === "succeeded") return "success";
  if (TERMINAL_LIFECYCLE_STATUSES.has(lifecycleStatus)) return "error";
  return "pending";
};
