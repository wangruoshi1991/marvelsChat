import crypto from "crypto";
import { query } from "./db.js";
import { HttpError } from "./http-error.js";
import { noBlockBetweenSql } from "./social-block-access.js";

export const NOTIFICATION_KINDS = Object.freeze({
  FOLLOW_CREATED: "follow.created",
  FRIEND_REQUEST: "friend.request",
  FRIEND_ACCEPTED: "friend.accepted",
  FRIEND_REJECTED: "friend.rejected",
  FRIEND_REMOVED: "friend.removed",
  GROUP_JOIN_APPROVED: "group.join.approved",
  GROUP_JOIN_REJECTED: "group.join.rejected",
  GROUP_DISBANDED: "group.disbanded",
});

const notificationTemplates = Object.freeze({
  [NOTIFICATION_KINDS.FOLLOW_CREATED]: ({ actorName }) => ({
    title: "新的关注",
    body: `${actorName || "有人"} 关注了你。`,
  }),
  [NOTIFICATION_KINDS.FRIEND_REQUEST]: ({ actorName }) => ({
    title: "好友申请",
    body: `${actorName || "有人"} 请求添加你为好友。`,
  }),
  [NOTIFICATION_KINDS.FRIEND_ACCEPTED]: ({ actorName }) => ({
    title: "好友申请已通过",
    body: `${actorName || "对方"} 已通过你的好友申请。`,
  }),
  [NOTIFICATION_KINDS.FRIEND_REJECTED]: ({ actorName }) => ({
    title: "好友申请未通过",
    body: `${actorName || "对方"} 未通过你的好友申请。`,
  }),
  [NOTIFICATION_KINDS.FRIEND_REMOVED]: ({ actorName }) => ({
    title: "好友关系已解除",
    body: `${actorName || "对方"} 已解除与你的好友关系。`,
  }),
  [NOTIFICATION_KINDS.GROUP_JOIN_APPROVED]: () => ({
    title: "入群申请已通过",
    body: "在讯页的任务中查看结果。",
  }),
  [NOTIFICATION_KINDS.GROUP_JOIN_REJECTED]: () => ({
    title: "入群申请未通过",
    body: "在讯页的任务中查看结果。",
  }),
  [NOTIFICATION_KINDS.GROUP_DISBANDED]: ({ payload }) => ({
    title: "群聊已解散",
    body: `${payload.groupTitle} 已解散，已有聊天记录仍可查看。`,
  }),
});

const toIso = (value) => (value instanceof Date ? value.toISOString() : value || null);
const visibleNotification = `((n.kind NOT LIKE 'friend.%' AND n.kind NOT LIKE 'follow.%')
  OR ${noBlockBetweenSql("n.user_id", "n.actor_user_id")})`;

const parseJson = (value, fallback = null) => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const mapNotification = (row) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body || "",
  targetType: row.target_type || "",
  targetId: row.target_id || "",
  actorUserId: row.actor_user_id || null,
  actorName: row.actor_name || "",
  payload: {
    ...parseJson(row.payload, {}),
    ...(row.friend_request_status ? { friendRequestStatus: row.friend_request_status } : {}),
  },
  readAt: toIso(row.read_at),
  createdAt: toIso(row.created_at),
});

export async function createNotification({
  userId,
  actorUserId = null,
  actorName = "",
  kind,
  targetType = null,
  targetId = null,
  payload = {},
}, queryFn = query) {
  const template = notificationTemplates[kind];
  if (!template) {
    throw new HttpError(500, `Unsupported notification kind: ${kind}`);
  }

  const id = crypto.randomUUID();
  const content = template({ actorName, payload });
  await queryFn(
    `INSERT INTO notifications
      (id, user_id, actor_user_id, kind, title, body, target_type, target_id, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)`,
    [
      id,
      userId,
      actorUserId,
      kind,
      content.title,
      content.body,
      targetType,
      targetId,
      JSON.stringify(payload),
    ],
  );
  return {
    id,
    userId,
    kind,
    title: content.title,
    body: content.body,
    targetType,
    targetId,
    actorUserId,
    actorName,
    payload,
  };
}

export async function listNotificationsForUser(userId, limit = 40) {
  const safeLimit = Number.isInteger(Number(limit))
    ? Math.min(Math.max(Number(limit), 1), 100)
    : 40;
  const rows = await query(
    `SELECT * FROM (
      SELECT n.id, n.kind, n.title, n.body, n.target_type, n.target_id,
        n.actor_user_id, actor.display_name AS actor_name, n.payload, n.read_at, n.created_at,
        request.status AS friend_request_status
      FROM notifications n
      LEFT JOIN users actor ON actor.id = n.actor_user_id
      LEFT JOIN social_requests request
        ON n.target_type = 'friend_request' AND request.id = n.target_id
      WHERE n.user_id = ? AND ${visibleNotification}
      UNION ALL
      SELECT request.id, 'friend.request.sent', '已发送好友申请',
        '已向 ' || target.display_name || ' 发送好友申请。',
        'friend_request', request.id, target.id, target.display_name,
        '{}'::jsonb, request.created_at, request.created_at, request.status
      FROM social_requests request
      JOIN users target ON target.id = request.target_user_id
      WHERE request.requester_user_id = ? AND request.request_type = 'friend'
        AND request.status = 'pending'
        AND ${noBlockBetweenSql("request.requester_user_id", "request.target_user_id")}
    ) notices
    ORDER BY created_at DESC, id DESC
    LIMIT ${safeLimit}`,
    [userId, userId],
  );
  return rows.map(mapNotification);
}

export async function unreadNotificationCount(userId) {
  const rows = await query(
    `SELECT COUNT(*) AS total FROM notifications n WHERE n.user_id = ? AND n.read_at IS NULL
      AND ${visibleNotification}`,
    [userId],
  );
  return Number(rows[0]?.total || 0);
}

export async function markNotificationsRead(userId) {
  await query(
    "UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL",
    [userId],
  );
  return { ok: true };
}

export async function markNotificationRead(userId, notificationId) {
  const rows = await query(
    `UPDATE notifications
    SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
    WHERE user_id = ? AND id = ?
    RETURNING id`,
    [userId, notificationId],
  );
  if (!rows.length) {
    throw new HttpError(404, "Notification not found");
  }
  return { ok: true };
}

export async function markNotificationsForTargetRead(userId, targetType, targetId, queryFn = query) {
  await queryFn(
    `UPDATE notifications
    SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
    WHERE user_id = ? AND target_type = ? AND target_id = ? AND read_at IS NULL`,
    [userId, targetType, targetId],
  );
  return { ok: true };
}
