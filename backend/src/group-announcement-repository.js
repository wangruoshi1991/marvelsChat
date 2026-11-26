import { query, withTransaction } from "./db.js";
import { groupNotFound, lockGroupDetails } from "./group-chat-repository.js";
import { HttpError } from "./http-error.js";

async function readAnnouncement(runQuery, { groupId, userId }) {
  const [row] = await runQuery(
    `SELECT g.announcement AS content, g.announcement_version AS version, g.announcement_updated_at AS updated_at,
        viewer.announcement_read_version = g.announcement_version AS has_receipt,
        counts.member_count, counts.confirmed_count
     FROM chat_groups g
     JOIN chat_group_members viewer ON viewer.group_id = g.id AND viewer.user_id = ? AND viewer.left_at IS NULL
     JOIN users account ON account.id = viewer.user_id AND account.status = 'active'
     LEFT JOIN LATERAL (
       SELECT count(*) AS member_count, count(*) FILTER (WHERE member.announcement_read_version = g.announcement_version) AS confirmed_count
       FROM chat_group_members member
       JOIN users active_account ON active_account.id = member.user_id AND active_account.status = 'active'
       WHERE member.group_id = g.id AND member.left_at IS NULL
     ) counts ON (g.owner_user_id = viewer.user_id OR viewer.role = 'admin')
       AND g.announcement_version > 0 AND g.announcement <> ''
     WHERE g.id = ?`,
    [userId, groupId],
  );
  if (!row) throw groupNotFound();
  const version = Number(row.version);
  const confirmable = version > 0 && row.content !== "";
  return {
    version,
    content: row.content,
    updatedAt: row.updated_at?.toISOString() ?? null,
    needsConfirmation: confirmable && !row.has_receipt,
    confirmed: confirmable && row.has_receipt,
    ...(row.member_count != null && {
      confirmation: { memberCount: Number(row.member_count), confirmedCount: Number(row.confirmed_count) },
    }),
  };
}

export function getGroupAnnouncement(scope) {
  return readAnnouncement(query, scope);
}

export function acknowledgeGroupAnnouncement({ groupId, userId, version }) {
  return withTransaction(async (connection) => {
    const group = await lockGroupDetails(connection, userId, groupId);
    if (version !== group.announcementVersion)
      throw new HttpError(409, "群公告已更新，请重新查看后确认。", { code: "GROUP_ANNOUNCEMENT_CHANGED" });
    let recipients = [];
    if (version > 0 && group.announcement !== "") {
      const [receipt] = await connection.query(
        `UPDATE chat_group_members SET announcement_read_version = ?
         WHERE group_id = ? AND user_id = ? AND left_at IS NULL AND announcement_read_version < ?
         RETURNING user_id`,
        [version, groupId, userId, version],
      );
      if (receipt) {
        // The reader's other devices and the managers' counts need a fresh
        // snapshot, independently of the ordinary chat read position.
        const peers = await connection.query(
          `UPDATE chat_threads t SET management_updated_at = clock_timestamp()
           FROM chat_groups g
           JOIN chat_group_members m ON m.group_id = g.id AND m.left_at IS NULL
           JOIN users u ON u.id = m.user_id AND u.status = 'active'
           WHERE g.id = ? AND t.group_id = g.id AND t.user_id = m.user_id
             AND (m.user_id = ? OR m.user_id = g.owner_user_id OR m.role = 'admin')
           RETURNING t.user_id`,
          [groupId, userId],
        );
        recipients = peers.map(peer => peer.user_id);
      }
    }
    return { state: await readAnnouncement(connection.query, { groupId, userId }), recipients };
  });
}
