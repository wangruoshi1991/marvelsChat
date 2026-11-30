import { randomUUID } from "node:crypto";
import { MEDIA_RETRIEVAL_CONSENT_VERSION, MEDIA_RETRIEVAL_LIMITS } from "./media-retrieval-constants.js";
import { MediaRetrievalRepositoryError } from "./media-retrieval-errors.js";
import { mapSegment } from "./media-retrieval-repository-shared.js";

const MAX_ATTEMPTS = 3;
const LEASE_SECONDS = 15 * 60;
const FAILURE_DELAY_SECONDS = 30;
const MAX_CANDIDATES = 20;
const ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;

const eligibleVideo = `asset.kind = 'video' AND asset.status = 'uploaded' AND asset.deleted_at IS NULL`;
const albumScope = `(?::char(36) IS NULL OR (
  asset.album_id = ? AND EXISTS (
    SELECT 1 FROM station_albums album
    WHERE album.id = asset.album_id AND album.user_id = asset.user_id AND album.deleted_at IS NULL
  )))`;
const eligibleConsent = `profile.index_state = 'enabled' AND profile.consent_version = ?`;
const workerControls = `controls.id = TRUE AND controls.agent_enabled
  AND controls.index_requests_enabled AND controls.provider_calls_enabled
  AND controls.lifecycle IN ('limited_release', 'available')`;
const currentVideo = `video.user_id = asset.user_id AND video.media_asset_id = asset.id
  AND video.model_revision = account.model_revision AND video.index_epoch = profile.index_epoch
  AND video.content_revision_at = asset.content_revision_at`;
const videoFrame = `frame.user_id = video.user_id AND frame.media_asset_id = video.media_asset_id
  AND frame.model_revision = video.model_revision AND frame.index_epoch = video.index_epoch`;
const accountCoverage = `SELECT account.state,
  count(asset.id)::integer AS total,
  count(video.media_asset_id) FILTER (WHERE video.state = 'ready')::integer AS indexed,
  count(video.media_asset_id) FILTER (WHERE video.state = 'failed'
    OR (video.state = 'processing' AND video.attempts >= ${MAX_ATTEMPTS}
      AND video.lease_until <= clock_timestamp()))::integer AS failed
FROM media_retrieval_clip_accounts account
JOIN media_retrieval_profiles profile ON profile.user_id = account.user_id AND ${eligibleConsent}
LEFT JOIN station_media_assets asset ON asset.user_id = account.user_id AND ${eligibleVideo}
LEFT JOIN media_retrieval_clip_video_assets video ON ${currentVideo}
WHERE account.user_id = ? AND account.model_revision = ?
GROUP BY account.state`;

const projectCoverage = row => ({
  state: row?.state ?? "unenrolled",
  indexedAssets: row?.indexed ?? 0,
  totalAssets: row?.total ?? 0,
  failedAssets: row?.failed ?? 0,
  complete: Boolean(row) && row.indexed === row.total,
});

const isFrameTimestamp = value => Number.isSafeInteger(value) && value >= 0
  && value < MEDIA_RETRIEVAL_LIMITS.videoMaxDurationSeconds * 1000;

function vectorLiteral(vector) {
  if (!Array.isArray(vector) || vector.length !== 512 || !vector.every(Number.isFinite)
      || !(Math.abs(Math.hypot(...vector) - 1) <= 0.001)) {
    throw new TypeError("Chinese-CLIP requires a 512-dimensional unit vector.");
  }
  return JSON.stringify(vector);
}

function encodeFrames(frames) {
  if (!Array.isArray(frames) || !frames.length || frames.length > MEDIA_RETRIEVAL_LIMITS.maxVideoFrames) {
    throw new TypeError("Chinese-CLIP video indexing requires a bounded list of distinct frame timestamps.");
  }
  const timestamps = new Set();
  return Array.from(frames, frame => {
    if (!isFrameTimestamp(frame?.timestampMs) || timestamps.has(frame.timestampMs)) {
      throw new TypeError("Chinese-CLIP video indexing requires a bounded list of distinct frame timestamps.");
    }
    timestamps.add(frame.timestampMs);
    return { timestampMs: frame.timestampMs, embedding: vectorLiteral(frame.vector) };
  });
}

