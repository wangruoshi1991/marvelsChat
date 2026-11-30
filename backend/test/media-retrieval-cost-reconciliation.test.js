import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";
import { createConnectionAdapter } from "../src/db.js";
import { applyPendingMigrations } from "../src/migration-ledger.js";
import { loadMigrationFiles } from "../src/migration-files.js";
import { createMediaRetrievalRepository } from "../src/media-retrieval-repository.js";
import { createMediaRetrievalClipRepository } from "../src/media-retrieval-clip-repository.js";
import { classifyLegacyRetrievalCost, createMediaRetrievalCostReconciler } from "../src/media-retrieval-cost-reconciliation.js";

const digest = value => createHash("sha256").update(value).digest("hex");
const oldSearch = { run_type: "media-search", search_kind: "all", search_operation: "search" };

test("manual cost reconciliation recognizes only unambiguously legacy operations", () => {
  for (const kind of ["image", "video"]) {
    assert.equal(classifyLegacyRetrievalCost({ job_id: randomUUID(), run_type: "media-index",
      job_type: "index", job_status: "failed", asset_kind: kind, operation: "image-description" }), `${kind}-index`);
  }
  assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, operation: "query-parse" }), "legacy-search");
  assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, operation: "query-rerank", search_method: "b7-product-baseline" }), "legacy-search");
  assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, search_method: "chinese-clip-mixed-v1", operation: "query-embedding" }), "legacy-mixed-video-embedding");
  for (const method of ["chinese-clip-image-v1", "chinese-clip-video-v1", "owned-media-metadata-v1"]) {
    assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, search_method: method, operation: "query-parse" }), null);
  }
  for (const operation of ["query-parse", "query-rerank"]) {
    assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, search_method: "chinese-clip-mixed-v1", operation }), null);
  }
  assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, search_method: "chinese-clip-mixed-v1", legacy_video: "false", operation: "query-embedding" }), null);
  assert.equal(classifyLegacyRetrievalCost({ ...oldSearch, search_operation: "search-metadata", operation: "query-parse" }), null);
});

const databaseUrl = process.env.MEDIA_RETRIEVAL_COST_RECONCILIATION_DATABASE_URL || "";
const enabled = process.env.RUN_MEDIA_RETRIEVAL_COST_RECONCILIATION_POSTGRES === "1";

