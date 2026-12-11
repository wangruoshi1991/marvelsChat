import { query, withTransaction } from "./db.js";
import { assertGroupManager, groupNotFound, listActiveGroupMessageRecipients, lockGroupDetails } from "./group-chat-repository.js";
import { HttpError } from "./http-error.js";
import { visibleChatMessageSql } from "./social-block-access.js";

const pinChanged = () => new HttpError(409, "群消息置顶已变化，请刷新后重试。", { code: "GROUP_PIN_CHANGED" });
const targetNotFound = () => new HttpError(404, "这条群消息已不可用。", { code: "GROUP_PIN_MESSAGE_NOT_FOUND" });
const visibleGroupCopy = `m.thread_id = t.id AND m.user_id = t.user_id
  AND m.history_revision = t.history_revision AND m.deleted_at IS NULL AND m.recalled_at IS NULL
  AND ${visibleChatMessageSql("m")}
  AND m.sender_type = 'user' AND m.metadata ->> 'groupId' = t.group_id::text
  AND (m.metadata ->> 'source' = 'group' OR
    (m.metadata ->> 'source' = 'app' AND m.metadata ->> 'senderUserId' = t.user_id::text))`;
const effectivePin = `p.sender_user_id IS NOT NULL AND
  (p.expires_at IS NULL OR p.expires_at > statement_timestamp())`;
const attachmentLabels = new Map([
  ["image", "[图片]"], ["audio", "[语音]"], ["video", "[视频]"], ["file", "[文件]"],
  ["location", "[位置]"], ["contact", "[名片]"], ["task", "[任务]"],
]);

function pinPreview({ content, metadata }) {
  if (metadata?.forwarded === true && metadata.mergedForward) return "[聊天记录]";
  const text = Array.from(content.replace(/\s+/gu, " ").trim());
  if (text.length > 120) return `${text.slice(0, 120).join("")}…`;
  if (text.length) return text.join("");
  if (metadata?.sticker) return "[表情]";
  if (Array.isArray(metadata?.attachments)) {
    for (const attachment of metadata.attachments) {
      const label = attachmentLabels.get(attachment?.kind);
      if (label) return label;
    }
  }
  return "[消息]";
}

async function readGroupMessagePin(runQuery, { userId, threadId }) {
  // Membership, group state and the viewer's current history are one snapshot.
  const [row] = await runQuery(`SELECT COALESCE(p.revision, 0) AS revision, p.pinned_at, p.expires_at,
    statement_timestamp() AS server_time, m.id AS message_id, m.sender_name, m.content, m.metadata,
    (g.owner_user_id = t.user_id OR membership.role = 'admin') AND ${effectivePin}
      AND m.id IS NULL AS can_clear_hidden_pin
    FROM chat_threads t JOIN chat_groups g ON g.id = t.group_id
    JOIN chat_group_members membership ON membership.group_id = g.id
      AND membership.user_id = t.user_id AND membership.left_at IS NULL
    JOIN users u ON u.id = t.user_id AND u.status = 'active'
    LEFT JOIN chat_group_message_pins p ON p.group_id = g.id
    LEFT JOIN chat_messages m ON ${effectivePin} AND ${visibleGroupCopy}
      AND m.client_message_id = p.client_message_id AND m.metadata ->> 'senderUserId' = p.sender_user_id::text
    WHERE t.id = ? AND t.user_id = ? AND t.kind = 'group' AND t.agent_id IS NULL`, [threadId, userId]);
  if (!row) throw groupNotFound();
  return {
    revision: Number(row.revision),
    pin: row.message_id ? {
      messageId: row.message_id,
      senderName: row.sender_name,
      preview: pinPreview(row),
      pinnedAt: row.pinned_at.toISOString(),
      expiresAt: row.expires_at?.toISOString() ?? null,
    } : null,
    serverTime: row.server_time.toISOString(),
    ...(row.can_clear_hidden_pin && {
      canClearHiddenPin: true,
      ...(row.expires_at && { hiddenPinExpiresAt: row.expires_at.toISOString() }),
    }),
  };
}

export function getGroupMessagePin(scope) {
  return readGroupMessagePin(query, scope);
}

function updateGroupMessagePin({ userId, threadId, baseRevision }, update) {
  return withTransaction(async connection => {
    const [thread] = await connection.query(`SELECT group_id FROM chat_threads
      WHERE id = ? AND user_id = ? AND kind = 'group' AND agent_id IS NULL`, [threadId, userId]);
    if (!thread?.group_id) throw groupNotFound();
    const group = await lockGroupDetails(connection, userId, thread.group_id);
    assertGroupManager(group);
    const [current] = await connection.query(`SELECT p.*, (${effectivePin}) AS effective
      FROM chat_group_message_pins p WHERE p.group_id = ?`, [group.id]);
    if (Number(current?.revision ?? 0) !== baseRevision) throw pinChanged();
    const changed = await update(connection, group.id, current);
    const state = await readGroupMessagePin(connection.query, { userId, threadId });
    const recipients = changed ? (await listActiveGroupMessageRecipients(connection, group.id)).map(row => row.user_id) : [];
    return { state, recipients };
  });
}

export function setGroupMessagePin(input) {
  return updateGroupMessagePin(input, async (connection, groupId, current) => {
    const { threadId, messageId, duration } = input;
    const [target] = await connection.query(`SELECT m.client_message_id, m.metadata ->> 'senderUserId' AS sender_user_id
      FROM chat_threads t JOIN chat_messages m ON ${visibleGroupCopy}
      WHERE t.id = ? AND m.id = ? AND m.client_message_id IS NOT NULL
        AND m.metadata ->> 'senderUserId' IS NOT NULL`, [threadId, messageId]);
    if (!target) throw targetNotFound();
    if (current?.effective && current.sender_user_id === target.sender_user_id &&
        current.client_message_id === target.client_message_id && current.duration === duration) return false;

    await connection.query(`WITH stamp AS (SELECT statement_timestamp() AS pinned_at, ?::varchar AS duration)
      INSERT INTO chat_group_message_pins (group_id, revision, sender_user_id, client_message_id, duration, pinned_at, expires_at)
      SELECT ?, 1, ?, ?, duration, pinned_at,
        pinned_at + CASE duration WHEN '24h' THEN INTERVAL '24 hours' WHEN '7d' THEN INTERVAL '168 hours' END
      FROM stamp
      ON CONFLICT (group_id) DO UPDATE SET revision = chat_group_message_pins.revision + 1,
        sender_user_id = EXCLUDED.sender_user_id, client_message_id = EXCLUDED.client_message_id,
        duration = EXCLUDED.duration, pinned_at = EXCLUDED.pinned_at, expires_at = EXCLUDED.expires_at`,
    [duration, groupId, target.sender_user_id, target.client_message_id]);
    return true;
  });
}

export function clearGroupMessagePin(input) {
  return updateGroupMessagePin(input, async (connection, groupId, current) => {
    if (!current?.sender_user_id) return false;
    await connection.query(`UPDATE chat_group_message_pins
      SET revision = revision + 1, sender_user_id = NULL, client_message_id = NULL,
        duration = NULL, pinned_at = NULL, expires_at = NULL WHERE group_id = ?`, [groupId]);
    return true;
  });
}
