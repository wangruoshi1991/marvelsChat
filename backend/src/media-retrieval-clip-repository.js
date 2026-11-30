import { randomUUID } from "node:crypto";
import { MEDIA_RETRIEVAL_CONSENT_VERSION } from "./media-retrieval-constants.js";
import { MediaRetrievalRepositoryError } from "./media-retrieval-errors.js";
import { mapSegment } from "./media-retrieval-repository-shared.js";

const MAX_ATTEMPTS = 3;
const LEASE_SECONDS = 180;
const FAILURE_DELAY_SECONDS = 30;
const ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;

const pictureEligibility = `asset.kind = 'image' AND asset.status = 'uploaded'
  AND asset.deleted_at IS NULL`;
const albumScope = `(?::char(36) IS NULL OR (
  asset.album_id = ? AND EXISTS (
    SELECT 1 FROM station_albums album
    WHERE album.id = asset.album_id AND album.user_id = asset.user_id AND album.deleted_at IS NULL
  )))`;
const consentEligibility = `profile.index_state = 'enabled'
  AND profile.consent_version = ?`;
const workerControls = `controls.id = TRUE AND controls.agent_enabled
  AND controls.index_requests_enabled AND controls.provider_calls_enabled
  AND controls.lifecycle IN ('limited_release', 'available')`;
const currentImage = `image.media_asset_id = asset.id AND image.user_id = asset.user_id
  AND image.model_revision = account.model_revision AND image.index_epoch = profile.index_epoch
  AND image.content_revision_at = asset.content_revision_at`;
const missingImage = `EXISTS (SELECT 1 FROM station_media_assets asset
  WHERE asset.user_id = account.user_id AND ${pictureEligibility}
    AND NOT EXISTS (SELECT 1 FROM media_retrieval_clip_images image
      WHERE ${currentImage} AND image.state = 'ready'))`;
const missingVideo = `EXISTS (SELECT 1 FROM station_media_assets asset
  WHERE asset.user_id = account.user_id AND asset.kind = 'video'
    AND asset.status = 'uploaded' AND asset.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM media_retrieval_clip_video_assets video
      WHERE video.media_asset_id = asset.id AND video.user_id = asset.user_id
        AND video.model_revision = account.model_revision AND video.index_epoch = profile.index_epoch
        AND video.content_revision_at = asset.content_revision_at AND video.state = 'ready'))`;
const CONSENTED_BATCH_SIZE = 20;

const accountCoverage = `SELECT account.state,
  count(asset.id)::integer AS total,
  count(image.media_asset_id) FILTER (WHERE image.state = 'ready')::integer AS indexed,
  count(image.media_asset_id) FILTER (WHERE image.state = 'failed'
    OR (image.state = 'processing' AND image.attempts >= ${MAX_ATTEMPTS}
      AND image.lease_until <= clock_timestamp()))::integer AS failed
FROM media_retrieval_clip_accounts account
JOIN media_retrieval_profiles profile ON profile.user_id = account.user_id
  AND ${consentEligibility}
LEFT JOIN station_media_assets asset ON asset.user_id = account.user_id AND ${pictureEligibility}
LEFT JOIN media_retrieval_clip_images image ON ${currentImage}
WHERE account.user_id = ? AND account.model_revision = ?
GROUP BY account.state`;

const projectState = row => {
  const totalAssets = row?.total ?? 0;
  const indexedAssets = row?.indexed ?? 0;
  return { state: row?.state ?? "unenrolled", indexedAssets, totalAssets, failedAssets: row?.failed ?? 0,
    complete: Boolean(row) && indexedAssets === totalAssets };
};

function vectorLiteral(vector) {
  if (!Array.isArray(vector) || vector.length !== 512 || !vector.every(Number.isFinite)
      || Math.abs(Math.hypot(...vector) - 1) > 0.001) {
    throw new TypeError("Chinese-CLIP requires a 512-dimensional unit vector.");
  }
  return JSON.stringify(vector);
}

