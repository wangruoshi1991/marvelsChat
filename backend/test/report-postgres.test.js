import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closeDatabase, query } from "../src/db.js";
import { mirrorDirectMessageToPeer } from "../src/message-repository.js";
import { addMessageToThreadOnce, ensureFriendThreadForUser } from "../src/message-repository.js";
import { submitReport } from "../src/report-repository.js";
import { acceptFriendRequest, createFriendRequest } from "../src/social-repository.js";

test("reports require an eligible target and preserve one original category per reporter and target", {
  skip: process.env.RUN_SOCIAL_FRIEND_REQUEST_POSTGRES !== "1",
}, async t => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const ids = Array.from({ length: 3 }, () => randomUUID());
  const [authorUserId, readerUserId, outsiderUserId] = ids;
  t.after(async () => {
    await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [ids]);
    await closeDatabase();
  });
  for (const [index, id] of ids.entries()) {
    await query("INSERT INTO users (id,email,password_hash,display_name,ai_id) VALUES (?,?,'test',?,?)",
      [id, `${id}@social.example.invalid`, `Report Test ${index}`, String(933000000000 + index)]);
    await query("INSERT INTO user_profiles (user_id,nickname,avatar_text) VALUES (?,?,'妙')", [id, `Report Test ${index}`]);
  }
  await assert.rejects(submitReport({ reporterUserId: authorUserId, targetType: "user",
    targetId: authorUserId, reason: "spam" }), { status: 404 });
  const accountReport = { reporterUserId: readerUserId, targetType: "user",
    targetId: authorUserId, reason: "spam" };
  assert.deepEqual(await submitReport(accountReport), { ok: true });
  assert.deepEqual(await submitReport({ ...accountReport, reason: "other" }), { ok: true });

  const request = await createFriendRequest({ requesterUserId: authorUserId, targetUserId: readerUserId });
  await acceptFriendRequest({ requestId: request.id, targetUserId: readerUserId });
  const { thread } = await ensureFriendThreadForUser(authorUserId, readerUserId);
  const clientMessageId = randomUUID();
  const original = await addMessageToThreadOnce({
    userId: authorUserId, threadId: thread.id, senderType: "user", senderName: "Report Test 0",
    content: "Test message", metadata: { source: "app" }, clientMessageId,
  });
  const mirror = await mirrorDirectMessageToPeer({
    thread, senderUser: { id: authorUserId, displayName: "Report Test 0" },
    content: "Test message", clientMessageId,
  });
  const messageReport = { reporterUserId: readerUserId, targetType: "message",
    targetId: mirror.message.id, reason: "harassment" };
  await assert.rejects(submitReport({ ...messageReport, reporterUserId: outsiderUserId }), { status: 404 });
  await assert.rejects(submitReport({ ...messageReport, reporterUserId: authorUserId,
    targetId: original.message.id }), { status: 404 });
  assert.deepEqual(await submitReport(messageReport), { ok: true });
  const rows = await query(`SELECT target_type, target_id, reported_user_id, reason
    FROM abuse_reports WHERE reporter_user_id = ? ORDER BY target_type`, [readerUserId]);
  assert.deepEqual(rows, [
    { target_type: "message", target_id: mirror.message.id, reported_user_id: authorUserId, reason: "harassment" },
    { target_type: "user", target_id: authorUserId, reported_user_id: authorUserId, reason: "spam" },
  ]);
});
