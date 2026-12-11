import { query, withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { lockDirectConversation } from "./message-repository.js";
import { lockSocialVisibility } from "./social-block-access.js";
import { lockFriendPair } from "./social-repository.js";

export function setUserBlock({ userId, targetUserId, active }) {
  if (userId === targetUserId) throw new HttpError(400, "不能屏蔽自己。");
  return withTransaction(async (connection) => {
    await lockFriendPair(connection, userId, targetUserId);
    await lockDirectConversation(connection, userId, targetUserId);
    await connection.query(
      "SELECT id FROM users WHERE id = ANY(?::bpchar[]) ORDER BY id FOR NO KEY UPDATE",
      [[userId, targetUserId]],
    );
    await lockSocialVisibility(connection, [userId, targetUserId]);
    const rows = active
      ? await connection.query(
        `INSERT INTO user_blocks (blocker_user_id, blocked_user_id)
         SELECT ?, id FROM users WHERE id = ? AND status = 'active'
         ON CONFLICT DO NOTHING RETURNING blocked_user_id`,
        [userId, targetUserId],
      )
      : await connection.query(
        `DELETE FROM user_blocks WHERE blocker_user_id = ? AND blocked_user_id = ?
         RETURNING blocked_user_id`,
        [userId, targetUserId],
      );
    if (rows.length) {
      await connection.query(
        "UPDATE users SET block_revision = block_revision + 1 WHERE id = ANY(?::bpchar[])",
        [[userId, targetUserId]],
      );
    } else if (active) {
      const [existing] = await connection.query(
        "SELECT 1 FROM user_blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
        [userId, targetUserId],
      );
      if (!existing) throw new HttpError(404, "用户不可用。");
    }
    return { changed: rows.length !== 0 };
  });
}

export async function listBlockedUsers(userId, beforeUserId = null) {
  const rows = await query(
    `SELECT target.id, COALESCE(NULLIF(profile.nickname, ''), target.display_name) AS nickname
     FROM user_blocks block
     JOIN users target ON target.id = block.blocked_user_id
     LEFT JOIN user_profiles profile ON profile.user_id = target.id
     WHERE block.blocker_user_id = ? ${beforeUserId ? "AND target.id > ?::bpchar" : ""}
     ORDER BY target.id LIMIT 51`,
    beforeUserId ? [userId, beforeUserId] : [userId],
  );
  const items = rows.slice(0, 50);
  return { items, nextCursor: rows.length > items.length ? items.at(-1).id : null };
}
