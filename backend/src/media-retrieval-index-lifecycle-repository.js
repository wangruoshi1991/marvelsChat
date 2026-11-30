import { MEDIA_RETRIEVAL_CONSENT_VERSION } from "./media-retrieval-constants.js";
import {
  mapJob,
  mapProfile,
  toNonNegativeInteger,
} from "./media-retrieval-repository-shared.js";
import { MediaRetrievalRepositoryError } from "./media-retrieval-errors.js";

const legacyImageJobRetired = `job.job_type = 'index'
  AND media_retrieval_legacy_image_job_retired(job.user_id, job.media_asset_id)`;

const requireReturnedRow = (rows, operation) => {
  if (!rows?.[0]) {
    const error = new MediaRetrievalRepositoryError("retrieval_repository_write_failed");
    error.operation = operation;
    throw error;
  }
  return rows[0];
};

export function createMediaRetrievalIndexLifecycleRepository({
  query,
  withTransaction,
  idFactory,
  appendAgentRunEvent,
  appendEventWithConnection,
  insertMediaRetrievalRun,
  updateRunLifecycle,
} = {}) {
  if (typeof query !== "function" || typeof withTransaction !== "function") {
    throw new TypeError("Media retrieval index/lifecycle repository requires query and withTransaction functions.");
  }
  if (
    typeof idFactory !== "function" ||
    typeof appendAgentRunEvent !== "function" ||
    typeof appendEventWithConnection !== "function" ||
    typeof insertMediaRetrievalRun !== "function" ||
    typeof updateRunLifecycle !== "function"
  ) {
    throw new TypeError("Media retrieval index/lifecycle repository requires run/event dependencies.");
  }

  const getMediaRetrievalProfile = async ({ userId }) => {
    const rows = await query(
      `SELECT *
      FROM media_retrieval_profiles
      WHERE user_id = ?
      LIMIT 1`,
      [userId],
    );
    return rows[0] ? mapProfile(rows[0]) : null;
  };

  const enableMediaRetrievalProfile = async ({ userId, consentVersion, agentRunId }) => {
    const rows = await query(
      `INSERT INTO media_retrieval_profiles
        (user_id, consent_version, consent_granted_at, index_state, disabled_at, purge_requested_at)
      VALUES (?, ?, CURRENT_TIMESTAMP, 'enabled', NULL, NULL)
      ON CONFLICT (user_id) DO UPDATE
      SET consent_version = EXCLUDED.consent_version,
          consent_granted_at = EXCLUDED.consent_granted_at,
          index_state = 'enabled',
          index_epoch = CASE WHEN media_retrieval_profiles.index_state = 'enabled'
            THEN media_retrieval_profiles.index_epoch
            ELSE media_retrieval_profiles.index_epoch + 1 END,
          disabled_at = NULL,
          purge_requested_at = NULL
      WHERE media_retrieval_profiles.index_state <> 'purging'
      RETURNING *`,
      [userId, consentVersion || MEDIA_RETRIEVAL_CONSENT_VERSION],
    );
    if (!rows[0]) throw new MediaRetrievalRepositoryError("retrieval_purge_incomplete");
    const profile = requireReturnedRow(rows, "enable-media-retrieval-profile");
    if (agentRunId) {
      await appendAgentRunEvent({
        userId,
        agentRunId,
        lifecycleStatus: "queued",
        eventType: "profile-enabled",
        deliveryKey: `profile-enabled:${agentRunId}`,
      });
    }
    return mapProfile(profile);
  };

  const transitionMediaRetrievalRun = async ({
    userId,
    agentRunId,
    lifecycleStatus,
    failureCode = null,
    eventType = lifecycleStatus,
    payload = {},
    searchIndexEpoch = null,
    assertSearchCurrent = null,
  }) =>
    withTransaction(async (connection) => {
      if (payload.searchResponse) {
        await assertSearchCurrent?.(connection);
        const profiles = await connection.query(
          `SELECT index_state, consent_version, index_epoch
          FROM media_retrieval_profiles
          WHERE user_id = ?
          FOR SHARE`,
          [userId],
        );
        const profile = profiles[0];
        if (!profile || profile.index_state !== "enabled" || profile.consent_version !== MEDIA_RETRIEVAL_CONSENT_VERSION) {
          throw new MediaRetrievalRepositoryError("retrieval_consent_required");
        }
        if (!Number.isSafeInteger(searchIndexEpoch) || searchIndexEpoch < 1 || Number(profile.index_epoch) !== searchIndexEpoch) {
          throw new MediaRetrievalRepositoryError("retrieval_purge_incomplete");
        }
      }
      const run = await updateRunLifecycle(connection, {
        userId,
        agentRunId,
        lifecycleStatus,
        failureCode,
      });
      if (!run) return null;
      await appendEventWithConnection(connection, {
        userId,
        agentRunId,
        lifecycleStatus,
        eventType,
        deliveryKey: `${eventType}:${agentRunId}:${lifecycleStatus}`,
        payload: {
          ...payload,
          ...(payload.searchResponse ? { indexEpoch: searchIndexEpoch } : {}),
          ...(failureCode ? { reasonCode: failureCode } : {}),
        },
      });
      return run;
    });

  const beginIndexPurge = async ({ userId, agentRunId }) =>
    withTransaction(async (connection) => {
      await connection.query(
        `UPDATE media_retrieval_profiles
        SET index_state = 'purging',
            index_epoch = index_epoch + 1,
            disabled_at = CURRENT_TIMESTAMP,
            purge_requested_at = CURRENT_TIMESTAMP
        WHERE user_id = ?`,
        [userId],
      );
      await connection.query(
        `UPDATE media_retrieval_jobs
        SET status = 'cancelled',
            failure_code = 'retrieval_purge_requested',
            finished_at = CURRENT_TIMESTAMP
        WHERE user_id = ?
          AND job_type = 'index'
          AND status = 'queued'`,
        [userId],
      );
      const jobId = idFactory();
      const rows = await connection.query(
        `INSERT INTO media_retrieval_jobs
          (id, user_id, agent_run_id, job_type, status, source)
        VALUES (?, ?, ?, 'purge-user', 'queued', 'user')
        RETURNING *`,
        [jobId, userId, agentRunId],
      );
      return mapJob(requireReturnedRow(rows, "enqueue-user-purge-job"));
    });

  const claimMediaRetrievalLifecycleOutbox = async ({ workerId }) =>
    withTransaction(async (connection) => {
      const candidates = await connection.query(
        `SELECT *
        FROM media_retrieval_lifecycle_outbox
        WHERE status = 'queued'
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED`,
      );
      const outbox = candidates[0];
      if (!outbox) return null;
      const rows = await connection.query(
        `UPDATE media_retrieval_lifecycle_outbox
        SET status = 'claimed', claimed_at = CURRENT_TIMESTAMP, claimed_by = ?
        WHERE id = ? AND status = 'queued'
        RETURNING *`,
        [workerId, outbox.id],
      );
      return rows[0] || null;
    });

  const createAssetPurgeRunAndJob = async ({ outboxId, workerId }) =>
    withTransaction(async (connection) => {
      const rows = await connection.query(
        `SELECT *
        FROM media_retrieval_lifecycle_outbox
        WHERE id = ? AND status = 'claimed' AND claimed_by = ?
        LIMIT 1
        FOR UPDATE`,
        [outboxId, workerId],
      );
      const outbox = rows[0];
      if (!outbox || outbox.event_type !== "asset-purge") return null;
      const run = await insertMediaRetrievalRun(connection, {
        userId: outbox.user_id,
        runType: "media-purge",
        inputSummary: { operation: "asset-purge" },
      });
      const jobId = idFactory();
      const jobRows = await connection.query(
        `INSERT INTO media_retrieval_jobs
          (id, user_id, agent_run_id, media_asset_id, job_type, status, source)
        VALUES (?, ?, ?, ?, 'purge-asset', 'queued', 'lifecycle-outbox')
        RETURNING *`,
        [jobId, outbox.user_id, run.id, outbox.media_asset_id],
      );
      await connection.query(
        `UPDATE media_retrieval_lifecycle_outbox
        SET status = 'completed', completed_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'claimed' AND claimed_by = ?`,
        [outboxId, workerId],
      );
      return { run, job: mapJob(requireReturnedRow(jobRows, "enqueue-asset-purge-job")) };
    });

  const enqueueMediaRetrievalTemporaryCleanup = async ({ userId, jobId, objectKey }) => {
    if (!userId || !jobId || !String(objectKey || "").startsWith(`users/${userId}/media-retrieval-tmp/`)) {
      return { queued: false, cleanupTaskId: null };
    }
    const rows = await query(
      `INSERT INTO media_retrieval_temporary_cleanup_tasks
        (id, user_id, job_id, object_key, status, attempts, next_attempt_at)
      VALUES (?, ?, ?, ?, 'queued', 0, CURRENT_TIMESTAMP)
      ON CONFLICT (object_key) DO UPDATE
      SET status = CASE
            WHEN media_retrieval_temporary_cleanup_tasks.status = 'completed' THEN 'completed'
            ELSE 'queued'
          END,
          next_attempt_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      RETURNING id, status`,
      [idFactory(), userId, jobId, objectKey],
    );
    const task = requireReturnedRow(rows, "enqueue-temporary-cleanup-task");
    return { queued: task.status === "queued", cleanupTaskId: task.id };
  };

  const claimMediaRetrievalTemporaryCleanup = async ({ workerId }) =>
    withTransaction(async (connection) => {
      const candidates = await connection.query(
        `SELECT *
        FROM media_retrieval_temporary_cleanup_tasks
        WHERE status = 'queued'
          AND next_attempt_at <= CURRENT_TIMESTAMP
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED`,
      );
      const task = candidates[0];
      if (!task) return null;
      const rows = await connection.query(
        `UPDATE media_retrieval_temporary_cleanup_tasks
        SET status = 'claimed',
            claimed_by = ?,
            claimed_at = CURRENT_TIMESTAMP,
            attempts = attempts + 1
        WHERE id = ? AND status = 'queued'
        RETURNING *`,
        [workerId, task.id],
      );
      return rows[0] || null;
    });

  const completeMediaRetrievalTemporaryCleanup = async ({ cleanupTaskId, workerId }) => {
    const rows = await query(
      `UPDATE media_retrieval_temporary_cleanup_tasks
      SET status = 'completed',
          completed_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'claimed' AND claimed_by = ?
      RETURNING id`,
      [cleanupTaskId, workerId],
    );
    return Boolean(rows[0]);
  };

  const retryMediaRetrievalTemporaryCleanup = async ({ cleanupTaskId, workerId }) => {
    const rows = await query(
      `UPDATE media_retrieval_temporary_cleanup_tasks
      SET status = 'queued',
          claimed_by = NULL,
          claimed_at = NULL,
          next_attempt_at = CURRENT_TIMESTAMP + INTERVAL '1 minute'
      WHERE id = ? AND status = 'claimed' AND claimed_by = ?
      RETURNING id`,
      [cleanupTaskId, workerId],
    );
    return Boolean(rows[0]);
  };

  const claimNextMediaRetrievalJob = async ({ workerId }) =>
    withTransaction(async (connection) => {
      const candidates = await connection.query(
        `SELECT id
        FROM media_retrieval_jobs
        WHERE status = 'queued' AND available_at <= CURRENT_TIMESTAMP
          AND job_type IN ('purge-user', 'purge-asset')
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED`,
      );
      const job = candidates[0];
      if (!job) return null;
      const rows = await connection.query(
        `UPDATE media_retrieval_jobs
        SET status = 'running',
            claimed_at = CURRENT_TIMESTAMP,
            claimed_by = ?,
            heartbeat_at = CURRENT_TIMESTAMP,
            lease_expires_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes'
        WHERE id = ? AND status = 'queued'
        RETURNING *`,
        [workerId, job.id],
      );
      return rows[0] ? mapJob(rows[0]) : null;
    });

  const aggregateTerminalAgentRun = async (connection, { agentRunId, userId }) => {
    if (!agentRunId) return null;
    const statusRows = await connection.query(
      `SELECT status, COUNT(*) AS total
      FROM media_retrieval_jobs
      WHERE agent_run_id = ? AND user_id = ?
      GROUP BY status`,
      [agentRunId, userId],
    );
    const counts = Object.fromEntries(statusRows.map((row) => [row.status, toNonNegativeInteger(row.total)]));
    if ((counts.queued || 0) + (counts.running || 0) > 0) return null;
    const totalJobs = Object.values(counts).reduce((total, value) => total + value, 0);
    if (!totalJobs) return null;
    const costRows = await connection.query(
      `SELECT
        COALESCE(SUM(CASE WHEN disposition = 'estimated' THEN amount_fen ELSE 0 END), 0) AS estimated_fen,
        COALESCE(SUM(CASE WHEN disposition = 'unknown' THEN amount_fen ELSE 0 END), 0) AS unknown_fen
      FROM media_retrieval_cost_ledger
      WHERE agent_run_id = ? AND user_id = ?`,
      [agentRunId, userId],
    );
    const lifecycleStatus = counts.failed
      ? "failed"
      : counts.blocked
        ? "blocked"
        : counts.cancelled
          ? "cancelled"
          : "succeeded";
    const failureCode = lifecycleStatus === "failed"
      ? "retrieval_child_jobs_failed"
      : lifecycleStatus === "blocked"
        ? "retrieval_child_jobs_blocked"
        : lifecycleStatus === "cancelled"
          ? "retrieval_child_jobs_cancelled"
          : null;
    const run = await updateRunLifecycle(connection, { userId, agentRunId, lifecycleStatus, failureCode });
    if (!run) return null;
    const payload = {
      succeededCount: counts.succeeded || 0,
      failedCount: counts.failed || 0,
      blockedCount: counts.blocked || 0,
      cancelledCount: counts.cancelled || 0,
      totalJobs,
      estimatedFen: toNonNegativeInteger(costRows[0]?.estimated_fen),
      unknownFen: toNonNegativeInteger(costRows[0]?.unknown_fen),
    };
    await appendEventWithConnection(connection, {
      userId,
      agentRunId,
      lifecycleStatus,
      eventType: "aggregate-completed",
      deliveryKey: `aggregate-completed:${agentRunId}:${lifecycleStatus}`,
      payload,
    });
    return { run, payload };
  };

  // The cohort command handles a single image retirement. The worker
  // retires residual legacy index jobs across both media types.
  const cancelQuiescedLegacyImageJobs = async (connection, { userId = null, allLegacyIndexes = false } = {}) => {
    const scope = userId ? "AND job.user_id = ?" : "";
    const retiredJobs = allLegacyIndexes ? "job.job_type = 'index'" : legacyImageJobRetired;
    const rows = await connection.query(`UPDATE media_retrieval_jobs AS job
      SET status = 'cancelled', failure_code = 'retrieval_not_enabled', finished_at = CURRENT_TIMESTAMP
      WHERE (${retiredJobs}) ${scope}
        AND (job.status = 'queued' OR (
          job.status = 'running'
          AND COALESCE(job.lease_expires_at, job.claimed_at + INTERVAL '5 minutes') <= CURRENT_TIMESTAMP
          AND NOT EXISTS (
            SELECT 1 FROM media_retrieval_cost_ledger ledger WHERE ledger.job_id = job.id
              AND ledger.disposition IN ('reserved', 'unknown')
          )
        ))
      RETURNING job.user_id, job.agent_run_id`, userId ? [userId] : []);
    const runs = new Map(rows.filter(row => row.agent_run_id).map(row => [row.agent_run_id, row.user_id]));
    for (const [agentRunId, runUserId] of runs) {
      await aggregateTerminalAgentRun(connection, { agentRunId, userId: runUserId });
    }
    return rows.length;
  };

  const completeMediaRetrievalJob = async ({ jobId, workerId, checkpoint = {} }) =>
    withTransaction(async (connection) => {
      const rows = await connection.query(
        `UPDATE media_retrieval_jobs
        SET status = 'succeeded', progress = 100, checkpoint = ?::jsonb, finished_at = CURRENT_TIMESTAMP
        WHERE id = ? AND claimed_by = ? AND status = 'running'
        RETURNING *`,
        [JSON.stringify(checkpoint), jobId, workerId],
      );
      const job = rows[0] ? mapJob(rows[0]) : null;
      if (!job) return null;
      const aggregate = await aggregateTerminalAgentRun(connection, { agentRunId: job.agentRunId, userId: job.userId });
      return { job, run: aggregate?.run || null, aggregate: aggregate?.payload || null };
    });

  const failMediaRetrievalJob = async ({ jobId, workerId, lifecycleStatus = "failed", failureCode }) =>
    withTransaction(async (connection) => {
      const rows = await connection.query(
        `UPDATE media_retrieval_jobs
        SET status = ?, failure_code = ?, finished_at = CURRENT_TIMESTAMP
        WHERE id = ? AND claimed_by = ? AND status = 'running'
        RETURNING *`,
        [lifecycleStatus === "blocked" ? "blocked" : "failed", failureCode || null, jobId, workerId],
      );
      const job = rows[0] ? mapJob(rows[0]) : null;
      if (!job) return null;
      const aggregate = await aggregateTerminalAgentRun(connection, { agentRunId: job.agentRunId, userId: job.userId });
      return { job, run: aggregate?.run || null, aggregate: aggregate?.payload || null };
    });

  const reclaimExpiredMediaRetrievalJobs = async () =>
    withTransaction(async (connection) => {
      const chargedRows = await connection.query(
        `UPDATE media_retrieval_jobs AS job
        SET status = 'blocked',
            failure_code = 'retrieval_unknown_charge_no_retry',
            finished_at = CURRENT_TIMESTAMP
        WHERE job.status = 'running'
          AND COALESCE(job.lease_expires_at, job.claimed_at + INTERVAL '5 minutes') <= CURRENT_TIMESTAMP
          AND EXISTS (
            SELECT 1
            FROM media_retrieval_cost_ledger AS ledger
            WHERE ledger.job_id = job.id
              AND ledger.disposition IN ('reserved', 'unknown')
          )
        RETURNING job.id, job.user_id, job.agent_run_id`,
      );
      if (chargedRows.length) {
        const unknownReservations = await connection.query(
          `UPDATE media_retrieval_cost_ledger
          SET disposition = 'unknown', settled_at = CURRENT_TIMESTAMP
          WHERE job_id = ANY(?::text[])
            AND disposition = 'reserved'
          RETURNING user_id, amount_fen, created_at`,
          [chargedRows.map((row) => row.id)],
        );
        for (const reservation of unknownReservations) {
          const amountFen = toNonNegativeInteger(reservation.amount_fen);
          for (const scope of ["user", "global"]) {
            const scopeParams = scope === "user" ? [reservation.user_id] : [];
            const scopeWhere = scope === "user" ? "scope = 'user' AND user_id = ?" : "scope = 'global' AND user_id IS NULL";
            await connection.query(
              `UPDATE media_retrieval_cost_daily_rollups
              SET reserved_fen = GREATEST(0, reserved_fen - ?),
                  unknown_fen = unknown_fen + ?
              WHERE utc_day = (?::timestamptz AT TIME ZONE 'UTC')::date
                AND ${scopeWhere}`,
              [amountFen, amountFen, reservation.created_at, ...scopeParams],
            );
          }
        }
      }
      for (const job of chargedRows) {
        await aggregateTerminalAgentRun(connection, { agentRunId: job.agent_run_id, userId: job.user_id });
      }
      await cancelQuiescedLegacyImageJobs(connection, { allLegacyIndexes: true });
      const requeuedRows = await connection.query(
        `UPDATE media_retrieval_jobs AS job
        SET status = 'queued',
            attempt = attempt + 1,
            claimed_at = NULL,
            claimed_by = NULL,
            heartbeat_at = NULL,
            lease_expires_at = NULL,
            available_at = CURRENT_TIMESTAMP
        WHERE job.status = 'running'
          AND COALESCE(job.lease_expires_at, job.claimed_at + INTERVAL '5 minutes') <= CURRENT_TIMESTAMP
          AND job.job_type IN ('purge-user', 'purge-asset')
          AND NOT EXISTS (
            SELECT 1
            FROM media_retrieval_cost_ledger AS ledger
            WHERE ledger.job_id = job.id
              AND ledger.disposition IN ('reserved', 'unknown')
          )
        RETURNING job.id, job.user_id, job.agent_run_id, job.attempt, job.job_type`,
      );
      for (const job of requeuedRows) {
        const run = await updateRunLifecycle(connection, {
          userId: job.user_id,
          agentRunId: job.agent_run_id,
          lifecycleStatus: "queued",
        });
        if (run) {
          await appendEventWithConnection(connection, {
            userId: job.user_id,
            agentRunId: job.agent_run_id,
            lifecycleStatus: "queued",
            eventType: "recovery-queued",
            deliveryKey: `recovery-queued:${job.id}:${job.attempt || 0}`,
            payload: { jobType: job.job_type },
          });
        }
      }
      return { blocked: chargedRows.length, requeued: requeuedRows.length };
    });

  const heartbeatMediaRetrievalJob = async ({ jobId, workerId }) => {
    const rows = await query(
      `UPDATE media_retrieval_jobs
      SET heartbeat_at = CURRENT_TIMESTAMP,
          lease_expires_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes'
      WHERE id = ? AND claimed_by = ? AND status = 'running'
      RETURNING *`,
      [jobId, workerId],
    );
    return rows[0] ? mapJob(rows[0]) : null;
  };

  const purgeMediaRetrievalArtifacts = async ({ userId, mediaAssetId = null }) =>
    withTransaction(async (connection) => {
      const assetPredicate = mediaAssetId ? " AND media_asset_id = ?" : "";
      const assetParams = mediaAssetId ? [mediaAssetId] : [];
      const deleted = await connection.query(
        `DELETE FROM media_retrieval_segments
        WHERE user_id = ?${assetPredicate}
        RETURNING id`,
        [userId, ...assetParams],
      );
      const deletedStaging = await connection.query(
        `DELETE FROM media_retrieval_segment_staging
        WHERE user_id = ?${assetPredicate}
        RETURNING id`,
        [userId, ...assetParams],
      );
      await connection.query(
        `UPDATE media_retrieval_jobs
        SET status = 'cancelled',
            failure_code = 'retrieval_purge_requested',
            finished_at = CURRENT_TIMESTAMP
        WHERE user_id = ?
          AND job_type = 'index'
          AND status = 'queued'${assetPredicate}`,
        [userId, ...assetParams],
      );
      const residueRows = await connection.query(
        `SELECT COUNT(*) AS residue_count
        FROM (
          SELECT id
          FROM media_retrieval_segments
          WHERE user_id = ?${assetPredicate}
            AND (descriptor IS NOT NULL OR embedding IS NOT NULL OR descriptor_provenance IS NOT NULL OR embedding_provenance IS NOT NULL)
          UNION ALL
          SELECT id
          FROM media_retrieval_segment_staging
          WHERE user_id = ?${assetPredicate}
            AND (descriptor IS NOT NULL OR embedding IS NOT NULL OR descriptor_provenance IS NOT NULL OR embedding_provenance IS NOT NULL)
        ) AS residues`,
        [userId, ...assetParams, userId, ...assetParams],
      );
      const residueCount = toNonNegativeInteger(residueRows[0]?.residue_count);
      if (!mediaAssetId && residueCount === 0) {
        await connection.query(
          `UPDATE media_retrieval_profiles
          SET index_state = 'purged',
              consent_version = NULL,
              consent_granted_at = NULL,
              indexed_at = NULL,
              disabled_at = CURRENT_TIMESTAMP
          WHERE user_id = ?`,
          [userId],
        );
      }
      return {
        deletedSegments: deleted.length + deletedStaging.length,
        deletedSnapshots: 0,
        residueCount,
      };
    });

  const heartbeatMediaRetrievalWorker = async ({ workerId, state = "ready" }) => {
    await query(
      `INSERT INTO media_retrieval_worker_heartbeats (worker_id, state, last_seen_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT (worker_id) DO UPDATE
      SET state = EXCLUDED.state, last_seen_at = CURRENT_TIMESTAMP`,
      [workerId, state],
    );
    return { workerId, state };
  };

  return {
    getMediaRetrievalProfile,
    enableMediaRetrievalProfile,
    transitionMediaRetrievalRun,
    beginIndexPurge,
    claimMediaRetrievalLifecycleOutbox,
    createAssetPurgeRunAndJob,
    enqueueMediaRetrievalTemporaryCleanup,
    claimMediaRetrievalTemporaryCleanup,
    completeMediaRetrievalTemporaryCleanup,
    retryMediaRetrievalTemporaryCleanup,
    claimNextMediaRetrievalJob,
    cancelQuiescedLegacyImageJobs,
    completeMediaRetrievalJob,
    failMediaRetrievalJob,
    reclaimExpiredMediaRetrievalJobs,
    heartbeatMediaRetrievalJob,
    purgeMediaRetrievalArtifacts,
    heartbeatMediaRetrievalWorker,
  };
}
