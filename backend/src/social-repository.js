import crypto from "crypto";
import { query, withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { assertNoBlockBetween, noBlockBetweenSql } from "./social-block-access.js";
import { ensureFriendThreadPair, getThreadForUser, lockDirectConversation } from "./message-repository.js";
import {
  NOTIFICATION_KINDS,
  createNotification,
  markNotificationsForTargetRead,
} from "./notification-service.js";
import {
  mapRelationshipProfile,
  normalizeOnlineUserIds,
  sqlLimit,
} from "./repository-mappers.js";

async function getRawUserById(userId) {
  const rows = await query("SELECT * FROM users WHERE id = ? LIMIT 1", [userId]);
  return rows[0] || null;
}

export function lockFriendPair(connection, userId, otherUserId) {
  const pair = [userId, otherUserId].sort().join(":");
  return connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`friend-request:${pair}`]);
}

const friendRequestDailyLimit = 20;

async function enforceFriendRequestQuota(connection, requesterUserId, targetUserId) {
  const [recentRejection] = await connection.query(
    `SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
       responded_at + INTERVAL '24 hours' - statement_timestamp()
     ))))::int AS retry_after_seconds
     FROM social_requests
     WHERE requester_user_id = ? AND target_user_id = ?
       AND request_type = 'friend' AND status = 'rejected'
       AND responded_at > statement_timestamp() - INTERVAL '24 hours'
     ORDER BY responded_at DESC LIMIT 1`,
    [requesterUserId, targetUserId],
  );
  if (recentRejection) {
    throw new HttpError(429, "好友申请被拒后，请等待 24 小时再重试。", {
      code: "FRIEND_REQUEST_COOLDOWN",
      retryAfterSeconds: recentRejection.retry_after_seconds,
    });
  }

  const [dailyLimit] = await connection.query(
    `SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
       created_at + INTERVAL '24 hours' - statement_timestamp()
     ))))::int AS retry_after_seconds
     FROM social_requests
     WHERE requester_user_id = ? AND request_type = 'friend'
       AND created_at > statement_timestamp() - INTERVAL '24 hours'
     ORDER BY created_at DESC LIMIT 1 OFFSET ?`,
    [requesterUserId, friendRequestDailyLimit - 1],
  );
  if (dailyLimit) {
    throw new HttpError(429, "好友申请已达到每日上限，请稍后再试。", {
      code: "RATE_LIMITED",
      action: "social.friend_request.create",
      limit: friendRequestDailyLimit,
      retryAfterSeconds: dailyLimit.retry_after_seconds,
    });
  }
}

async function refreshSocialCounts(connection, userId) {
  await connection.execute(
    `UPDATE user_profiles
    SET
      following_count = (
        SELECT COUNT(*)
        FROM social_relationships
        WHERE follower_user_id = ? AND relation_type = 'follow' AND status = 'active'
      ),
      followers_count = (
        SELECT COUNT(*)
        FROM social_relationships
        WHERE followed_user_id = ? AND relation_type = 'follow' AND status = 'active'
      )
    WHERE user_id = ?`,
    [userId, userId, userId],
  );
}

export async function followUser({ followerUserId, followedUserId }) {
  if (followerUserId === followedUserId) {
    throw new HttpError(400, "Cannot follow yourself");
  }

  const existingRows = await query(
    `SELECT status FROM social_relationships
    WHERE follower_user_id = ? AND followed_user_id = ? AND relation_type = 'follow'
    LIMIT 1`,
    [followerUserId, followedUserId],
  );
  const wasAlreadyActive = existingRows[0]?.status === "active";

  await withTransaction(async (connection) => {
    await lockFriendPair(connection, followerUserId, followedUserId);
    await assertNoBlockBetween(connection.query, followerUserId, followedUserId);
    const relationshipId = crypto.randomUUID();
    await connection.execute(
      `INSERT INTO social_relationships
        (id, follower_user_id, followed_user_id, relation_type, status)
      VALUES (?, ?, ?, 'follow', 'active')
      ON CONFLICT (follower_user_id, followed_user_id, relation_type) DO UPDATE SET
        status = 'active',
        updated_at = CURRENT_TIMESTAMP`,
      [relationshipId, followerUserId, followedUserId],
    );
    await refreshSocialCounts(connection, followerUserId);
    await refreshSocialCounts(connection, followedUserId);
  });

  if (!wasAlreadyActive) {
    const actor = await getRawUserById(followerUserId);
    const notification = await createNotification({
      userId: followedUserId,
      actorUserId: followerUserId,
      actorName: actor?.display_name || "",
      kind: NOTIFICATION_KINDS.FOLLOW_CREATED,
      targetType: "user",
      targetId: followerUserId,
    });
    return { ok: true, notification };
  }

  return { ok: true };
}

