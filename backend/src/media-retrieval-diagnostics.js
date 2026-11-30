import { query } from "./db.js";
import { projectMediaRetrievalDiagnostic } from "./media-retrieval-errors.js";
import { MEDIA_RETRIEVAL_ERROR_CONTRACTS } from "../../shared/media-retrieval-public-contract.js";

export const MEDIA_RETRIEVAL_DIAGNOSTIC_EVENT = "media_retrieval.provider.failed";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createMediaRetrievalDiagnostics({ queryFn = query } = {}) {
  return {
    async list() {
      const rows = await queryFn(
        `SELECT id, target_id AS agent_run_id, payload, created_at
        FROM usage_events
        WHERE event_type = ? AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
        ORDER BY created_at DESC
        LIMIT 20`,
        [MEDIA_RETRIEVAL_DIAGNOSTIC_EVENT],
      );
      return rows.flatMap((row) => {
        const diagnostic = projectMediaRetrievalDiagnostic(row.payload);
        if (!diagnostic || !UUID_PATTERN.test(row.agent_run_id || "")) return [];
        return [{
          agentRunId: row.agent_run_id,
          failureCode: Object.hasOwn(MEDIA_RETRIEVAL_ERROR_CONTRACTS, row.payload?.failureCode)
            ? row.payload.failureCode : "retrieval_service_unavailable",
          ...diagnostic,
          createdAt: new Date(row.created_at).toISOString(),
        }];
      });
    },
  };
}
