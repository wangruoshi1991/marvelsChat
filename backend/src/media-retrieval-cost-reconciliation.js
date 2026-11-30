import { randomUUID } from "node:crypto";
import { z } from "zod";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const confirmationSchema = z.object({
  userId: z.string().uuid(),
  ledgerId: z.string().uuid(),
  operatorId: z.string().uuid(),
  ticketReference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/),
  evidenceSha256: digest,
  matchSha256: digest,
  result: z.enum(["charged", "uncharged"]),
  amountFen: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  confirmedBillMatch: z.literal(true),
}).strict().refine(input => input.result === "charged" ? input.amountFen > 0 : input.amountFen === 0);

const terminalStates = new Set(["succeeded", "failed", "cancelled", "blocked"]);
const indexOperations = new Set(["image-description", "image-embedding"]);
const searchOperations = new Set(["query-parse", "query-embedding", "query-rerank"]);

export class MediaRetrievalCostReconciliationError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const fail = (code, message) => { throw new MediaRetrievalCostReconciliationError(code, message); };

// Serialize manual reconciliation with the retention sweep on all application
// processes. Ordinary reservations/settlements retain their existing row locks.
export const lockMediaRetrievalCostReconciliation = connection => connection.query(
  "SELECT pg_advisory_xact_lock(hashtextextended('media-retrieval-manual-cost-reconciliation', 0))",
);

export function classifyLegacyRetrievalCost(row) {
  if (row.job_id) {
    if (!["media-index", "media-reindex"].includes(row.run_type)
        || row.job_type !== "index" || !terminalStates.has(row.job_status)
        || !indexOperations.has(row.operation) || !["image", "video"].includes(row.asset_kind)) return null;
    return row.asset_kind === "image" ? "image-index" : "video-index";
  }
  if (row.run_type !== "media-search" || !searchOperations.has(row.operation)
      || ![null, undefined, "search"].includes(row.search_operation)
      || ![null, undefined, "all", "image", "video"].includes(row.search_kind)) return null;
  if (row.search_method == null || row.search_method === "b7-product-baseline") return "legacy-search";
  // Mixed CLIP always parses with CLIP. Visual reranks can be either provider
  // and the historical ledger has no provider identity. Only remote query
  // embedding unambiguously belongs to the legacy video branch.
  if (row.search_method === "chinese-clip-mixed-v1" && row.operation === "query-embedding"
      && row.search_kind !== "image" && row.search_kind !== "video"
      && [null, undefined, "true"].includes(row.legacy_video)) {
    return "legacy-mixed-video-embedding";
  }
  return null;
}

const publicReceipt = (audit, replayed) => ({
  auditId: audit.id,
  legacyClass: audit.legacy_class,
  operation: audit.operation,
  result: audit.result,
  originalAmountFen: String(audit.original_amount_fen),
  verifiedAmountFen: String(audit.verified_amount_fen),
  verificationSource: audit.verification_source,
  replayed,
});

function matchesRecordedAudit(audit, input) {
  return audit.user_id === input.userId && audit.operator_id === input.operatorId
    && audit.ticket_reference === input.ticketReference && audit.evidence_sha256 === input.evidenceSha256
    && audit.match_sha256 === input.matchSha256 && audit.result === input.result
    && String(audit.verified_amount_fen) === String(input.amountFen);
}