export async function unfollowUser({ followerUserId, followedUserId }) {
  if (followerUserId === followedUserId) {
    throw new HttpError(400, "Cannot unfollow yourself");
  }

  await withTransaction(async (connection) => {
    await connection.execute(
      `DELETE FROM social_relationships
      WHERE follower_user_id = ? AND followed_user_id = ? AND relation_type = 'follow' AND status = 'active'`,
      [followerUserId, followedUserId],
    );
    await refreshSocialCounts(connection, followerUserId);
    await refreshSocialCounts(connection, followedUserId);
  });

  return { ok: true };
}

export function removeFriend({ userId, friendUserId }) {
  if (userId === friendUserId) throw new HttpError(400, "不能删除自己。");

  return withTransaction(async (connection) => {
    await lockFriendPair(connection, userId, friendUserId);
    await lockDirectConversation(connection, userId, friendUserId);
    const removed = await connection.query(
      `DELETE FROM social_relationships
       WHERE relation_type = 'friend' AND
         ((follower_user_id = ? AND followed_user_id = ?) OR
          (follower_user_id = ? AND followed_user_id = ?))
       RETURNING id`,
      [userId, friendUserId, friendUserId, userId],
    );
    if (!removed.length) return null;

    const [actor] = await connection.query("SELECT display_name FROM users WHERE id = ?", [userId]);
    return createNotification({
      userId: friendUserId,
      actorUserId: userId,
      actorName: actor?.display_name || "",
      kind: NOTIFICATION_KINDS.FRIEND_REMOVED,
      targetType: "user",
      targetId: userId,
    }, connection.query);
  });
}

export async function createFriendRequest({ requesterUserId, targetUserId, message = "" }) {
  if (requesterUserId === targetUserId) {
    throw new HttpError(400, "Cannot add yourself as friend");
  }

  const requester = await getRawUserById(requesterUserId);
  return withTransaction(async connection => {
    await connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`friend-request-sender:${requesterUserId}`]);
    await lockFriendPair(connection, requesterUserId, targetUserId);
    await assertNoBlockBetween(connection.query, requesterUserId, targetUserId);
    const [friend] = await connection.query(`SELECT id FROM social_relationships
      WHERE follower_user_id=? AND followed_user_id=? AND relation_type='friend' AND status='active' LIMIT 1`,
    [requesterUserId,targetUserId]);
    if (friend) throw new HttpError(409, "Already friends");
    const [pending] = await connection.query(
      `UPDATE social_requests SET message = ?
       WHERE requester_user_id = ? AND target_user_id = ? AND request_type = 'friend' AND status = 'pending'
       RETURNING id, status`,
      [message, requesterUserId, targetUserId],
    );
    if (pending) return pending;

    await enforceFriendRequestQuota(connection, requesterUserId, targetUserId);
    const [row] = await connection.query(`INSERT INTO social_requests
      (id, requester_user_id, target_user_id, request_type, status, message, created_at, updated_at)
      VALUES (?, ?, ?, 'friend', 'pending', ?, statement_timestamp(), statement_timestamp())
      RETURNING id, status`,
    [crypto.randomUUID(), requesterUserId, targetUserId, message]);
    if (!row) throw new HttpError(500, "Could not create friend request");
    const notification = await createNotification({
      userId: targetUserId,
      actorUserId: requesterUserId,
      actorName: requester?.display_name || "",
      kind: NOTIFICATION_KINDS.FRIEND_REQUEST,
      targetType: "friend_request",
      targetId: row.id,
      payload: { requesterUserId },
    }, connection.query);
    return { id: row.id, status: row.status, ...(notification ? { notification } : {}) };
  });
}