const failure = code => { throw new MediaRetrievalRepositoryError(code); };

const getRetirementState = async (connection, userId) => {
  const [row] = await connection.query(`SELECT state FROM media_retrieval_legacy_image_retirements
    WHERE user_id = ?`, [userId]);
  return row?.state ?? "serving";
};

export function createMediaRetrievalClipRepository({ query, withTransaction, modelRevision, legacyRepository } = {}) {
  if (typeof query !== "function" || typeof withTransaction !== "function"
      || typeof modelRevision !== "string" || !/^[a-z0-9._:@-]{1,160}$/iu.test(modelRevision)) {
    throw new TypeError("Chinese-CLIP persistence requires database access and a fixed model revision.");
  }

  const getAccountState = async ({ userId }, db = { query }) => {
    const [row] = await db.query(accountCoverage, [MEDIA_RETRIEVAL_CONSENT_VERSION, userId, modelRevision]);
    if (row) return projectState(row);
    const [pending] = await db.query(`SELECT count(asset.id)::int AS total,
        NOT EXISTS (SELECT 1 FROM media_retrieval_clip_accounts account WHERE account.user_id = profile.user_id) AS awaiting_enrollment
      FROM media_retrieval_profiles profile
      LEFT JOIN station_media_assets asset ON asset.user_id = profile.user_id AND ${pictureEligibility}
      WHERE profile.user_id = ? AND ${consentEligibility} GROUP BY profile.user_id`,
    [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    return { ...projectState(), totalAssets: pending?.total ?? 0,
      ...(pending?.awaiting_enrollment ? { awaitingEnrollment: true } : {}) };
  };

  async function lockAccount(connection, userId, { controls = false, exclusive = false } = {}) {
    // Budget reservation also locks controls before the profile.
    if (controls && !(await connection.query(`SELECT 1 FROM media_retrieval_operator_controls controls
      WHERE ${workerControls} FOR SHARE`)).length) return null;
    // Consent changes lock profiles before their trigger clears account state.
    const [profile] = await connection.query(`SELECT profile.index_epoch
      FROM media_retrieval_profiles profile WHERE profile.user_id = ? AND ${consentEligibility}
      FOR SHARE`, [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    if (!profile) return null;
    const [account] = await connection.query(`SELECT state FROM media_retrieval_clip_accounts
      WHERE user_id = ? AND model_revision = ? FOR ${exclusive ? "UPDATE" : "SHARE"}`, [userId, modelRevision]);
    return account ?? null;
  }

  const startBackfill = async ({ userId, allowRestart = true }) => withTransaction(async connection => {
    const [profile] = await connection.query(`SELECT profile.index_epoch
      FROM media_retrieval_profiles profile WHERE profile.user_id = ? AND ${consentEligibility}
      FOR SHARE`, [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    if (!profile) failure("retrieval_consent_required");
    const [account] = await connection.query(`INSERT INTO media_retrieval_clip_accounts
      (user_id, model_revision, state) VALUES (?, ?, 'building')
      ON CONFLICT (user_id) DO UPDATE SET
        state = CASE WHEN media_retrieval_clip_accounts.model_revision = EXCLUDED.model_revision
          AND media_retrieval_clip_accounts.state = 'active' THEN 'active' ELSE 'building' END,
        model_revision = EXCLUDED.model_revision,
        updated_at = clock_timestamp()
      WHERE ?::boolean OR media_retrieval_clip_accounts.state <> 'rolled-back'
      RETURNING state`, [userId, modelRevision, allowRestart]);
    if (!account) return getAccountState({ userId }, connection);
    await connection.query(`DELETE FROM media_retrieval_clip_images
      WHERE user_id = ? AND model_revision <> ?`, [userId, modelRevision]);
    // Preserve ready rows and in-flight leases. An explicit restart makes
    // exhausted, abandoned work for this model available again.
    await connection.query(`UPDATE media_retrieval_clip_images
      SET state = 'pending', attempts = 0, available_at = clock_timestamp(),
        claim_token = NULL, claimed_by = NULL, lease_until = NULL
      WHERE user_id = ? AND model_revision = ?
        AND (state = 'failed' OR (state = 'processing' AND attempts >= ? AND lease_until <= clock_timestamp()))`,
    [userId, modelRevision, MAX_ATTEMPTS]);
    return { ...await getAccountState({ userId }, connection), state: account.state };
  });

  const activateAccount = async ({ userId, requireVideos = false }) => withTransaction(async connection => {
    const account = await lockAccount(connection, userId, { controls: true, exclusive: true });
    if (!account || account.state === "rolled-back") return getAccountState({ userId }, connection);
    const [current] = await connection.query(`WITH coverage AS (${accountCoverage}),
      activation AS (
        UPDATE media_retrieval_clip_accounts account SET state = 'active', updated_at = clock_timestamp()
        FROM coverage, media_retrieval_profiles profile
        WHERE account.user_id = ? AND account.model_revision = ? AND profile.user_id = account.user_id
          AND coverage.total = coverage.indexed AND (NOT ?::boolean OR NOT (${missingVideo}))
        RETURNING account.state
      )
      SELECT COALESCE(activation.state, coverage.state) AS state, coverage.total, coverage.indexed, coverage.failed
      FROM coverage LEFT JOIN activation ON TRUE`,
    [MEDIA_RETRIEVAL_CONSENT_VERSION, userId, modelRevision, userId, modelRevision, requireVideos]);
    return projectState(current);
  });

  // The unified backend enrolls only profiles that already have current consent.
  // Explicit rollbacks and different model revisions remain operator decisions.
  const enrollConsentedAccounts = async () => withTransaction(async connection => {
    if (!(await connection.query(`SELECT 1 FROM media_retrieval_operator_controls controls
      WHERE ${workerControls} FOR SHARE`)).length) return 0;
    const rows = await connection.query(`WITH eligible AS (
      SELECT profile.user_id FROM media_retrieval_profiles profile WHERE ${consentEligibility}
        AND NOT EXISTS (SELECT 1 FROM media_retrieval_clip_accounts account WHERE account.user_id = profile.user_id)
      ORDER BY profile.user_id LIMIT ? FOR SHARE OF profile SKIP LOCKED
    ) INSERT INTO media_retrieval_clip_accounts (user_id, model_revision, state)
      SELECT eligible.user_id, ?, 'building' FROM eligible
      ON CONFLICT (user_id) DO NOTHING RETURNING user_id`,
    [MEDIA_RETRIEVAL_CONSENT_VERSION, CONSENTED_BATCH_SIZE, modelRevision]);
    return rows.length;
  });

  const activateCoveredConsentedAccounts = async () => {
    const accounts = await query(`SELECT account.user_id FROM media_retrieval_clip_accounts account
      JOIN media_retrieval_profiles profile ON profile.user_id = account.user_id AND ${consentEligibility}
      WHERE account.model_revision = ? AND account.state = 'building'
        AND NOT (${missingImage}) AND NOT (${missingVideo})
      ORDER BY account.updated_at, account.user_id LIMIT ?`,
    [MEDIA_RETRIEVAL_CONSENT_VERSION, modelRevision, CONSENTED_BATCH_SIZE]);
    let activated = 0;
    for (const account of accounts) {
      const result = await activateAccount({ userId: account.user_id, requireVideos: true });
      if (result.state === 'active') activated += 1;
    }
    return activated;
  };

  const rollbackAccount = async ({ userId, stopClipOnly = false }) => withTransaction(async connection => {
    // Serialize operations even when no marker exists yet.
    const [profile] = await connection.query(`SELECT 1 FROM media_retrieval_profiles profile
      WHERE profile.user_id = ? AND ${consentEligibility} FOR UPDATE`, [userId, MEDIA_RETRIEVAL_CONSENT_VERSION]);
    if (!profile) failure("retrieval_consent_required");
    if (!stopClipOnly && await getRetirementState(connection, userId) !== "serving") {
      failure("retrieval_service_unavailable");
    }
    const [paused] = await connection.query(`INSERT INTO media_retrieval_clip_accounts (user_id, model_revision, state)
      VALUES (?, ?, 'rolled-back') ON CONFLICT (user_id) DO UPDATE SET
        state = 'rolled-back', updated_at = clock_timestamp()
      WHERE media_retrieval_clip_accounts.model_revision = EXCLUDED.model_revision RETURNING user_id`, [userId, modelRevision]);
    if (!paused) failure("retrieval_service_unavailable");
    // Discard outstanding tokens without removing already-complete vectors.
    // Existing 1024-dimensional state never participates in this transaction.
    await connection.query(`DELETE FROM media_retrieval_clip_images
      WHERE user_id = ? AND model_revision = ? AND state <> 'ready'`, [userId, modelRevision]);
    return getAccountState({ userId }, connection);
  });

  const legacyWorkCounts = async (connection, userId) => {
    const [counts] = await connection.query(`WITH image_jobs AS (
        SELECT job.id, job.status FROM media_retrieval_jobs job
        JOIN station_media_assets asset ON asset.id = job.media_asset_id AND asset.user_id = job.user_id
        WHERE job.user_id = ? AND job.job_type = 'index' AND asset.kind = 'image'
      ), old_searches AS (
        SELECT id, lifecycle_status FROM agent_runs WHERE user_id = ? AND agent_id = 'media-retrieval'
          AND run_type = 'media-search' AND COALESCE(input_summary ->> 'operation', 'search') = 'search'
          AND media_retrieval_run_uses_legacy_images(input_summary)
      ), unsettled AS (
        SELECT ledger.disposition, ledger.settled_at, job.status AS job_status,
          run.lifecycle_status
        FROM media_retrieval_cost_ledger ledger
        JOIN agent_runs run ON run.id = ledger.agent_run_id AND run.user_id = ledger.user_id
        LEFT JOIN image_jobs job ON job.id = ledger.job_id
        LEFT JOIN old_searches search ON search.id = ledger.agent_run_id AND ledger.job_id IS NULL
        WHERE ledger.user_id = ? AND ledger.disposition IN ('reserved', 'unknown')
          AND (job.id IS NOT NULL OR search.id IS NOT NULL)
      )
      SELECT
        (SELECT count(*)::int FROM image_jobs WHERE status IN ('running', 'queued')) AS running_jobs,
        (SELECT count(*)::int FROM old_searches
          WHERE lifecycle_status NOT IN ('succeeded', 'failed', 'cancelled', 'blocked')) AS running_searches,
        (SELECT count(*)::int FROM unsettled) AS unsettled_calls,
        (SELECT count(*)::int FROM unsettled WHERE disposition = 'reserved') AS reserved_calls,
        (SELECT count(*)::int FROM unsettled WHERE disposition = 'unknown') AS unknown_calls,
        (SELECT count(*)::int FROM unsettled WHERE disposition = 'unknown'
          AND (settled_at IS NULL
            OR lifecycle_status NOT IN ('succeeded', 'failed', 'cancelled', 'blocked')
            OR job_status NOT IN ('succeeded', 'failed', 'cancelled', 'blocked'))) AS unfinalized_unknown_calls,
        (SELECT count(*)::int FROM media_retrieval_temporary_cleanup_tasks cleanup
          WHERE cleanup.user_id = ? AND cleanup.status IN ('queued', 'claimed')
            AND (cleanup.job_id IS NULL OR EXISTS (SELECT 1 FROM image_jobs WHERE id = cleanup.job_id))
        ) AS pending_cleanup`,
    [userId, userId, userId, userId]);
    return {
      runningJobs: counts.running_jobs, runningSearches: counts.running_searches,
      unsettledCalls: counts.unsettled_calls, reservedCalls: counts.reserved_calls,
      unknownCalls: counts.unknown_calls, unfinalizedUnknownCalls: counts.unfinalized_unknown_calls,
      pendingCleanup: counts.pending_cleanup,
    };
  };

  const getLegacyImageRetirementState = async ({ userId, includeDetails = false, connection = { query } }) => ({
    state: await getRetirementState(connection, userId),
    ...(includeDetails ? await legacyWorkCounts(connection, userId) : {}),
  });

  const lockRetirementOperation = (connection, userId) => connection.query(`SELECT pg_advisory_xact_lock(
    hashtextextended('media-retrieval-legacy-images:' || ?::text, 0))`, [userId]);

  async function withRetirementLock(connection, userId) {
    await lockRetirementOperation(connection, userId);
    // Use the same lock as legacy enqueue, verification, and cost reservation.
    await connection.query("SELECT 1 FROM media_retrieval_profiles WHERE user_id = ? FOR UPDATE", [userId]);
    return getRetirementState(connection, userId);
  }

  async function requireRetirementCoverage(connection, userId) {
    const current = await getAccountState({ userId }, connection);
    if (current.state !== "active" || !current.complete) failure("retrieval_service_unavailable");
  }

  const quiesceLegacyImages = async ({ userId }) => {
    if (typeof legacyRepository?.cancelQuiescedLegacyImageJobs !== "function") {
      throw new TypeError("Legacy image retirement requires the legacy job repository.");
    }
    const state = await withTransaction(async connection => {
      const prior = await withRetirementLock(connection, userId);
      if (prior !== "serving") return prior;
      await requireRetirementCoverage(connection, userId);
      await connection.query(`INSERT INTO media_retrieval_legacy_image_retirements
        (user_id, state) VALUES (?, 'quiescing')`, [userId]);
      return "quiescing";
    });
    // The profile fence commits before taking locks on jobs: a legacy
    // worker may already hold a job lock while acquiring its profile lock.
    const cancelledJobs = state === "quiescing"
      ? await withTransaction(async connection => {
        await lockRetirementOperation(connection, userId);
        return await getRetirementState(connection, userId) === "quiescing"
          ? legacyRepository.cancelQuiescedLegacyImageJobs(connection, { userId }) : 0;
      })
      : 0;
    return { state: await getRetirementState({ query }, userId), cancelledJobs, ...await legacyWorkCounts({ query }, userId) };
  };

  const resumeLegacyImages = async ({ userId }) => withTransaction(async connection => {
    const state = await withRetirementLock(connection, userId);
    if (state === "purged") failure("retrieval_service_unavailable");
    await connection.query(`DELETE FROM media_retrieval_legacy_image_retirements
      WHERE user_id = ? AND state = 'quiescing'`, [userId]);
    return { state: "serving" };
  });

  const purgeLegacyImages = async ({ userId }) => withTransaction(async connection => {
    const state = await withRetirementLock(connection, userId);
    if (state === "serving") failure("retrieval_service_unavailable");
    const counts = await legacyWorkCounts(connection, userId);
    const noDeletion = { state, purgedReady: 0, purgedStaging: 0, ...counts };
    const { runningJobs, runningSearches, reservedCalls, unfinalizedUnknownCalls, pendingCleanup } = counts;
    // Terminal unknown charges stay in the ledger with their original audit
    // context. Only unfinished work requires the old derived rows.
    if (state === "purged" || runningJobs || runningSearches || reservedCalls
      || unfinalizedUnknownCalls || pendingCleanup) return noDeletion;
    await requireRetirementCoverage(connection, userId);
    const [purged] = await connection.query(`WITH ready AS (
        DELETE FROM media_retrieval_segments WHERE user_id = ? AND source_kind = 'image' RETURNING id
      ), staging AS (
        DELETE FROM media_retrieval_segment_staging WHERE user_id = ? AND source_kind = 'image' RETURNING id
      )
      SELECT (SELECT count(*)::int FROM ready) AS ready, (SELECT count(*)::int FROM staging) AS staging`,
    [userId, userId]);
    await connection.query(`UPDATE media_retrieval_legacy_image_retirements
      SET state = 'purged', purged_at = clock_timestamp() WHERE user_id = ?`, [userId]);
    return { ...noDeletion, state: "purged", purgedReady: purged.ready, purgedStaging: purged.staging };
  });

  const claimNextImage = async ({ workerId, userIds, allConsented = false } = {}) => {
    if (typeof workerId !== "string" || !workerId.length || workerId.length > 120
      || !Array.isArray(userIds) || userIds.length > 100 || userIds.some(id => !ID_PATTERN.test(id))
      || typeof allConsented !== "boolean" || (allConsented && userIds.length)) {
      throw new TypeError("Chinese-CLIP workers require an explicit bounded account cohort and worker ID.");
    }
    if (!userIds.length && !allConsented) return null;
    return withTransaction(async connection => {
      const [target] = await connection.query(`SELECT asset.id, asset.user_id, asset.storage_key, asset.mime_type,
          asset.byte_size, asset.width, asset.height, asset.content_revision_at::text, profile.index_epoch
        FROM station_media_assets asset
        JOIN media_retrieval_profiles profile ON profile.user_id = asset.user_id AND ${consentEligibility}
        JOIN media_retrieval_clip_accounts account ON account.user_id = asset.user_id
          AND account.model_revision = ? AND account.state IN ('building', 'active')
        JOIN media_retrieval_operator_controls controls ON ${workerControls}
        LEFT JOIN media_retrieval_clip_images image ON ${currentImage}
        WHERE (?::boolean OR asset.user_id = ANY(?::char(36)[])) AND ${pictureEligibility}
          AND (image.media_asset_id IS NULL OR (image.attempts < ? AND (
            (image.state = 'pending' AND image.available_at <= clock_timestamp()) OR
            (image.state = 'processing' AND image.lease_until <= clock_timestamp()))))
        ORDER BY asset.created_at, asset.id LIMIT 1
        FOR NO KEY UPDATE OF asset SKIP LOCKED`,
      [MEDIA_RETRIEVAL_CONSENT_VERSION, modelRevision, allConsented, userIds, MAX_ATTEMPTS]);
      if (!target) return null;
      const account = await lockAccount(connection, target.user_id, { controls: true });
      if (!account || account.state === "rolled-back") return null;
      // Refresh the consent epoch after the lock in case it changed while
      // the candidate was selected. Asset is locked for this transaction.
      const [profile] = await connection.query(`SELECT index_epoch FROM media_retrieval_profiles WHERE user_id = ?`, [target.user_id]);
      if (!profile || profile.index_epoch !== target.index_epoch) return null;
      const claimToken = randomUUID();
      const rows = await connection.query(`INSERT INTO media_retrieval_clip_images AS image
          (user_id, media_asset_id, model_revision, index_epoch, content_revision_at,
           state, attempts, claim_token, claimed_by, lease_until)
        VALUES (?, ?, ?, ?, ?, 'processing', 1, ?, ?, clock_timestamp() + make_interval(secs => ?))
        ON CONFLICT (user_id, media_asset_id, model_revision, index_epoch) DO UPDATE SET
          state = 'processing', attempts = image.attempts + 1, claim_token = EXCLUDED.claim_token,
          claimed_by = EXCLUDED.claimed_by, lease_until = EXCLUDED.lease_until
        WHERE image.attempts < ? AND image.content_revision_at = EXCLUDED.content_revision_at
          AND ((image.state = 'pending' AND image.available_at <= clock_timestamp())
            OR (image.state = 'processing' AND image.lease_until <= clock_timestamp()))
        RETURNING state`, [target.user_id, target.id, modelRevision, target.index_epoch,
        target.content_revision_at, claimToken, workerId, LEASE_SECONDS, MAX_ATTEMPTS]);
      return rows.length ? {
        id: target.id, mediaAssetId: target.id, userId: target.user_id,
        kind: "image", status: "uploaded", storageKey: target.storage_key, mimeType: target.mime_type,
        byteSize: target.byte_size ?? 0, width: target.width, height: target.height,
        contentRevisionAt: target.content_revision_at, indexEpoch: target.index_epoch, modelRevision, claimToken,
      } : null;
    });
  };

  async function lockClaim(connection, job) {
    if (!job || job.modelRevision !== modelRevision || !ID_PATTERN.test(job.claimToken)) return false;
    // Asset writes can fire the candidate cleanup trigger. Hold the source
    // and authorization locks before reading or updating its claim row.
    const [source] = await connection.query(`SELECT 1 FROM station_media_assets asset
      WHERE asset.id = ? AND asset.user_id = ? AND ${pictureEligibility}
        AND asset.content_revision_at = ?::timestamptz FOR SHARE`,
    [job.mediaAssetId, job.userId, job.contentRevisionAt]);
    const account = source && await lockAccount(connection, job.userId, { controls: true });
    return Boolean(account && account.state !== "rolled-back");
  }

  const currentClaim = `user_id = ? AND media_asset_id = ? AND model_revision = ?
    AND index_epoch = ? AND content_revision_at = ?::timestamptz
    AND index_epoch = (SELECT index_epoch FROM media_retrieval_profiles WHERE user_id = ?)
    AND state = 'processing' AND claim_token = ? AND lease_until > clock_timestamp()`;
  const claimParams = job => [job.userId, job.mediaAssetId, modelRevision, job.indexEpoch,
    job.contentRevisionAt, job.userId, job.claimToken];

  const assertCurrentImageClaim = async ({ job }) => withTransaction(async connection => {
    if (!await lockClaim(connection, job)) return false;
    const rows = await connection.query(`SELECT 1 FROM media_retrieval_clip_images
      WHERE ${currentClaim} FOR SHARE`, claimParams(job));
    return rows.length > 0;
  });

  const completeImage = async ({ job, vector }) => {
    const embedding = vectorLiteral(vector);
    return withTransaction(async connection => {
      if (!await lockClaim(connection, job)) return false;
      const rows = await connection.query(`UPDATE media_retrieval_clip_images SET
        state = 'ready', embedding = ?::vector, claim_token = NULL, claimed_by = NULL, lease_until = NULL
        WHERE ${currentClaim} RETURNING media_asset_id`, [embedding, ...claimParams(job)]);
      return rows.length > 0;
    });
  };

  const failImage = async ({ job, retryable = true }) => withTransaction(async connection => {
    if (!await lockClaim(connection, job)) return false;
    const rows = await connection.query(`UPDATE media_retrieval_clip_images SET
      state = CASE WHEN attempts >= ? OR NOT ?::boolean THEN 'failed' ELSE 'pending' END,
      available_at = clock_timestamp() + make_interval(secs => ?),
      claim_token = NULL, claimed_by = NULL, lease_until = NULL
      WHERE ${currentClaim} RETURNING media_asset_id`, [MAX_ATTEMPTS, retryable, FAILURE_DELAY_SECONDS, ...claimParams(job)]);
    return rows.length > 0;
  });

  const searchImageSegments = async ({ userId, albumId = null, kind = "image", vector, limit = 10 }) => {
    if (kind !== "image") throw new TypeError("Chinese-CLIP searches require an explicit picture scope.");
    const embedding = vectorLiteral(vector);
    const boundedLimit = Math.max(1, Math.min(20, Number.isInteger(limit) ? limit : 10));
    const rows = await query(`WITH coverage AS (${accountCoverage})
      SELECT coverage.state, coverage.total, coverage.indexed, result.*
      FROM coverage LEFT JOIN LATERAL (
        SELECT asset.id AS media_asset_id, asset.kind, asset.content_revision_at, asset.content_revision_at::text AS content_revision,
          1 - (image.embedding <=> ?::vector) AS score
        FROM media_retrieval_clip_accounts account
        JOIN media_retrieval_profiles profile ON profile.user_id = account.user_id
        JOIN station_media_assets asset ON asset.user_id = account.user_id AND ${pictureEligibility}
        JOIN media_retrieval_clip_images image ON ${currentImage} AND image.state = 'ready'
        WHERE account.user_id = ? AND account.model_revision = ? AND ${albumScope}
        ORDER BY score DESC, asset.id LIMIT ?
      ) result ON coverage.state = 'active' AND coverage.total = coverage.indexed`,
    [MEDIA_RETRIEVAL_CONSENT_VERSION, userId, modelRevision, embedding, userId, modelRevision,
      albumId, albumId, boundedLimit]);
    const coverage = projectState(rows[0]);
    if (coverage.state !== "active") return { state: "inactive", candidates: [] };
    if (!coverage.complete) return { state: "incomplete", candidates: [] };
    return { state: "ready", candidates: rows.filter(row => row.media_asset_id)
      .map(row => ({ ...mapSegment(row), contentRevision: row.content_revision })) };
  };

  const assertCurrentSearch = async ({ userId, albumId = null, candidates = [], connection }) => {
    if (!Array.isArray(candidates) || candidates.length > 20
        || candidates.some(candidate => candidate?.kind !== "image" || !ID_PATTERN.test(candidate.mediaAssetId)
          || typeof candidate.contentRevision !== "string")) failure("retrieval_policy_unverifiable");
    const assetIds = candidates.map(candidate => candidate.mediaAssetId);
    if (new Set(assetIds).size !== assetIds.length) failure("retrieval_policy_unverifiable");
    const check = async db => {
      if (albumId !== null && !(await db.query(`SELECT 1 FROM station_albums
        WHERE id = ? AND user_id = ? AND deleted_at IS NULL FOR SHARE`, [albumId, userId])).length) {
        failure("retrieval_policy_unverifiable");
      }
      // Lock sources in deterministic order before locking profile/account.
      // The optional caller transaction holds these locks through result commit.
      const current = assetIds.length ? await db.query(`SELECT asset.id, asset.content_revision_at::text AS revision
        FROM station_media_assets asset WHERE asset.user_id = ? AND asset.id = ANY(?::char(36)[])
          AND ${pictureEligibility} AND ${albumScope}
        ORDER BY asset.id FOR SHARE`, [userId, assetIds, albumId, albumId]) : [];
      const revisions = new Map(current.map(row => [row.id, row.revision]));
      if (candidates.some(candidate => revisions.get(candidate.mediaAssetId) !== candidate.contentRevision)) {
        failure("retrieval_policy_unverifiable");
      }
      const account = await lockAccount(db, userId, { controls: true });
      if (account?.state !== "active" || !(await getAccountState({ userId }, db)).complete) {
        failure("retrieval_service_unavailable");
      }
      return true;
    };
    return connection ? check(connection) : withTransaction(check);
  };

  return { getAccountState, startBackfill, activateAccount, rollbackAccount, claimNextImage,
    enrollConsentedAccounts, activateCoveredConsentedAccounts,
    assertCurrentImageClaim, completeImage, failImage, searchImageSegments, assertCurrentSearch,
    getLegacyImageRetirementState, quiesceLegacyImages, resumeLegacyImages, purgeLegacyImages };
}