const failure = code => { throw new MediaRetrievalRepositoryError(code); };

export function createMediaRetrievalClipVideoRepository({ query, withTransaction, modelRevision } = {}) {
  if (typeof query !== "function" || typeof withTransaction !== "function"
      || typeof modelRevision !== "string" || !/^[a-z0-9._:@-]{1,160}$/iu.test(modelRevision)) {
    throw new TypeError("Chinese-CLIP video persistence requires database access and a fixed model revision.");
  }

  async function getVideoAccountState({ userId }, db = { query }) {
    const [row] = await db.query(accountCoverage, [MEDIA_RETRIEVAL_CONSENT_VERSION, userId, modelRevision]);
    if (row) return projectCoverage(row);
    const [pending] = await db.query(`SELECT count(asset.id)::int AS total FROM media_retrieval_profiles profile
      LEFT JOIN station_media_assets asset ON asset.user_id = profile.user_id AND ${eligibleVideo}
      WHERE profile.user_id = ? AND ${eligibleConsent} GROUP BY profile.user_id`,
    [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    return { ...projectCoverage(), totalAssets: pending?.total ?? 0 };
  }

  async function lockAccount(connection, userId, { controls = true } = {}) {
    // Source operations take asset locks first. Within account state, keep
    // the same controls, profile, cohort order as the image repository.
    if (controls && !(await connection.query(`SELECT 1 FROM media_retrieval_operator_controls controls
      WHERE ${workerControls} FOR SHARE`)).length) return null;
    const [profile] = await connection.query(`SELECT index_epoch FROM media_retrieval_profiles profile
      WHERE profile.user_id = ? AND ${eligibleConsent} FOR SHARE`, [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    if (!profile) return null;
    const [account] = await connection.query(`SELECT state FROM media_retrieval_clip_accounts
      WHERE user_id = ? AND model_revision = ? FOR SHARE`, [userId, modelRevision]);
    return account && { state: account.state, indexEpoch: profile.index_epoch };
  }

  const resetVideoBackfill = async ({ userId }) => withTransaction(async connection => {
    const account = await lockAccount(connection, userId, { controls: false });
    if (account && account.state !== "rolled-back") {
      await connection.query(`UPDATE media_retrieval_clip_video_assets SET
        state = 'pending', attempts = 0, available_at = clock_timestamp(),
        claim_token = NULL, claimed_by = NULL, lease_until = NULL
        WHERE user_id = ? AND model_revision = ? AND index_epoch = ?
          AND (state = 'failed' OR (state = 'processing' AND attempts >= ? AND lease_until <= clock_timestamp()))`,
      [userId, modelRevision, account.indexEpoch, MAX_ATTEMPTS]);
    }
    return getVideoAccountState({ userId }, connection);
  });

  const claimNextVideo = async ({ workerId, userIds, allConsented = false } = {}) => {
    if (typeof workerId !== "string" || !workerId.length || workerId.length > 120
      || !Array.isArray(userIds) || userIds.length > 100 || userIds.some(id => !ID_PATTERN.test(id))
      || typeof allConsented !== "boolean" || (allConsented && userIds.length)) {
      throw new TypeError("Chinese-CLIP video workers require an explicit bounded account cohort and worker ID.");
    }
    if (!userIds.length && !allConsented) return null;
    return withTransaction(async connection => {
      const [target] = await connection.query(`SELECT asset.id, asset.user_id, asset.storage_key, asset.mime_type,
          asset.byte_size, asset.width, asset.height, asset.content_revision_at::text, profile.index_epoch
        FROM station_media_assets asset
        JOIN media_retrieval_profiles profile ON profile.user_id = asset.user_id AND ${eligibleConsent}
        JOIN media_retrieval_clip_accounts account ON account.user_id = asset.user_id
          AND account.model_revision = ? AND account.state IN ('building', 'active')
        JOIN media_retrieval_operator_controls controls ON ${workerControls}
        LEFT JOIN media_retrieval_clip_video_assets video ON ${currentVideo}
        WHERE (?::boolean OR asset.user_id = ANY(?::char(36)[])) AND ${eligibleVideo}
          AND (video.media_asset_id IS NULL OR (video.attempts < ? AND (
            (video.state = 'pending' AND video.available_at <= clock_timestamp()) OR
            (video.state = 'processing' AND video.lease_until <= clock_timestamp()))))
        ORDER BY asset.created_at, asset.id LIMIT 1
        FOR NO KEY UPDATE OF asset SKIP LOCKED`,
      [MEDIA_RETRIEVAL_CONSENT_VERSION, modelRevision, allConsented, userIds, MAX_ATTEMPTS]);
      if (!target) return null;
      const account = await lockAccount(connection, target.user_id);
      if (!account || account.state === "rolled-back" || account.indexEpoch !== target.index_epoch) return null;
      const claimToken = randomUUID();
      const rows = await connection.query(`INSERT INTO media_retrieval_clip_video_assets AS video
          (user_id, media_asset_id, model_revision, index_epoch, content_revision_at,
           state, attempts, claim_token, claimed_by, lease_until)
        VALUES (?, ?, ?, ?, ?, 'processing', 1, ?, ?, clock_timestamp() + make_interval(secs => ?))
        ON CONFLICT (user_id, media_asset_id, model_revision, index_epoch) DO UPDATE SET
          state = 'processing', attempts = video.attempts + 1, claim_token = EXCLUDED.claim_token,
          claimed_by = EXCLUDED.claimed_by, lease_until = EXCLUDED.lease_until
        WHERE video.attempts < ? AND video.content_revision_at = EXCLUDED.content_revision_at
          AND ((video.state = 'pending' AND video.available_at <= clock_timestamp())
            OR (video.state = 'processing' AND video.lease_until <= clock_timestamp()))
        RETURNING 1`, [target.user_id, target.id, modelRevision, target.index_epoch,
        target.content_revision_at, claimToken, workerId, LEASE_SECONDS, MAX_ATTEMPTS]);
      if (!rows.length) return null;
      return {
        id: target.id, mediaAssetId: target.id, userId: target.user_id,
        kind: "video", status: "uploaded", storageKey: target.storage_key, mimeType: target.mime_type,
        byteSize: target.byte_size ?? 0, width: target.width, height: target.height,
        contentRevisionAt: target.content_revision_at, indexEpoch: target.index_epoch, modelRevision, claimToken,
      };
    });
  };

  async function lockClaim(connection, job) {
    if (job?.kind !== "video" || job.modelRevision !== modelRevision || !ID_PATTERN.test(job.claimToken)) return false;
    const [source] = await connection.query(`SELECT 1 FROM station_media_assets asset
      WHERE asset.id = ? AND asset.user_id = ? AND ${eligibleVideo}
        AND asset.content_revision_at = ?::timestamptz FOR SHARE`,
    [job.mediaAssetId, job.userId, job.contentRevisionAt]);
    const account = source && await lockAccount(connection, job.userId);
    return Boolean(account && account.state !== "rolled-back" && account.indexEpoch === job.indexEpoch);
  }

  const currentClaim = `user_id = ? AND media_asset_id = ? AND model_revision = ?
    AND index_epoch = ? AND content_revision_at = ?::timestamptz
    AND state = 'processing' AND claim_token = ? AND lease_until > clock_timestamp()`;
  const claimParams = job => [job.userId, job.mediaAssetId, modelRevision, job.indexEpoch,
    job.contentRevisionAt, job.claimToken];

  const assertCurrentVideoClaim = async ({ job }) => withTransaction(async connection => {
    if (!await lockClaim(connection, job)) return false;
    const rows = await connection.query(`SELECT 1 FROM media_retrieval_clip_video_assets
      WHERE ${currentClaim} FOR SHARE`, claimParams(job));
    return rows.length > 0;
  });

  const completeVideo = async ({ job, frames }) => {
    const encoded = encodeFrames(frames);
    return withTransaction(async connection => {
      if (!await lockClaim(connection, job)) return false;
      const rows = await connection.query(`WITH completed AS (
          UPDATE media_retrieval_clip_video_assets SET
            state = 'ready', claim_token = NULL, claimed_by = NULL, lease_until = NULL
          WHERE ${currentClaim} RETURNING user_id, media_asset_id, model_revision, index_epoch
        )
        INSERT INTO media_retrieval_clip_video_frames
          (user_id, media_asset_id, model_revision, index_epoch, timestamp_ms, embedding)
        SELECT completed.user_id, completed.media_asset_id, completed.model_revision, completed.index_epoch,
          frame.timestamp_ms, frame.embedding::vector
        FROM completed CROSS JOIN unnest(?::integer[], ?::text[]) AS frame(timestamp_ms, embedding)
        RETURNING timestamp_ms`, [...claimParams(job), encoded.map(frame => frame.timestampMs),
        encoded.map(frame => frame.embedding)]);
      return rows.length > 0;
    });
  };

  const failVideo = async ({ job, retryable = true }) => withTransaction(async connection => {
    if (!await lockClaim(connection, job)) return false;
    const rows = await connection.query(`UPDATE media_retrieval_clip_video_assets SET
      state = CASE WHEN attempts >= ? OR NOT ?::boolean THEN 'failed' ELSE 'pending' END,
      available_at = clock_timestamp() + make_interval(secs => ?),
      claim_token = NULL, claimed_by = NULL, lease_until = NULL
      WHERE ${currentClaim} RETURNING 1`, [MAX_ATTEMPTS, retryable, FAILURE_DELAY_SECONDS, ...claimParams(job)]);
    return rows.length > 0;
  });

  const searchVideoSegments = async ({ userId, albumId = null, vector, limit = 10 }) => {
    const embedding = vectorLiteral(vector);
    const boundedLimit = Math.max(1, Math.min(MAX_CANDIDATES, Number.isInteger(limit) ? limit : 10));
    const rows = await query(`WITH coverage AS (${accountCoverage})
      SELECT coverage.state, coverage.total, coverage.indexed, coverage.failed, result.*
      FROM coverage LEFT JOIN LATERAL (
        SELECT asset.id AS media_asset_id, asset.kind, asset.content_revision_at,
          asset.content_revision_at::text AS content_revision, best.frame_timestamp_ms, best.score
        FROM media_retrieval_clip_accounts account
        JOIN media_retrieval_profiles profile ON profile.user_id = account.user_id
        JOIN station_media_assets asset ON asset.user_id = account.user_id AND ${eligibleVideo}
        JOIN media_retrieval_clip_video_assets video ON ${currentVideo} AND video.state = 'ready'
        CROSS JOIN LATERAL (
          SELECT frame.timestamp_ms AS frame_timestamp_ms, 1 - (frame.embedding <=> ?::vector) AS score
          FROM media_retrieval_clip_video_frames frame WHERE ${videoFrame}
          ORDER BY score DESC, frame.timestamp_ms LIMIT 2
        ) best
        WHERE account.user_id = ? AND account.model_revision = ? AND ${albumScope}
        ORDER BY best.score DESC, asset.id, best.frame_timestamp_ms LIMIT ?
      ) result ON coverage.state = 'active' AND coverage.total = coverage.indexed
      ORDER BY result.score DESC, result.media_asset_id, result.frame_timestamp_ms`,
    [MEDIA_RETRIEVAL_CONSENT_VERSION, userId, modelRevision, embedding, userId, modelRevision,
      albumId, albumId, boundedLimit]);
    const coverage = projectCoverage(rows[0]);
    if (coverage.state !== "active") return { state: "inactive", candidates: [], coverage };
    if (!coverage.complete) return { state: "incomplete", candidates: [], coverage };
    return { state: "ready", coverage, candidates: rows.filter(row => row.media_asset_id)
      .map(row => ({ ...mapSegment(row), contentRevision: row.content_revision })) };
  };

  const assertCurrentVideoSearch = async ({ userId, albumId = null, candidates = [], connection }) => {
    if (!Array.isArray(candidates) || candidates.length > MAX_CANDIDATES
        || candidates.some(candidate => candidate?.kind !== "video" || !ID_PATTERN.test(candidate.mediaAssetId)
          || typeof candidate.contentRevision !== "string" || !isFrameTimestamp(candidate.matchedFrameTimestampMs))) {
      failure("retrieval_policy_unverifiable");
    }
    const frameKeys = candidates.map(candidate => `${candidate.mediaAssetId}:${candidate.matchedFrameTimestampMs}`);
    if (new Set(frameKeys).size !== frameKeys.length) failure("retrieval_policy_unverifiable");
    const assetIds = [...new Set(candidates.map(candidate => candidate.mediaAssetId))];
    const check = async db => {
      if (albumId !== null && !(await db.query(`SELECT 1 FROM station_albums
        WHERE id = ? AND user_id = ? AND deleted_at IS NULL FOR SHARE`, [albumId, userId])).length) {
        failure("retrieval_policy_unverifiable");
      }
      const current = assetIds.length ? await db.query(`SELECT asset.id, asset.content_revision_at::text AS revision
        FROM station_media_assets asset WHERE asset.user_id = ? AND asset.id = ANY(?::char(36)[])
          AND ${eligibleVideo} AND ${albumScope}
        ORDER BY asset.id FOR SHARE`, [userId, assetIds, albumId, albumId]) : [];
      const revisions = new Map(current.map(row => [row.id, row.revision]));
      if (candidates.some(candidate => revisions.get(candidate.mediaAssetId) !== candidate.contentRevision)) {
        failure("retrieval_policy_unverifiable");
      }
      const account = await lockAccount(db, userId);
      if (account?.state !== "active" || !(await getVideoAccountState({ userId }, db)).complete) {
        failure("retrieval_service_unavailable");
      }
      if (!candidates.length) return true;
      const frames = await db.query(`SELECT frame.timestamp_ms FROM media_retrieval_clip_video_assets video
        JOIN media_retrieval_clip_video_frames frame ON ${videoFrame}
        JOIN unnest(?::char(36)[], ?::integer[]) AS candidate(media_asset_id, timestamp_ms)
          ON candidate.media_asset_id = frame.media_asset_id AND candidate.timestamp_ms = frame.timestamp_ms
        WHERE video.user_id = ? AND video.model_revision = ? AND video.index_epoch = ? AND video.state = 'ready'
        ORDER BY video.media_asset_id, frame.timestamp_ms FOR SHARE OF video, frame`,
      [candidates.map(candidate => candidate.mediaAssetId), candidates.map(candidate => candidate.matchedFrameTimestampMs),
        userId, modelRevision, account.indexEpoch]);
      if (frames.length !== candidates.length) failure("retrieval_policy_unverifiable");
      return true;
    };
    return connection ? check(connection) : withTransaction(check);
  };

  return { getVideoAccountState, resetVideoBackfill, claimNextVideo, assertCurrentVideoClaim,
    completeVideo, failVideo, searchVideoSegments, assertCurrentVideoSearch };
}