export async function acceptFriendRequest({ requestId, targetUserId }) {
  const request = await withTransaction(async connection => {
    const [pending] = await connection.query(`SELECT requester_user_id FROM social_requests
      WHERE id=? AND target_user_id=? AND request_type='friend' AND status='pending'`, [requestId, targetUserId]);
    if (!pending) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    await lockFriendPair(connection, pending.requester_user_id, targetUserId);
    await assertNoBlockBetween(connection.query, pending.requester_user_id, targetUserId);
    const [request] = await connection.query(`UPDATE social_requests SET status='accepted',responded_at=CURRENT_TIMESTAMP
      WHERE id=? AND target_user_id=? AND request_type='friend' AND status='pending' RETURNING *`,
    [requestId,targetUserId]);
    if (!request) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    const [requester] = await connection.query("SELECT display_name FROM users WHERE id=?", [request.requester_user_id]);
    const [target] = await connection.query("SELECT display_name FROM users WHERE id=?", [request.target_user_id]);

    for (const [followerUserId, followedUserId] of [
      [request.requester_user_id, request.target_user_id],
      [request.target_user_id, request.requester_user_id],
    ]) {
      await connection.query(
      `INSERT INTO social_relationships
          (id, follower_user_id, followed_user_id, relation_type, status)
        VALUES (?, ?, ?, 'friend', 'active')
        ON CONFLICT (follower_user_id, followed_user_id, relation_type) DO UPDATE SET
          status = 'active',
          updated_at = CURRENT_TIMESTAMP`,
        [crypto.randomUUID(), followerUserId, followedUserId],
      );
    }

    await refreshSocialCounts(connection, request.requester_user_id);
    await refreshSocialCounts(connection, request.target_user_id);
    const threadId = await ensureFriendThreadPair(connection, request.target_user_id, request.requester_user_id);
    const notification = await createNotification({
      userId: request.requester_user_id,
      actorUserId: targetUserId,
      actorName: target?.display_name || "",
      kind: NOTIFICATION_KINDS.FRIEND_ACCEPTED,
      targetType: "friend_request",
      targetId: request.id,
    }, connection.query);
    await markNotificationsForTargetRead(targetUserId, "friend_request", requestId, connection.query);
    return { ...request, notification, threadId, requesterName: requester?.display_name || "" };
  });
  const thread = await getThreadForUser(targetUserId, request.threadId);
  return {
    id: requestId,
    status: "accepted",
    requesterUserId: request.requester_user_id,
    targetUserId,
    thread,
    notification: request.notification,
  };
}

export async function rejectFriendRequest({ requestId, targetUserId }) {
  return withTransaction(async connection => {
    const [pending] = await connection.query(`SELECT requester_user_id FROM social_requests
      WHERE id=? AND target_user_id=? AND request_type='friend' AND status='pending'`, [requestId, targetUserId]);
    if (!pending) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    await lockFriendPair(connection, pending.requester_user_id, targetUserId);
    const [request] = await connection.query(`UPDATE social_requests SET status='rejected',responded_at=statement_timestamp()
      WHERE id=? AND target_user_id=? AND request_type='friend' AND status='pending' RETURNING id,requester_user_id`,
    [requestId,targetUserId]);
    if (!request) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    const [target] = await connection.query("SELECT display_name FROM users WHERE id = ?", [targetUserId]);
    const notification = await createNotification({
      userId: request.requester_user_id,
      actorUserId: targetUserId,
      actorName: target?.display_name || "",
      kind: NOTIFICATION_KINDS.FRIEND_REJECTED,
      targetType: "friend_request",
      targetId: request.id,
    }, connection.query);
    await markNotificationsForTargetRead(targetUserId, "friend_request", requestId, connection.query);
    return { id: request.id, status: "rejected", requesterUserId: request.requester_user_id, notification };
  });
}

