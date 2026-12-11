import { withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { visibleChatMessageSql } from "./social-block-access.js";

const unavailable = () => new HttpError(404, "群聊回执不可用。", {
  code: "GROUP_MESSAGE_RECEIPTS_UNAVAILABLE",
});

const preference = member => ({
  shareReadReceipts: member.share_read_receipts,
  preferenceRevision: Number(member.read_receipt_preference_revision),
});

async function withGroupReceiptThread({ userId, threadId }, write, work) {
  return withTransaction(async connection => {
    // Serialize consent with ACK, status, sends, recall and group membership.
    // Shared locks let distinct recipients and status polls proceed together.
    const lock = write ? "NO KEY UPDATE" : "SHARE";
    const [group] = await connection.query(`SELECT g.id FROM chat_groups g
      JOIN chat_threads t ON t.group_id = g.id
      WHERE t.id = ? AND t.user_id = ? AND t.kind = 'group' AND t.agent_id IS NULL
      FOR ${lock} OF g`, [threadId, userId]);
    if (!group) throw unavailable();
    const [member] = await connection.query(`SELECT m.share_read_receipts, m.read_receipt_preference_revision
      FROM chat_group_members m
      JOIN users u ON u.id = m.user_id AND u.status = 'active'
      WHERE m.group_id = ? AND m.user_id = ? AND m.left_at IS NULL`, [group.id, userId]);
    if (!member) throw unavailable();
    return work(connection, group.id, member);
  });
}

export function getGroupMessageReceiptPreference(input) {
  return withGroupReceiptThread(input, false, (_connection, _groupId, member) => preference(member));
}

export function setGroupMessageReceiptPreference(input) {
  return withGroupReceiptThread(input, true, async (connection, groupId, member) => {
    const current = preference(member);
    if (input.baseRevision !== current.preferenceRevision) {
      throw new HttpError(409, "已读回执设置已变化，请刷新后再试。", {
        code: "GROUP_RECEIPT_PREFERENCE_CHANGED",
      });
    }
    if (input.shareReadReceipts === current.shareReadReceipts) return current;
    const [updated] = await connection.query(`UPDATE chat_group_members
      SET share_read_receipts = ?, read_receipt_preference_revision = read_receipt_preference_revision + 1
      WHERE group_id = ? AND user_id = ?
      RETURNING share_read_receipts, read_receipt_preference_revision`,
    [input.shareReadReceipts, groupId, input.userId]);
    return preference(updated);
  });
}

export function acknowledgeGroupMessageReceipts(input) {
  return withGroupReceiptThread(input, false, async (connection, groupId, member) => {
    const current = preference(member);
    const deliveredIds = new Set(input.deliveredMessageIds);
    const readIds = new Set(current.shareReadReceipts && input.readPreferenceRevision === current.preferenceRevision
      ? input.readMessageIds : []);
    const acknowledged = {
      acknowledgedDeliveredMessageIds: [],
      acknowledgedReadMessageIds: [],
      ...current,
    };
    const ids = [...new Set([...deliveredIds, ...readIds])];
    if (!ids.length) return acknowledged;
    const rows = await connection.query(`WITH eligible AS (
      SELECT received.id, received.id = ANY(?::bpchar[]) AS mark_read
      FROM chat_messages received
      JOIN chat_threads local_thread ON local_thread.id = received.thread_id
        AND local_thread.history_revision = received.history_revision
      JOIN chat_group_members author_membership ON author_membership.group_id = local_thread.group_id
        AND author_membership.user_id = (received.metadata ->> 'senderUserId')::bpchar
        AND author_membership.left_at IS NULL
      JOIN users author ON author.id = author_membership.user_id AND author.status = 'active'
      JOIN chat_threads author_thread ON author_thread.group_id = author_membership.group_id
        AND author_thread.user_id = author_membership.user_id
        AND author_thread.kind = 'group' AND author_thread.agent_id IS NULL
      JOIN chat_messages sent ON sent.thread_id = author_thread.id AND sent.user_id = author_thread.user_id
        AND sent.client_message_id = received.client_message_id AND sent.sender_type = 'user'
        AND sent.metadata ->> 'source' = 'app'
        AND sent.metadata ->> 'senderUserId' = received.metadata ->> 'senderUserId'
        AND sent.metadata ->> 'groupId' = received.metadata ->> 'groupId'
        AND sent.group_receipt_recipient_count IS NOT NULL AND sent.recalled_at IS NULL
        AND sent.deleted_at IS NULL AND sent.history_revision = author_thread.history_revision
      WHERE received.id = ANY(?::bpchar[]) AND received.thread_id = ? AND received.user_id = ?
        AND received.sender_type = 'user' AND received.metadata ->> 'source' = 'group'
        AND received.metadata ->> 'groupId' = ? AND received.deleted_at IS NULL AND received.recalled_at IS NULL
        AND ${visibleChatMessageSql("received")}
        AND author_membership.user_id <> received.user_id
      ORDER BY received.id FOR NO KEY UPDATE OF received
    ), write_receipts AS (
      UPDATE chat_messages received
      SET group_receipt_delivered_at = COALESCE(received.group_receipt_delivered_at, statement_timestamp()),
        group_receipt_read_revision = CASE WHEN eligible.mark_read
          THEN ?::bigint ELSE received.group_receipt_read_revision END
      FROM eligible
      WHERE received.id = eligible.id AND (received.group_receipt_delivered_at IS NULL OR
        (eligible.mark_read AND received.group_receipt_read_revision IS DISTINCT FROM ?::bigint))
    )
    SELECT id FROM eligible`,
    [[...readIds], ids, input.threadId, input.userId, groupId, current.preferenceRevision, current.preferenceRevision]);
    for (const { id } of rows) {
      if (deliveredIds.has(id)) acknowledged.acknowledgedDeliveredMessageIds.push(id);
      if (readIds.has(id)) acknowledged.acknowledgedReadMessageIds.push(id);
    }
    return acknowledged;
  });
}

export function listGroupMessageReceipts(input) {
  return withGroupReceiptThread(input, false, async (connection, groupId) => {
    const rows = await connection.query(`SELECT sent.id AS "messageId",
        sent.group_receipt_recipient_count AS "recipientCount",
        counts.delivered AS "deliveredCount", counts.read AS "readCount"
      FROM chat_messages sent
      JOIN chat_threads author_thread ON author_thread.id = sent.thread_id
        AND author_thread.history_revision = sent.history_revision
      CROSS JOIN LATERAL (
        SELECT count(*)::integer AS delivered,
          count(*) FILTER (WHERE recipient.status = 'active' AND m.left_at IS NULL AND m.share_read_receipts
            AND m.read_receipt_preference_revision = copy.group_receipt_read_revision)::integer AS read
        FROM chat_messages copy
        JOIN chat_threads t ON t.id = copy.thread_id AND t.user_id = copy.user_id
        JOIN users recipient ON recipient.id = t.user_id
        LEFT JOIN chat_group_members m ON m.group_id = t.group_id AND m.user_id = t.user_id
        WHERE copy.client_message_id = sent.client_message_id AND copy.sender_type = 'user'
          AND copy.metadata ->> 'source' = 'group'
          AND copy.metadata ->> 'senderUserId' = sent.metadata ->> 'senderUserId'
          AND copy.metadata ->> 'groupId' = sent.metadata ->> 'groupId'
          AND copy.recalled_at IS NULL AND copy.group_receipt_delivered_at IS NOT NULL
          AND t.group_id = author_thread.group_id AND t.kind = 'group' AND t.agent_id IS NULL
          AND t.user_id <> sent.user_id
      ) counts
      WHERE sent.id = ANY(?::bpchar[]) AND sent.thread_id = ? AND sent.user_id = ?
        AND sent.sender_type = 'user' AND sent.metadata ->> 'source' = 'app'
        AND sent.metadata ->> 'senderUserId' = ? AND sent.metadata ->> 'groupId' = ?
        AND sent.group_receipt_recipient_count IS NOT NULL
        AND sent.deleted_at IS NULL AND sent.recalled_at IS NULL`,
    [input.messageIds, input.threadId, input.userId, input.userId, groupId]);
    return { receipts: rows };
  });
}
