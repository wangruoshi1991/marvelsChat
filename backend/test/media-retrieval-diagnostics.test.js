import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const { createMediaRetrievalDiagnostics } = await import("../src/media-retrieval-diagnostics.js");
const { projectMediaRetrievalDiagnostic } = await import("../src/media-retrieval-errors.js");
const { registerEventRoutes } = await import("../src/routes/event-routes.js");

const runId = "22222222-2222-4222-8222-222222222222";
const assertPrivate = (value) => {
  assert.doesNotMatch(JSON.stringify(value), /private-|workspace\.example|signed\.example/);
};

test("admin history reads re-project every provider diagnostic and discard invalid records", async () => {
  const calls = [];
  const unsafe = { operation: "image-description", stage: "descriptor-validation", httpStatus: 200,
    schemaPaths: ["summary", "private-property"], providerCode: "private-provider-code", body: "private-caption" };
  const diagnostics = createMediaRetrievalDiagnostics({
    queryFn: async (sql, values) => {
      calls.push({ sql, values });
      return [
        { agent_run_id: runId, payload: { ...unsafe, failureCode: "retrieval_policy_unverifiable" }, created_at: "2026-09-16T00:00:00Z" },
        { agent_run_id: runId, payload: { stage: "private-stage" }, created_at: "2026-09-16T00:00:00Z" },
      ];
    },
  });
  const rows = await diagnostics.list();
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].schemaPaths, ["summary"]);
  assertPrivate(rows);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /INTERVAL '30 days'/);
  assert.deepEqual(calls[0].values, ['media_retrieval.provider.failed']);
  assert.equal(projectMediaRetrievalDiagnostic({ ...unsafe, operation: "private-operation" }), null);
});

test("client analytics cannot forge provider diagnostic audit events", async () => {
  let handler;
  registerEventRoutes({ post: (_path, ...handlers) => { handler = handlers.at(-1); } }, {
    authenticate: () => {}, asyncHandler: (value) => value,
  });
  await assert.rejects(() => handler({
    body: { eventType: "  media_retrieval.provider.failed  ", payload: { operation: "image-description", stage: "timeout" } },
  }, {}), (error) => error.status === 400);
});