export async function cancelFriendRequest({ requestId, requesterUserId }) {
  return withTransaction(async connection => {
    const [pending] = await connection.query(`SELECT target_user_id FROM social_requests
      WHERE id=? AND requester_user_id=? AND request_type='friend' AND status='pending'`, [requestId, requesterUserId]);
    if (!pending) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    await lockFriendPair(connection, requesterUserId, pending.target_user_id);
    const [request] = await connection.query(`UPDATE social_requests SET status='cancelled',responded_at=CURRENT_TIMESTAMP
      WHERE id=? AND requester_user_id=? AND request_type='friend' AND status='pending' RETURNING id,target_user_id`,
    [requestId,requesterUserId]);
    if (!request) throw new HttpError(409, "Friend request has already changed", { code: "FRIEND_REQUEST_STATE_CHANGED" });
    await markNotificationsForTargetRead(request.target_user_id, "friend_request", requestId, connection.query);
    return { id: request.id, status: "cancelled", targetUserId: request.target_user_id };
  });
}

export async function listRelationshipProfiles(userId, type = "friends", limit = 60, onlineUserIds = [], before = null) {
  const safeLimit = sqlLimit(limit, 60, 120);
  const onlineIds = normalizeOnlineUserIds(onlineUserIds);
  const relationType = type === "friends" ? "friend" : "follow";
  const direction = type === "followers" ? "followed_user_id" : "follower_user_id";
  const targetColumn = type === "followers" ? "follower_user_id" : "followed_user_id";
  const rows = await query(
    `SELECT
      r.relation_type,
      r.created_at,
      r.id AS relation_id,
      to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at,
      u.id AS user_id,
      u.display_name,
      u.ai_id,
      u.ai_id_random,
      u.presence_mode,
      (u.id = ANY(?::text[])) AS is_connected,
      p.nickname,
      p.avatar_text,
      p.avatar_config,
      p.bio,
      p.headline,
      p.public_location,
      p.experience_years,
      p.languages,
      v.show_bio,
      v.show_ai_id,
      v.show_counts,
      v.show_community,
      v.show_activity_area,
      v.show_collections,
      p.community,
      p.activity_area,
      p.following_count,
      p.followers_count,
      p.likes_count,
      p.collections_count,
      t.id AS thread_id
    FROM social_relationships r
    JOIN users u ON u.id = r.${targetColumn}
    JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN profile_visibility v ON v.user_id = u.id
    LEFT JOIN chat_threads t
      ON t.user_id = ? AND t.peer_user_id = u.id
    WHERE r.${direction} = ? AND r.relation_type = ? AND r.status = 'active' AND u.status = 'active'
      AND ${noBlockBetweenSql(`r.${direction}`, "u.id")}
      ${before ? "AND (r.created_at, r.id) < (?::timestamptz, ?::char(36))" : ""}
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT ${safeLimit}`,
    [onlineIds, userId, userId, relationType, ...(before ? [before.createdAt, before.relationId] : [])],
  );
  return rows.map(mapRelationshipProfile);
}

export async function listPresenceAudienceUserIds(userId) {
  const rows = await query(
    `SELECT DISTINCT audience_user_id
    FROM (
      SELECT
        CASE
          WHEN follower_user_id = ? THEN followed_user_id
          ELSE follower_user_id
        END AS audience_user_id
      FROM social_relationships
      WHERE status = 'active'
        AND relation_type IN ('follow', 'friend')
        AND (follower_user_id = ? OR followed_user_id = ?)
      UNION
      SELECT user_id AS audience_user_id
      FROM chat_threads
      WHERE peer_user_id = ?
      UNION
      SELECT peer_user_id AS audience_user_id
      FROM chat_threads
      WHERE user_id = ? AND peer_user_id IS NOT NULL
    ) audience
    CROSS JOIN (SELECT ?::bpchar AS id) subject
    WHERE audience_user_id IS NOT NULL AND audience_user_id <> subject.id
      AND ${noBlockBetweenSql("subject.id", "audience_user_id")}`,
    [userId, userId, userId, userId, userId, userId],
  );
  return rows.map((row) => row.audience_user_id).filter(Boolean);
}
