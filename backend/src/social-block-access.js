import { HttpError } from "./http-error.js";

// Both SQL arguments are trusted column expressions supplied by repository callers.
export function noBlockBetweenSql(leftUser, rightUser) {
  return `NOT EXISTS (
    SELECT 1 FROM user_blocks blocker
    WHERE (blocker.blocker_user_id = (${leftUser})::bpchar AND blocker.blocked_user_id = (${rightUser})::bpchar)
       OR (blocker.blocker_user_id = (${rightUser})::bpchar AND blocker.blocked_user_id = (${leftUser})::bpchar)
  )`;
}

export const visibleChatThreadSql = (thread) =>
  `(${thread}.peer_user_id IS NULL OR ${noBlockBetweenSql(`${thread}.user_id`, `${thread}.peer_user_id`)})`;

export const visibleChatMessageSql = (message) =>
  noBlockBetweenSql(`${message}.user_id`, `${message}.metadata ->> 'senderUserId'`);

export const blockedChatReplySql = (message) => `EXISTS (
  SELECT 1 FROM chat_messages quoted
  WHERE quoted.id = (${message}.metadata -> 'replyTo' ->> 'messageId')::bpchar
    AND quoted.thread_id = ${message}.thread_id
    AND quoted.user_id = ${message}.user_id
    AND NOT (${visibleChatMessageSql("quoted")})
) AS blocked_reply`;

export async function lockSocialVisibility(connection, userIds, shared = false) {
  // Writers lock both accounts in the same order; a group send holds a shared
  // lock for its sender through the recipient copies' commit.
  for (const userId of [...userIds].sort()) {
    await connection.query(
      `SELECT ${shared ? "pg_advisory_xact_lock_shared" : "pg_advisory_xact_lock"}(hashtextextended(?, 0))`,
      [`social-visibility:${userId}`],
    );
  }
}

export async function assertNoBlockBetween(runQuery, userId, targetUserId) {
  const [{ allowed }] = await runQuery(
    `SELECT ${noBlockBetweenSql("viewer.id", "viewer.target_id")} AS allowed
     FROM (SELECT ?::bpchar AS id, ?::bpchar AS target_id) viewer`,
    [userId, targetUserId],
  );
  if (!allowed) throw new HttpError(404, "用户不可用。", { code: "SOCIAL_USER_UNAVAILABLE" });
}
