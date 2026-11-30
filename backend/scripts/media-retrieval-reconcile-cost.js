import { parseArgs } from "node:util";
import { closeDatabase, withTransaction } from "../src/db.js";
import {
  createMediaRetrievalCostReconciler,
  MediaRetrievalCostReconciliationError,
} from "../src/media-retrieval-cost-reconciliation.js";

try {
  const { values, tokens } = parseArgs({ tokens: true, options: {
    "account": { type: "string" },
    "ledger": { type: "string" },
    "operator": { type: "string" },
    "ticket": { type: "string" },
    "evidence-sha256": { type: "string" },
    "match-sha256": { type: "string" },
    "result": { type: "string" },
    "amount-fen": { type: "string" },
    "confirm-bill-match": { type: "boolean" },
  } });
  if (new Set(tokens.map(token => token.name)).size !== tokens.length) {
    throw new MediaRetrievalCostReconciliationError("duplicate_option", "Each confirmation argument must be supplied once.");
  }
  const amount = values["amount-fen"] || "";
  if (!/^(0|[1-9][0-9]*)$/.test(amount)) {
    throw new MediaRetrievalCostReconciliationError("invalid_amount", "An exact amount in integer fen is required.");
  }
  const reconcile = createMediaRetrievalCostReconciler({ withTransaction });
  const receipt = await reconcile({
    userId: values.account,
    ledgerId: values.ledger,
    operatorId: values.operator,
    ticketReference: values.ticket,
    evidenceSha256: values["evidence-sha256"],
    matchSha256: values["match-sha256"],
    result: values.result,
    amountFen: Number(amount),
    confirmedBillMatch: values["confirm-bill-match"],
  });
  console.log(JSON.stringify(receipt));
} catch (error) {
  console.error(JSON.stringify({
    code: error instanceof MediaRetrievalCostReconciliationError ? error.code : "reconciliation_failed",
    message: error instanceof MediaRetrievalCostReconciliationError
      ? error.message : "Manual reconciliation was not confirmed. Review the account, audit and database before repeating.",
  }));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
