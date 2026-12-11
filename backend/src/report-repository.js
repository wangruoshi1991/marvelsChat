import { randomUUID } from "node:crypto";
import { withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { visibleChatMessageSql, visibleChatThreadSql } from "./social-block-access.js";

export function submitReport({ reporterUserId, targetType, targetId, reason }) {
  return withTransaction(async (connection) => {
    const [existing] = await connection.query(
      "SELECT id FROM abuse_reports WHERE reporter_user_id = ? AND target_type = ? AND target_id = ?",
      [reporterUserId, targetType, targetId],
    );
    if (existing) return { ok: true };

    const [target] = targetType === "user"
      ? await connection.query(
        "SELECT id FROM users WHERE id = ? AND id <> ? AND status = 'active'",
        [targetId, reporterUserId],
      )
      : await connection.query(
        `SELECT author.id
         FROM chat_messages message
         JOIN chat_threads thread ON thread.id = message.thread_id AND thread.user_id = message.user_id
         JOIN users author ON author.id = message.metadata ->> 'senderUserId'
         WHERE message.id = ? AND message.user_id = ?
           AND message.sender_type = 'user' AND author.id <> message.user_id
           AND thread.kind IN ('direct', 'group') AND thread.agent_id IS NULL
           AND ${visibleChatThreadSql("thread")} AND ${visibleChatMessageSql("message")}
           AND message.deleted_at IS NULL AND message.recalled_at IS NULL`,
        [targetId, reporterUserId],
      );
    if (!target) throw new HttpError(404, "举报对象不可用。", { code: "REPORT_TARGET_NOT_FOUND" });

    await connection.query(
      `INSERT INTO abuse_reports (id, reporter_user_id, reported_user_id, target_type, target_id, reason)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (reporter_user_id, target_type, target_id) DO NOTHING`,
      [randomUUID(), reporterUserId, target.id, targetType, targetId, reason],
    );
    return { ok: true };
  });
}
