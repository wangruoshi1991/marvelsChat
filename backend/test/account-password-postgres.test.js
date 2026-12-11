import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { accountService } from "../src/account-service.js";
import { getSessionUserFromToken, hashPassword, verifyPassword } from "../src/auth.js";
import { closeDatabase, query } from "../src/db.js";
import { createSessionForUser } from "../src/repositories.js";

test("password change revalidates credentials and revokes other sessions atomically", {
  skip: process.env.RUN_ACCOUNT_PASSWORD_POSTGRES !== "1" && "Requires an isolated loopback migration test database",
}, async t => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const userId = randomUUID();
  t.after(async () => {
    try { await query("DELETE FROM users WHERE id = ?", [userId]); }
    finally { await closeDatabase(); }
  });

  const currentPassword = "FixtureOld8";
  const newPassword = "FixtureNew8";
  const currentHash = await hashPassword(currentPassword);
  await query(`INSERT INTO users(id,email,password_hash,display_name,ai_id)
    VALUES (?, ?, ?, ?, '942000005731')`, [userId, `${userId}@example.invalid`, currentHash, userId]);
  const current = await createSessionForUser(userId);
  const other = await createSessionForUser(userId);
  const { sessionId } = await getSessionUserFromToken(current.token);
  const { sessionId: otherId } = await getSessionUserFromToken(other.token);
  const update = values => accountService.updatePassword({ userId, sessionId, currentPassword, newPassword, ...values });

  await assert.rejects(() => update({ currentPassword: "WrongFixture8" }), { status: 403 });
  assert.equal((await getSessionUserFromToken(other.token)).sessionId, otherId);
  const concurrent = await Promise.allSettled([update(), update({ newPassword: "FixtureConcurrent8" })]);
  assert.equal(concurrent.filter(result => result.status === "fulfilled").length, 1);
  const failure = concurrent.find(result => result.status === "rejected");
  assert.equal(failure.reason.status, 403);
  const [credential] = await query("SELECT password_hash FROM users WHERE id = ?", [userId]);
  const effectivePassword = concurrent[0].status === "fulfilled" ? newPassword : "FixtureConcurrent8";
  assert.equal(await verifyPassword(effectivePassword, credential.password_hash), true);
  assert.equal(await verifyPassword(currentPassword, credential.password_hash), false);
  assert.equal((await getSessionUserFromToken(current.token)).sessionId, sessionId);
  await assert.rejects(() => getSessionUserFromToken(other.token), { status: 401 });
  await assert.rejects(() => update({ sessionId: otherId, currentPassword: effectivePassword }), { status: 401 });
});