export function createMediaRetrievalCostReconciler({ withTransaction }) {
  if (typeof withTransaction !== "function") throw new TypeError("A reconciliation transaction is required.");
  return async rawInput => {
    const validated = confirmationSchema.safeParse(rawInput);
    if (!validated.success) fail("invalid_confirmation", "Explicit and complete invoice confirmation is required.");
    const input = validated.data;
    return withTransaction(async connection => {
      await lockMediaRetrievalCostReconciliation(connection);
      // Lock the subject and operator in deterministic order. The CLI must run
      // under controlled operations access, and the named app operator must
      // currently be an active administrator with the matching permission.
      const accounts = await connection.query(`SELECT id, role, status, admin_permissions FROM users
        WHERE id IN (?, ?) ORDER BY id FOR SHARE`, [input.userId, input.operatorId]);
      const operator = accounts.find(account => account.id === input.operatorId);
      if (!operator || operator.role !== "admin" || operator.status !== "active"
          || !Array.isArray(operator.admin_permissions)
          || !operator.admin_permissions.some(permission => permission === "agents:manage" || permission === "*")) {
        fail("operator_not_authorized", "An active authorized administrator is required.");
      }
      if (!accounts.some(account => account.id === input.userId)) fail("account_not_found", "Account was not found.");

      const [recorded] = await connection.query(
        "SELECT * FROM media_retrieval_cost_reconciliations WHERE ledger_id = ?", [input.ledgerId],
      );
      if (recorded) {
        if (!matchesRecordedAudit(recorded, input)) fail("confirmation_conflict", "The cost has a different recorded confirmation.");
        return publicReceipt(recorded, true);
      }

      const [row] = await connection.query(`SELECT ledger.*, run.run_type, run.lifecycle_status,
        run.input_summary ->> 'method' AS search_method, run.input_summary ->> 'kind' AS search_kind,
        run.input_summary ->> 'operation' AS search_operation, run.input_summary ->> 'legacyVideo' AS legacy_video,
        job.job_type, job.status AS job_status, asset.kind AS asset_kind
        FROM media_retrieval_cost_ledger ledger
        JOIN agent_runs run ON run.id = ledger.agent_run_id AND run.user_id = ledger.user_id
          AND run.agent_id = 'media-retrieval'
        LEFT JOIN media_retrieval_jobs job ON job.id = ledger.job_id AND job.user_id = ledger.user_id
          AND job.agent_run_id = ledger.agent_run_id
        LEFT JOIN station_media_assets asset ON asset.id = job.media_asset_id AND asset.user_id = job.user_id
        WHERE ledger.id = ? AND ledger.user_id = ? FOR UPDATE OF ledger`, [input.ledgerId, input.userId]);
      if (!row) fail("ledger_not_found", "The account's retrieval cost was not found.");
      const legacyClass = classifyLegacyRetrievalCost(row);
      if (row.disposition !== "unknown" || !row.settled_at || !terminalStates.has(row.lifecycle_status) || !legacyClass) {
        fail("ledger_not_eligible", "Only terminal, unambiguously legacy unknown costs can be confirmed.");
      }
      const [existingMatch] = await connection.query(
        "SELECT 1 FROM media_retrieval_cost_reconciliations WHERE match_sha256 = ?", [input.matchSha256],
      );
      if (existingMatch) fail("invoice_match_reused", "This exact invoice match has already been used.");

      const originalAmount = String(row.amount_fen);
      for (const scope of ["user", "global"]) {
        // Move the original reservation from unknown to its verified outcome;
        // action counts and other costs remain untouched. No approximate clamp.
        const scopeWhere = scope === "user" ? "scope = 'user' AND user_id = ?" : "scope = 'global' AND user_id IS NULL";
        const rollupParams = scope === "user" ? [input.userId] : [];
        const creditedAmount = input.result === "charged" ? input.amountFen : 0;
        const updated = await connection.query(`UPDATE media_retrieval_cost_daily_rollups
          SET unknown_fen = unknown_fen - ?::bigint, estimated_fen = estimated_fen + ?::bigint
          WHERE utc_day = (?::timestamptz AT TIME ZONE 'UTC')::date
            AND ${scopeWhere} AND unknown_fen >= ?::bigint RETURNING id`,
        [originalAmount, creditedAmount, row.created_at, ...rollupParams, originalAmount]);
        if (updated.length !== 1) fail("rollup_inconsistent", "Original UTC cost totals are missing or inconsistent.");
      }
      const [audit] = await connection.query(`INSERT INTO media_retrieval_cost_reconciliations
        (id, ledger_id, user_id, agent_run_id, job_id, operation, legacy_class, operator_id, database_role,
          ticket_reference, evidence_sha256, match_sha256, result, original_amount_fen, verified_amount_fen,
          ledger_created_at, unknown_at)
        SELECT ?, ledger.id, ledger.user_id, ledger.agent_run_id, ledger.job_id, ledger.operation, ?, ?, session_user,
          ?, ?, ?, ?, ledger.amount_fen, ?, ledger.created_at, ledger.settled_at
        FROM media_retrieval_cost_ledger ledger WHERE ledger.id = ? AND ledger.user_id = ? RETURNING *`, [
        randomUUID(), legacyClass, input.operatorId, input.ticketReference, input.evidenceSha256, input.matchSha256,
        input.result, input.amountFen, input.ledgerId, input.userId,
      ]);
      // SQL uses the exact timestamp in the audit record, preserving PG's
      // microseconds instead of round-tripping its timestamp through JS Date.
      const updated = await connection.query(`UPDATE media_retrieval_cost_ledger ledger
        SET disposition = ?, amount_fen = audit.verified_amount_fen, settled_at = audit.confirmed_at
        FROM media_retrieval_cost_reconciliations audit
        WHERE ledger.id = ? AND ledger.user_id = ? AND ledger.disposition = 'unknown' AND audit.ledger_id = ledger.id
        RETURNING ledger.id`, [input.result === "charged" ? "estimated" : "released", input.ledgerId, input.userId]);
      if (updated.length !== 1) fail("confirmation_conflict", "The unknown cost changed before confirmation.");
      return publicReceipt(audit, false);
    });
  };
}