test("legacy indexes purge after work ends and unresolved costs remain reconcilable in PostgreSQL", {
  skip: !enabled && "RUN_MEDIA_RETRIEVAL_COST_RECONCILIATION_POSTGRES=1 requires an empty loopback *_migration_test database",
  timeout: 180_000,
}, async t => {
  const url = new URL(databaseUrl);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.match(url.pathname, /_migration_test$/);
  const pool = new pg.Pool({ connectionString: databaseUrl });
  t.after(async () => pool.end());
  const query = (sql, params = []) => createConnectionAdapter(pool).query(sql, params);
  const transaction = async work => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(createConnectionAdapter(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
  const migrationClient = await pool.connect();
  const migrations = (await loadMigrationFiles()).filter(item => item.filename < "091");
  try {
    const [{ count }] = await createConnectionAdapter(migrationClient).query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'");
    assert.equal(count, 0);
    await applyPendingMigrations({ client: migrationClient, migrations: migrations.filter(item => item.filename < "090") });
  } finally {
    migrationClient.release();
  }

  const owner = randomUUID();
  const otherOwner = randomUUID();
  const operator = randomUUID();
  for (const [index, id] of [owner, otherOwner, operator].entries()) {
    await query(`INSERT INTO users(id,email,password_hash,display_name,ai_id,role,admin_permissions)
      VALUES (?, ?, 'fixture', ?, ?, ?, ?::jsonb)`,
    [id, `${id}@example.invalid`, `Reconciliation fixture ${index}`, `94200000000${index}`,
      id === operator ? "admin" : "user", id === operator ? '["agents:manage"]' : "[]"]);
  }

  async function insertCost({
    userId = owner, kind = null, operation = "query-parse", method = null, amount = 11,
    createdAt = "2020-08-05T23:59:59.123456Z", lifecycle = "failed",
    jobStatus = "failed", disposition = "unknown", includeGlobal = true,
    legacyVideo = undefined, searchOperation = "search",
  } = {}) {
    const runId = randomUUID();
    const ledgerId = randomUUID();
    const assetId = kind && randomUUID();
    const jobId = kind && randomUUID();
    const summary = kind ? { operation: "upload" } : {
      kind: "all", operation: searchOperation, ...(method ? { method } : {}),
      ...(legacyVideo === undefined ? {} : { legacyVideo }),
    };
    await query(`INSERT INTO agent_runs (id,user_id,agent_id,status,provider,run_type,lifecycle_status,input_summary,created_at,finished_at)
      VALUES (?, ?, 'media-retrieval', ?, 'local', ?, ?, ?::jsonb, ?::timestamptz,
        CASE WHEN ? = 'running' THEN NULL ELSE ?::timestamptz END)`,
    [runId, userId, lifecycle === "running" ? "pending" : "error", kind ? "media-index" : "media-search",
      lifecycle, JSON.stringify(summary), createdAt, lifecycle, createdAt]);
    if (kind) {
      await query(`INSERT INTO station_media_assets (id,user_id,kind,storage_provider,storage_key,status)
          VALUES (?, ?, ?, 'test', 'fixture/opaque', 'uploaded')`, [assetId, userId, kind]);
      await query(`INSERT INTO media_retrieval_jobs (id,user_id,agent_run_id,media_asset_id,job_type,status,content_fingerprint,created_at,finished_at)
        VALUES (?, ?, ?, ?, 'index', ?, ?, ?::timestamptz, ?::timestamptz)`,
      [jobId, userId, runId, assetId, jobStatus, digest(jobId), createdAt, createdAt]);
    }
    await query(`INSERT INTO agent_run_events (id,agent_run_id,user_id,sequence,lifecycle_status,event_type,delivery_key,created_at)
      VALUES (?, ?, ?, 1, ?, 'fixture', ?, ?::timestamptz)`, [randomUUID(), runId, userId, lifecycle, digest(runId), createdAt]);
    await query(`INSERT INTO usage_events (id,user_id,event_type,target_type,target_id,payload,created_at)
      VALUES (?, ?, 'media_retrieval.provider.failed', 'agent_run', ?, '{}'::jsonb, ?::timestamptz)`,
    [randomUUID(), userId, runId, createdAt]);
    await query(`INSERT INTO media_retrieval_cost_ledger (id,user_id,agent_run_id,job_id,operation,disposition,amount_fen,created_at,settled_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz)`,
    [ledgerId, userId, runId, jobId, operation, disposition, amount, createdAt, createdAt]);
    for (const scope of includeGlobal ? ["user", "global"] : ["user"]) {
      const conflict = scope === "user" ? "(utc_day,user_id) WHERE scope='user'" : "(utc_day) WHERE scope='global'";
      await query(`INSERT INTO media_retrieval_cost_daily_rollups (utc_day,scope,user_id,action_count,unknown_fen)
        VALUES ((?::timestamptz AT TIME ZONE 'UTC')::date, ?, ?, 1, ?)
        ON CONFLICT ${conflict} DO UPDATE SET
        unknown_fen = media_retrieval_cost_daily_rollups.unknown_fen + EXCLUDED.unknown_fen,
        action_count = media_retrieval_cost_daily_rollups.action_count + 1`,
      [createdAt, scope, scope === "user" ? userId : null, amount]);
    }
    return { ledgerId, runId, jobId, assetId, userId, createdAt };
  }

  const image = await insertCost({ kind: "image", operation: "image-description" });
  await query(`INSERT INTO media_retrieval_segments
    (id,user_id,media_asset_id,agent_run_id,job_id,segment_index,source_kind,descriptor,processing_version,state,content_fingerprint)
    VALUES (?,?,?,?,?,0,'image','{}'::jsonb,'fixture','superseded',?)`,
    [randomUUID(), owner, image.assetId, image.runId, image.jobId, digest(image.assetId)]);
  const video = await insertCost({ kind: "video", operation: "image-embedding", amount: 5 });
  const upgrade = await pool.connect();
  try {
    const first = await applyPendingMigrations({ client: upgrade, migrations });
    assert.ok(first.applied.some(filename => filename.startsWith("090_")));
    const repeated = await applyPendingMigrations({ client: upgrade, migrations });
    assert.equal(repeated.applied.length, 0);
  } finally {
    upgrade.release();
  }

  const repository = createMediaRetrievalRepository({ query, withTransaction: transaction });
  const clipRepository = createMediaRetrievalClipRepository({ query, withTransaction: transaction,
    modelRevision: "cost-fixture", legacyRepository: repository });
  const reconcile = createMediaRetrievalCostReconciler({ withTransaction: transaction });
  const confirmation = (cost, options = {}) => ({
    userId: cost.userId, ledgerId: cost.ledgerId, operatorId: operator,
    ticketReference: "TICKET-12345", evidenceSha256: digest("fixture statement"),
    matchSha256: digest(cost.ledgerId), result: "charged", amountFen: 4, confirmedBillMatch: true,
    ...options,
  });
  const readLedger = async cost => (await query("SELECT disposition, amount_fen FROM media_retrieval_cost_ledger WHERE id = ?", [cost.ledgerId]))[0];
  const totals = async cost => (await query(`SELECT scope,action_count,reserved_fen,estimated_fen,unknown_fen
    FROM media_retrieval_cost_daily_rollups WHERE utc_day = (?::timestamptz AT TIME ZONE 'UTC')::date
      AND (scope = 'global' OR user_id = ?) ORDER BY scope`, [cost.createdAt, cost.userId]))
    .map(row => [row.scope, row.action_count, Number(row.reserved_fen), Number(row.estimated_fen), Number(row.unknown_fen)]);

  await repository.runMediaRetrievalRetentionSweep({ now: new Date() });
  assert.deepEqual(await readLedger(image), { disposition: "unknown", amount_fen: "11" });
  assert.deepEqual(await readLedger(video), { disposition: "unknown", amount_fen: "5" });
  for (const cost of [image, video]) {
    for (const [table, id] of [["agent_runs", cost.runId], ["media_retrieval_jobs", cost.jobId]]) {
      assert.equal((await query(`SELECT count(*)::int AS count FROM ${table} WHERE id = ?`, [id]))[0].count, 1);
    }
    assert.equal((await query("SELECT count(*)::int AS count FROM agent_run_events WHERE agent_run_id = ?", [cost.runId]))[0].count, 1);
    assert.equal((await query("SELECT count(*)::int AS count FROM usage_events WHERE target_id = ?", [cost.runId]))[0].count, 1);
  }
  assert.deepEqual(await totals(image), [["global", 2, 0, 0, 16], ["user", 2, 0, 0, 16]]);
  await query(`INSERT INTO media_retrieval_profiles (user_id, index_state, consent_version, consent_granted_at)
    VALUES (?, 'enabled', 'media-retrieval-consent-v1', clock_timestamp())`, [owner]);
  await query(`INSERT INTO media_retrieval_clip_accounts (user_id, model_revision, state)
    VALUES (?, 'cost-fixture', 'active')`, [owner]);
  await query(`INSERT INTO media_retrieval_clip_images
    (user_id, media_asset_id, model_revision, index_epoch, content_revision_at, state, embedding)
    SELECT a.user_id, a.id, 'cost-fixture', p.index_epoch, a.content_revision_at, 'ready', ?::vector
    FROM station_media_assets a JOIN media_retrieval_profiles p ON p.user_id=a.user_id WHERE a.id=?`,
    [JSON.stringify([1, ...Array(511).fill(0)]), image.assetId]);

  await query(`INSERT INTO media_retrieval_segment_staging
    (id,user_id,agent_run_id,job_id,media_asset_id,profile_epoch,segment_index,source_kind,descriptor,
     embedding,processing_version,content_fingerprint)
    VALUES (?,?,?,?,?,1,0,'image','{}'::jsonb,?::vector,'fixture',?)`,
    [randomUUID(), owner, image.runId, image.jobId, image.assetId,
      JSON.stringify([1, ...Array(1023).fill(0)]), digest(image.assetId)]);
  const cleanupId = randomUUID();
  await query(`INSERT INTO media_retrieval_temporary_cleanup_tasks (id,user_id,object_key)
    VALUES (?,?,?)`, [cleanupId, owner, `users/${owner}/media-retrieval-tmp/fixture`]);
  const reserved = await insertCost({ disposition: "reserved", createdAt: "2024-09-05T10:00:00Z" });
  const notFinalized = await insertCost({ lifecycle: "queued", createdAt: "2024-09-06T10:00:00Z" });
  const noRunJob = randomUUID();
  await query(`INSERT INTO media_retrieval_jobs (id,user_id,media_asset_id,job_type,status,content_fingerprint)
    VALUES (?,?,?,'index','running',?)`, [noRunJob,owner,image.assetId,digest(noRunJob)]);
  assert.equal((await clipRepository.quiesceLegacyImages({ userId: owner })).state, "quiescing");
  const blocked = await clipRepository.purgeLegacyImages({ userId: owner });
  assert.equal(blocked.state, "quiescing");
  assert.equal(blocked.reservedCalls, 1);
  assert.equal(blocked.unknownCalls, 2);
  assert.equal(blocked.unfinalizedUnknownCalls, 1);
  assert.equal(blocked.runningSearches, 1);
  assert.equal(blocked.runningJobs, 1);
  assert.equal(blocked.pendingCleanup, 1);
  assert.equal(blocked.purgedReady, 0);
  assert.equal(blocked.purgedStaging, 0);
  assert.equal((await query("SELECT count(*)::int AS count FROM media_retrieval_segments WHERE user_id=?", [owner]))[0].count, 1);

  await query("UPDATE media_retrieval_jobs SET status='failed' WHERE id=?", [noRunJob]);
  await query("DELETE FROM media_retrieval_cost_ledger WHERE id = ?", [reserved.ledgerId]);
  await query("DELETE FROM agent_runs WHERE id = ?", [reserved.runId]);
  await query("UPDATE agent_runs SET lifecycle_status='failed' WHERE id=?", [notFinalized.runId]);
  const waitingForCleanup = await clipRepository.purgeLegacyImages({ userId: owner });
  assert.equal(waitingForCleanup.state, "quiescing");
  assert.equal(waitingForCleanup.pendingCleanup, 1);
  await query(`UPDATE media_retrieval_temporary_cleanup_tasks
    SET status='completed', completed_at=clock_timestamp() WHERE id=?`, [cleanupId]);
  const preserved = await readLedger(notFinalized);
  const purged = await clipRepository.purgeLegacyImages({ userId: owner });
  assert.equal(purged.state, "purged");
  assert.equal(purged.purgedReady, 1);
  assert.equal(purged.purgedStaging, 1);
  assert.equal(purged.unknownCalls, 2);
  assert.equal(purged.unfinalizedUnknownCalls, 0);
  assert.equal((await clipRepository.purgeLegacyImages({ userId: owner })).purgedReady, 0);
  assert.deepEqual(await readLedger(notFinalized), preserved);
  assert.deepEqual(await readLedger(image), { disposition: "unknown", amount_fen: "11" });
  assert.equal((await query("SELECT count(*)::int AS count FROM agent_run_events WHERE agent_run_id=?",
    [image.runId]))[0].count, 1);
  assert.equal((await query("SELECT count(*)::int AS count FROM usage_events WHERE target_id=?",
    [image.runId]))[0].count, 1);
  assert.deepEqual(await totals(image), [["global", 2, 0, 0, 16], ["user", 2, 0, 0, 16]]);
  for (const [table, id] of [["agent_runs", image.runId], ["media_retrieval_jobs", image.jobId],
    ["station_media_assets", image.assetId]]) {
    assert.equal((await query(`SELECT count(*)::int AS count FROM ${table} WHERE id=?`, [id]))[0].count, 1);
  }
  assert.equal((await query(`SELECT count(*)::int AS count FROM media_retrieval_clip_images
    WHERE user_id=? AND media_asset_id=? AND state='ready'`, [owner, image.assetId]))[0].count, 1);
  assert.equal((await query("SELECT count(*)::int AS count FROM media_retrieval_segments WHERE user_id=?", [owner]))[0].count, 0);
  await assert.rejects(query("UPDATE media_retrieval_cost_ledger SET disposition = 'released', amount_fen = 0 WHERE id = ?", [image.ledgerId]), { code: "23514" });
  await assert.rejects(reconcile(confirmation(image, { userId: otherOwner })), { code: "ledger_not_found" });
  await assert.rejects(reconcile(confirmation(image, { operatorId: owner })), { code: "operator_not_authorized" });
  await assert.rejects(reconcile(confirmation(image, { confirmedBillMatch: false })), { code: "invalid_confirmation" });
  await assert.rejects(reconcile(confirmation(image, { result: "uncharged" })), { code: "invalid_confirmation" });

  const receipts = await Promise.all([reconcile(confirmation(image)), reconcile(confirmation(image))]);
  assert.equal(receipts.filter(item => item.replayed).length, 1);
  assert.equal(receipts[0].auditId, receipts[1].auditId);
  assert.equal(receipts[0].verificationSource, "manual-provider-bill");
  assert.deepEqual(await readLedger(image), { disposition: "estimated", amount_fen: "4" });
  assert.deepEqual(await totals(image), [["global", 2, 0, 4, 5], ["user", 2, 0, 4, 5]]);
  assert.equal((await clipRepository.getLegacyImageRetirementState({ userId: owner, includeDetails: true })).unsettledCalls, 1);
  await assert.rejects(reconcile(confirmation(image, { amountFen: 5 })), { code: "confirmation_conflict" });
  await assert.rejects(reconcile(confirmation(video, { matchSha256: digest(image.ledgerId) })), { code: "invoice_match_reused" });
  await assert.rejects(query("UPDATE media_retrieval_cost_ledger SET amount_fen = 3 WHERE id = ?", [image.ledgerId]), { code: "23514" });
  await assert.rejects(query("UPDATE media_retrieval_cost_reconciliations SET ticket_reference = 'TICKET-CHANGED' WHERE ledger_id = ?", [image.ledgerId]), { code: "23514" });

  const released = await reconcile(confirmation(video, { result: "uncharged", amountFen: 0 }));
  assert.equal(released.legacyClass, "video-index");
  assert.deepEqual(await readLedger(video), { disposition: "released", amount_fen: "0" });
  assert.deepEqual(await totals(image), [["global", 2, 0, 4, 0], ["user", 2, 0, 4, 0]]);

  await repository.runMediaRetrievalRetentionSweep({ now: new Date() });
  assert.equal(await readLedger(image), undefined);
  assert.equal((await reconcile(confirmation(image))).replayed, true);
  assert.equal((await query("SELECT count(*)::int AS count FROM media_retrieval_cost_reconciliations"))[0].count, 2);

  const oldQuery = await insertCost({ operation: "query-rerank", method: "b7-product-baseline", createdAt: "2024-09-02T10:00:00Z" });
  const mixedQuery = await insertCost({ operation: "query-embedding", method: "chinese-clip-mixed-v1", createdAt: "2024-09-02T10:00:00Z" });
  assert.equal((await reconcile(confirmation(oldQuery))).legacyClass, "legacy-search");
  assert.equal((await reconcile(confirmation(mixedQuery))).legacyClass, "legacy-mixed-video-embedding");
  for (const fixture of [
    { operation: "query-rerank", method: "chinese-clip-mixed-v1" },
    { operation: "query-parse", method: "chinese-clip-mixed-v1" },
    { operation: "query-parse", method: "chinese-clip-image-v1" },
    { operation: "query-parse", method: "chinese-clip-video-v1" },
    { operation: "query-parse", lifecycle: "running" },
    { operation: "query-parse", disposition: "reserved", userId: otherOwner },
  ]) {
    const cost = await insertCost({ ...fixture, createdAt: "2024-09-02T10:00:00Z" });
    await assert.rejects(reconcile(confirmation(cost)), { code: "ledger_not_eligible" });
  }

  const inconsistent = await insertCost({ createdAt: "2024-09-03T10:00:00Z", includeGlobal: false });
  const before = await totals(inconsistent);
  await assert.rejects(reconcile(confirmation(inconsistent)), { code: "rollup_inconsistent" });
  assert.deepEqual(await totals(inconsistent), before);
  assert.deepEqual(await readLedger(inconsistent), { disposition: "unknown", amount_fen: "11" });

  const rollback = await insertCost({ createdAt: "2024-09-04T10:00:00Z" });
  const beforeRollback = await totals(rollback);
  const broken = createMediaRetrievalCostReconciler({ withTransaction: work => transaction(connection => work({
    query: (sql, params) => sql.includes("INSERT INTO media_retrieval_cost_reconciliations")
      ? connection.query("SELECT 1 / 0") : connection.query(sql, params),
  })) });
  await assert.rejects(broken(confirmation(rollback)), { code: "22012" });
  assert.deepEqual(await totals(rollback), beforeRollback);
  assert.deepEqual(await readLedger(rollback), { disposition: "unknown", amount_fen: "11" });
  assert.equal((await query("SELECT count(*)::int AS count FROM media_retrieval_cost_reconciliations WHERE ledger_id = ?", [rollback.ledgerId]))[0].count, 0);
});
