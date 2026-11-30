import { MEDIA_RETRIEVAL_CONSENT_VERSION } from "./media-retrieval-constants.js";
import { mapRun, toInteger, toNonNegativeInteger } from "./media-retrieval-repository-shared.js";
import { toIso } from "./repository-mappers.js";
import { MediaRetrievalRepositoryError } from "./media-retrieval-errors.js";
import { HttpError } from "./http-error.js";
import { lockMediaRetrievalCostReconciliation } from "./media-retrieval-cost-reconciliation.js";

const toNullableNonNegativeInteger = (value) => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
};

const lifecycleValues = new Set([
  "draft",
  "review",
  "sandbox",
  "limited_release",
  "available",
  "suspended",
  "deprecated",
  "removed",
]);

const controlColumns = {
  agentEnabled: "agent_enabled",
  providerCallsEnabled: "provider_calls_enabled",
  indexRequestsEnabled: "index_requests_enabled",
  userDailyRequestLimit: "user_daily_request_limit",
  userMonthlyBudgetFen: "user_monthly_budget_fen",
  globalDailyBudgetFen: "global_daily_budget_fen",
  captionReserveFen: "caption_reserve_fen",
  embeddingReserveFen: "embedding_reserve_fen",
  lifecycle: "lifecycle",
};

export function createMediaRetrievalBudgetAdminRepository({
  query,
  withTransaction,
  now = () => new Date(),
  idFactory,
  getMediaRetrievalProfile,
} = {}) {
  if (typeof query !== "function" || typeof withTransaction !== "function") {
    throw new TypeError("Media retrieval budget/admin repository requires query and withTransaction functions.");
  }
  if (typeof idFactory !== "function" || typeof getMediaRetrievalProfile !== "function") {
    throw new TypeError("Media retrieval budget/admin repository requires profile and ID dependencies.");
  }

  const getMediaRetrievalStatusForUser = async ({ userId }) => {
    const [profile, runRows, dailyQuotaRows, monthlyQuotaRows, controlRows] = await Promise.all([
      getMediaRetrievalProfile({ userId }),
      query(
        `SELECT *
        FROM agent_runs
        WHERE user_id = ? AND agent_id = 'media-retrieval'
        ORDER BY
          (lifecycle_status NOT IN ('succeeded', 'failed', 'cancelled', 'blocked')) DESC,
          created_at DESC, id DESC
        LIMIT 12`,
        [userId],
      ),
      query(
        `SELECT action_count, reserved_fen, estimated_fen, unknown_fen
        FROM media_retrieval_cost_daily_rollups
        WHERE utc_day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
          AND scope = 'user'
          AND user_id = ?
        LIMIT 1`,
        [userId],
      ),
      query(
        `SELECT COALESCE(SUM(amount_fen), 0) AS committed_fen
        FROM media_retrieval_cost_ledger
        WHERE user_id = ?
          AND disposition IN ('reserved', 'estimated', 'unknown')
          AND created_at >= (
            date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
          )`,
        [userId],
      ),
      query(
        `SELECT user_daily_request_limit, user_monthly_budget_fen
        FROM media_retrieval_operator_controls
        WHERE id = TRUE
        LIMIT 1`,
      ),
    ]);
    return {
      profile,
      recentRuns: runRows.map(mapRun),
      quota: {
        ...(dailyQuotaRows[0] || { action_count: 0, reserved_fen: 0, estimated_fen: 0, unknown_fen: 0 }),
        monthly_committed_fen: toNonNegativeInteger(monthlyQuotaRows[0]?.committed_fen),
      },
      limits: {
        userDailyRequestLimit: toNullableNonNegativeInteger(controlRows[0]?.user_daily_request_limit),
        userMonthlyBudgetFen: toNullableNonNegativeInteger(controlRows[0]?.user_monthly_budget_fen),
      },
    };
  };

  const reserveProviderBudget = async ({ userId, agentRunId, jobId = null, operation, reserveFen, countUserAction = false }) =>
    withTransaction(async (connection) => {
      const controlsRows = await connection.query(
        `SELECT *
        FROM media_retrieval_operator_controls
        WHERE id = TRUE
        FOR UPDATE`,
      );
      const controls = controlsRows[0];
      if (!controls?.agent_enabled || !controls?.provider_calls_enabled || !controls?.index_requests_enabled) {
        return { reserved: false, reasonCode: "retrieval_not_enabled" };
      }
      const defaultReserveFen = ["image-embedding", "query-embedding"].includes(operation)
        ? toNonNegativeInteger(controls.embedding_reserve_fen)
        : toNonNegativeInteger(controls.caption_reserve_fen);
      const requestedFen = reserveFen === undefined
        ? defaultReserveFen
        : toNonNegativeInteger(reserveFen);
      if (!requestedFen) {
        return { reserved: false, reasonCode: "retrieval_budget_exhausted" };
      }
      const profileRows = await connection.query(
        `SELECT index_state, consent_version
        FROM media_retrieval_profiles
        WHERE user_id = ?
        FOR SHARE`,
        [userId],
      );
      const profile = profileRows[0];
      if (!profile || profile.index_state !== "enabled" || profile.consent_version !== MEDIA_RETRIEVAL_CONSENT_VERSION) {
        return { reserved: false, reasonCode: "retrieval_not_enabled" };
      }
      const [retirement] = await connection.query(`SELECT 1 FROM media_retrieval_legacy_image_retirements
        WHERE user_id = ? AND (
          EXISTS (SELECT 1 FROM media_retrieval_jobs job WHERE job.id = ? AND job.user_id = ?
            AND job.job_type = 'index' AND media_retrieval_legacy_image_job_retired(job.user_id, job.media_asset_id))
          OR (?::text IS NULL AND EXISTS (SELECT 1 FROM agent_runs run WHERE run.id = ? AND run.user_id = ?
            AND run.agent_id = 'media-retrieval' AND run.run_type = 'media-search'
            AND media_retrieval_run_uses_legacy_images(run.input_summary)))
        )`, [userId, jobId, userId, jobId, agentRunId, userId]);
      if (retirement) return { reserved: false, reasonCode: "retrieval_not_enabled" };
      const runRows = countUserAction && agentRunId
        ? await connection.query(
          `SELECT provider_action_counted
          FROM agent_runs
          WHERE id = ? AND user_id = ? AND agent_id = 'media-retrieval'
          LIMIT 1
          FOR UPDATE`,
          [agentRunId, userId],
        )
        : [];
      const shouldCountAction = Boolean(countUserAction && agentRunId && !runRows[0]?.provider_action_counted);
      const userRollupRows = await connection.query(
        `SELECT action_count, reserved_fen, estimated_fen, unknown_fen
        FROM media_retrieval_cost_daily_rollups
        WHERE utc_day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
          AND scope = 'user'
          AND user_id = ?
        FOR UPDATE`,
        [userId],
      );
      const globalRollupRows = await connection.query(
        `SELECT action_count, reserved_fen, estimated_fen, unknown_fen
        FROM media_retrieval_cost_daily_rollups
        WHERE utc_day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
          AND scope = 'global'
        FOR UPDATE`,
      );
      const monthlyRows = await connection.query(
        `SELECT COALESCE(SUM(amount_fen), 0) AS committed_fen
        FROM media_retrieval_cost_ledger
        WHERE user_id = ?
          AND disposition IN ('reserved', 'estimated', 'unknown')
          AND created_at >= (
            date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
          )`,
        [userId],
      );
      const userRollup = userRollupRows[0] || {};
      const globalRollup = globalRollupRows[0] || {};
      const userActionCount = toNonNegativeInteger(userRollup.action_count);
      const globalCommitted =
        toNonNegativeInteger(globalRollup.reserved_fen) +
        toNonNegativeInteger(globalRollup.estimated_fen) +
        toNonNegativeInteger(globalRollup.unknown_fen);
      const userCommitted = toNonNegativeInteger(monthlyRows[0]?.committed_fen);
      const userDailyLimit = toNullableNonNegativeInteger(controls.user_daily_request_limit);
      const userMonthlyBudget = toNullableNonNegativeInteger(controls.user_monthly_budget_fen);
      const globalDailyBudget = toNullableNonNegativeInteger(controls.global_daily_budget_fen);
      if (
        (shouldCountAction && userDailyLimit !== null && userActionCount >= userDailyLimit) ||
        (globalDailyBudget !== null && globalCommitted + requestedFen > globalDailyBudget) ||
        (userMonthlyBudget !== null && userCommitted + requestedFen > userMonthlyBudget)
      ) {
        return { reserved: false, reasonCode: "retrieval_budget_exhausted" };
      }
      await connection.query(
        `INSERT INTO media_retrieval_cost_daily_rollups
          (utc_day, scope, user_id, action_count, reserved_fen)
        VALUES ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, 'user', ?, ?, ?)
        ON CONFLICT (utc_day, user_id) WHERE scope = 'user'
        DO UPDATE SET
          action_count = media_retrieval_cost_daily_rollups.action_count + EXCLUDED.action_count,
          reserved_fen = media_retrieval_cost_daily_rollups.reserved_fen + EXCLUDED.reserved_fen`,
        [userId, shouldCountAction ? 1 : 0, requestedFen],
      );
      await connection.query(
        `INSERT INTO media_retrieval_cost_daily_rollups
          (utc_day, scope, user_id, action_count, reserved_fen)
        VALUES ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, 'global', NULL, 0, ?)
        ON CONFLICT (utc_day) WHERE scope = 'global'
        DO UPDATE SET reserved_fen = media_retrieval_cost_daily_rollups.reserved_fen + EXCLUDED.reserved_fen`,
        [requestedFen],
      );
      const reservationId = idFactory();
      await connection.query(
        `INSERT INTO media_retrieval_cost_ledger
          (id, user_id, agent_run_id, job_id, operation, disposition, amount_fen)
        VALUES (?, ?, ?, ?, ?, 'reserved', ?)`,
        [reservationId, userId, agentRunId, jobId, operation, requestedFen],
      );
      if (shouldCountAction) {
        await connection.query(
          `UPDATE agent_runs
          SET provider_action_counted = TRUE
          WHERE id = ? AND user_id = ? AND agent_id = 'media-retrieval'`,
          [agentRunId, userId],
        );
      }
      return { reserved: true, reservationId, amountFen: requestedFen };
    });

  const settleProviderBudget = async ({ reservationId, disposition, amountFen }) =>
    withTransaction(async (connection) => {
      const rows = await connection.query(
        `SELECT *
        FROM media_retrieval_cost_ledger
        WHERE id = ? AND disposition = 'reserved'
        LIMIT 1
        FOR UPDATE`,
        [reservationId],
      );
      const reservation = rows[0];
      if (!reservation) return null;
      const finalDisposition = ["estimated", "unknown", "released"].includes(disposition)
        ? disposition
        : "unknown";
      const reservedFen = toNonNegativeInteger(reservation.amount_fen);
      const settledFen = finalDisposition === "released" ? 0 : toNonNegativeInteger(amountFen, reservedFen);
      await connection.query(
        `UPDATE media_retrieval_cost_ledger
        SET disposition = ?, amount_fen = ?, settled_at = CURRENT_TIMESTAMP
        WHERE id = ? AND disposition = 'reserved'`,
        [finalDisposition, settledFen, reservationId],
      );
      const settlementColumn = finalDisposition === "estimated" ? "estimated_fen" : finalDisposition === "unknown" ? "unknown_fen" : null;
      for (const scope of ["user", "global"]) {
        const scopeParams = scope === "user" ? [reservation.user_id] : [];
        const scopeWhere = scope === "user" ? "scope = 'user' AND user_id = ?" : "scope = 'global' AND user_id IS NULL";
        const update = settlementColumn
          ? `reserved_fen = GREATEST(0, reserved_fen - ?), ${settlementColumn} = ${settlementColumn} + ?`
          : "reserved_fen = GREATEST(0, reserved_fen - ?)";
        await connection.query(
          `UPDATE media_retrieval_cost_daily_rollups
          SET ${update}
          WHERE utc_day = (?::timestamptz AT TIME ZONE 'UTC')::date
            AND ${scopeWhere}`,
          settlementColumn
            ? [reservedFen, settledFen, reservation.created_at, ...scopeParams]
            : [reservedFen, reservation.created_at, ...scopeParams],
        );
      }
      return { reservationId, disposition: finalDisposition, amountFen: settledFen };
    });

  const runMediaRetrievalRetentionSweep = async ({ now: retentionNow = now() } = {}) =>
    withTransaction(async (connection) => {
      const cutoffRuns = new Date(retentionNow.getTime() - 180 * 24 * 60 * 60 * 1000);
      const cutoffRollups = new Date(retentionNow.getTime() - 730 * 24 * 60 * 60 * 1000);
      await lockMediaRetrievalCostReconciliation(connection);
      // Never age out an unresolved charge or its supporting history. Future
      // manual reviews require the original ledger and both UTC rollups, even
      // before legacy retirement starts or if a mixed charge is ambiguous.
      const retainedUnsettledCall = "ledger.disposition IN ('reserved', 'unknown')";
      await connection.query(
        `DELETE FROM usage_events AS diagnostic
        WHERE event_type = 'media_retrieval.provider.failed' AND created_at < ?
          AND NOT EXISTS (
            SELECT 1 FROM media_retrieval_cost_ledger ledger
            WHERE ledger.agent_run_id = diagnostic.target_id AND ledger.user_id = diagnostic.user_id
              AND ${retainedUnsettledCall}
          )`,
        [new Date(retentionNow.getTime() - 30 * 24 * 60 * 60 * 1000)],
      );
      await connection.query(
        `INSERT INTO media_retrieval_cost_daily_rollups
          (utc_day, scope, user_id, action_count, reserved_fen, estimated_fen, unknown_fen)
        SELECT
          (created_at AT TIME ZONE 'UTC')::date,
          'user',
          user_id,
          0,
          SUM(CASE WHEN disposition = 'reserved' THEN amount_fen ELSE 0 END),
          SUM(CASE WHEN disposition = 'estimated' THEN amount_fen ELSE 0 END),
          SUM(CASE WHEN disposition = 'unknown' THEN amount_fen ELSE 0 END)
        FROM media_retrieval_cost_ledger
        WHERE created_at < ?
        GROUP BY (created_at AT TIME ZONE 'UTC')::date, user_id
        ON CONFLICT (utc_day, user_id) WHERE scope = 'user' DO NOTHING`,
        [cutoffRuns],
      );
      await connection.query(
        `INSERT INTO media_retrieval_cost_daily_rollups
          (utc_day, scope, user_id, action_count, reserved_fen, estimated_fen, unknown_fen)
        SELECT
          (created_at AT TIME ZONE 'UTC')::date,
          'global',
          NULL,
          0,
          SUM(CASE WHEN disposition = 'reserved' THEN amount_fen ELSE 0 END),
          SUM(CASE WHEN disposition = 'estimated' THEN amount_fen ELSE 0 END),
          SUM(CASE WHEN disposition = 'unknown' THEN amount_fen ELSE 0 END)
        FROM media_retrieval_cost_ledger
        WHERE created_at < ?
        GROUP BY (created_at AT TIME ZONE 'UTC')::date
        ON CONFLICT (utc_day) WHERE scope = 'global' DO NOTHING`,
        [cutoffRuns],
      );
      await connection.query(
        `DELETE FROM agent_run_events AS event
        USING agent_runs AS run
        WHERE event.agent_run_id = run.id
          AND run.agent_id = 'media-retrieval'
          AND event.created_at < ?
          AND NOT EXISTS (
            SELECT 1 FROM media_retrieval_cost_ledger ledger
            WHERE ledger.agent_run_id = run.id AND ledger.user_id = run.user_id
              AND ${retainedUnsettledCall}
          )`,
        [cutoffRuns],
      );
      await connection.query(
        `DELETE FROM agent_runs AS run
        WHERE run.agent_id = 'media-retrieval'
          AND run.lifecycle_status IN ('succeeded', 'failed', 'cancelled', 'blocked')
          AND run.finished_at < ?
          AND NOT EXISTS (
            SELECT 1 FROM media_retrieval_cost_ledger ledger
            WHERE ledger.agent_run_id = run.id AND ledger.user_id = run.user_id
              AND ${retainedUnsettledCall}
          )`,
        [cutoffRuns],
      );
      await connection.query(
        `DELETE FROM media_retrieval_cost_ledger AS ledger
        USING agent_runs run
        WHERE run.id = ledger.agent_run_id AND run.user_id = ledger.user_id
          AND ledger.created_at < ? AND NOT (${retainedUnsettledCall})`,
        [cutoffRuns],
      );
      await connection.query(
        `DELETE FROM media_retrieval_cost_daily_rollups AS rollup
        WHERE utc_day < ?::date AND NOT EXISTS (
          SELECT 1 FROM media_retrieval_cost_ledger ledger
          WHERE ${retainedUnsettledCall}
            AND (rollup.scope = 'global' OR ledger.user_id = rollup.user_id)
            AND ledger.created_at >= (rollup.utc_day::timestamp AT TIME ZONE 'UTC')
            AND ledger.created_at < ((rollup.utc_day + 1)::timestamp AT TIME ZONE 'UTC')
        )`,
        [cutoffRollups.toISOString().slice(0, 10)],
      );
      await connection.query(
        "DELETE FROM media_retrieval_cost_reconciliations WHERE confirmed_at < ?",
        [cutoffRollups],
      );
      return { sweptAt: retentionNow.toISOString() };
    });

  const getMediaRetrievalAdminOverview = async ({ workerBackend = null } = {}) => {
    const [controlsRows, healthRows, queueRows, segmentRows, costRows, runRows] = await Promise.all([
      query("SELECT * FROM media_retrieval_operator_controls WHERE id = TRUE LIMIT 1"),
      query(`SELECT MAX(last_seen_at) AS last_seen_at FROM media_retrieval_worker_heartbeats
        WHERE state = 'ready' AND (
          ?::text IS NULL OR (worker_id LIKE 'media-retrieval-clip-%') = (? = 'chinese-clip')
        )`, [workerBackend, workerBackend]),
      workerBackend === "chinese-clip" ? query(`SELECT status, COUNT(*) AS total FROM (
        SELECT CASE state WHEN 'ready' THEN 'succeeded' WHEN 'pending' THEN 'queued'
          WHEN 'processing' THEN 'running' ELSE state END AS status FROM media_retrieval_clip_images
        UNION ALL SELECT CASE state WHEN 'ready' THEN 'succeeded' WHEN 'pending' THEN 'queued'
          WHEN 'processing' THEN 'running' ELSE state END FROM media_retrieval_clip_video_assets
        UNION ALL SELECT status FROM media_retrieval_jobs WHERE job_type IN ('purge-user', 'purge-asset')
      ) AS work GROUP BY status`) : query(`SELECT status, COUNT(*) AS total FROM media_retrieval_jobs GROUP BY status`),
      workerBackend === "chinese-clip" ? query(`SELECT
        (SELECT COUNT(*) FROM media_retrieval_clip_images WHERE state = 'ready') +
        (SELECT COUNT(*) FROM media_retrieval_clip_video_frames) AS total`)
        : query(`SELECT COUNT(*) AS total FROM media_retrieval_segments WHERE state = 'ready'`),
      query(`SELECT reserved_fen, estimated_fen, unknown_fen
        FROM media_retrieval_cost_daily_rollups
        WHERE utc_day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
          AND scope = 'global'
        LIMIT 1`),
      query(
        `SELECT id, user_id, run_type, lifecycle_status, failure_code, created_at, finished_at
        FROM agent_runs
        WHERE agent_id = 'media-retrieval'
        ORDER BY created_at DESC
        LIMIT 20`,
      ),
    ]);
    return {
      controls: controlsRows[0] || null,
      workerLastSeenAt: toIso(healthRows[0]?.last_seen_at),
      queue: queueRows.reduce((result, row) => ({ ...result, [row.status]: toNonNegativeInteger(row.total) }), {}),
      readySegments: toNonNegativeInteger(segmentRows[0]?.total),
      globalCost: costRows[0] || { reserved_fen: 0, estimated_fen: 0, unknown_fen: 0 },
      recentRuns: runRows.map(mapRun),
    };
  };

  const listMediaRetrievalAdminRuns = async ({ limit = 80 } = {}) => {
    const rows = await query(
      `SELECT id, run_type, lifecycle_status, failure_code, created_at, finished_at
      FROM agent_runs
      WHERE agent_id = 'media-retrieval'
      ORDER BY created_at DESC
      LIMIT ?`,
      [Math.min(200, Math.max(1, toInteger(limit, 80)))],
    );
    return rows.map(mapRun);
  };

  const updateMediaRetrievalOperatorControls = async (input) =>
    withTransaction(async (connection) => {
    const expectedRevision = input?.expectedRevision;
    const audit = input?._audit || null;
    const currentRows = await connection.query(
      "SELECT * FROM media_retrieval_operator_controls WHERE id = TRUE FOR UPDATE",
    );
    const current = currentRows[0] || {};
    if (!current.id) throw new MediaRetrievalRepositoryError("retrieval_repository_write_failed");
    const changes = Object.fromEntries(Object.keys(controlColumns)
      .filter(key => input[key] !== undefined)
      .map(key => [key, input[key]]));
    const intent = JSON.stringify({ expectedRevision, changes });
    if (audit) {
      const [replay] = await connection.query(`SELECT payload
        FROM usage_events
        WHERE event_type = 'admin.media_retrieval.controls' AND target_id = 'media-retrieval'
          AND user_id = ? AND payload ->> 'idempotencyKey' = ?
        LIMIT 1`, [audit.userId, audit.idempotencyKey]);
      if (replay) {
        if (replay.payload.intent !== intent) {
          throw new HttpError(409, "此请求编号已用于其他控制变更。", { code: "IDEMPOTENCY_KEY_REUSED" });
        }
        return replay.payload.result;
      }
    }
    if (expectedRevision !== undefined && (
      expectedRevision > Number(current.revision) ||
      Object.keys(changes).some(key => Number(current.field_revisions?.[controlColumns[key]] || 1) > expectedRevision)
    )) {
      throw new HttpError(409, "所选控制项已更新，请读取最新值后重新确认。", { code: "MEDIA_RETRIEVAL_CONTROLS_CONFLICT" });
    }
    const requested = (key, fallback) =>
      Object.hasOwn(input || {}, key) && input[key] !== undefined ? input[key] : fallback;
    const nullableLimit = (key, currentValue) => {
      const value = requested(key, currentValue);
      return value === null ? null : Math.min(Number.MAX_SAFE_INTEGER, toNonNegativeInteger(value));
    };
    const allowed = {
      agentEnabled: Boolean(requested("agentEnabled", current.agent_enabled)),
      providerCallsEnabled: Boolean(requested("providerCallsEnabled", current.provider_calls_enabled)),
      indexRequestsEnabled: Boolean(requested("indexRequestsEnabled", current.index_requests_enabled)),
      userDailyRequestLimit: nullableLimit("userDailyRequestLimit", current.user_daily_request_limit),
      userMonthlyBudgetFen: nullableLimit("userMonthlyBudgetFen", current.user_monthly_budget_fen),
      globalDailyBudgetFen: nullableLimit("globalDailyBudgetFen", current.global_daily_budget_fen),
      captionReserveFen: Math.min(Number.MAX_SAFE_INTEGER, toNonNegativeInteger(requested("captionReserveFen", current.caption_reserve_fen))),
      embeddingReserveFen: Math.min(Number.MAX_SAFE_INTEGER, toNonNegativeInteger(requested("embeddingReserveFen", current.embedding_reserve_fen))),
      lifecycle: lifecycleValues.has(requested("lifecycle", current.lifecycle))
        ? requested("lifecycle", current.lifecycle)
        : "draft",
    };
    if (allowed.providerCallsEnabled && (
      allowed.globalDailyBudgetFen === 0 || allowed.userDailyRequestLimit === 0 ||
      allowed.userMonthlyBudgetFen === 0 || !allowed.captionReserveFen || !allowed.embeddingReserveFen
    )) {
      throw new HttpError(400, "开启供应商调用需要正数预留，以及非零或不限的请求与预算上限。", { code: "MEDIA_RETRIEVAL_CONTROLS_INVALID" });
    }
    const rows = await connection.query(
      `UPDATE media_retrieval_operator_controls
      SET agent_enabled = ?,
          provider_calls_enabled = ?,
          index_requests_enabled = ?,
          user_daily_request_limit = ?,
          user_monthly_budget_fen = ?,
          global_daily_budget_fen = ?,
          caption_reserve_fen = ?,
          embedding_reserve_fen = ?,
          lifecycle = ?
      WHERE id = TRUE
      RETURNING *`,
      [
        allowed.agentEnabled,
        allowed.providerCallsEnabled,
        allowed.indexRequestsEnabled,
        allowed.userDailyRequestLimit,
        allowed.userMonthlyBudgetFen,
        allowed.globalDailyBudgetFen,
        allowed.captionReserveFen,
        allowed.embeddingReserveFen,
        allowed.lifecycle,
      ],
    );
    if (!rows[0]) throw new MediaRetrievalRepositoryError("retrieval_repository_write_failed");
    if (audit) {
      await connection.query(
        `INSERT INTO usage_events
          (id, user_id, event_type, target_type, target_id, payload, ip_hash, user_agent)
        VALUES (?, ?, 'admin.media_retrieval.controls', 'agent', 'media-retrieval', ?, ?, ?)`,
        [idFactory(), audit.userId, JSON.stringify({
          ...audit.payload,
          idempotencyKey: audit.idempotencyKey,
          intent,
          revision: rows[0].revision,
          result: rows[0],
        }), audit.ipHash || null, audit.userAgent || ""],
      );
    }
    return rows[0];
    });

  return {
    getMediaRetrievalStatusForUser,
    reserveProviderBudget,
    settleProviderBudget,
    runMediaRetrievalRetentionSweep,
    getMediaRetrievalAdminOverview,
    listMediaRetrievalAdminRuns,
    updateMediaRetrievalOperatorControls,
  };
}
