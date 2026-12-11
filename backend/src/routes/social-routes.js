import { HttpError } from "../http-error.js";
import { chatHistoryMode } from "../chat-message-history.js";
import { ensureFriendThreadForUser } from "../message-repository.js";
import { publicMessage } from "../public-message.js";
import {
  createUsageEvent,
  getRawUserById,
  hashRequestIp,
} from "../repositories.js";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  createFriendRequest,
  followUser,
  listRelationshipProfiles,
  rejectFriendRequest,
  removeFriend,
  unfollowUser,
} from "../social-repository.js";
import { friendRequestSchema, relationshipPageSchema, relationshipTypeSchema } from "../schemas.js";
import { z } from "zod";
import { listBlockedUsers, setUserBlock } from "../social-block-repository.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";

const blockedUserId = z.uuid().transform(id => id.toLowerCase());
const blockChangeLimit = createRateLimitMiddleware({
  action: "social.block.change",
  limit: 20,
  windowMs: 60 * 1000,
  message: "屏蔽操作过于频繁，请稍后重试。",
});

export function registerSocialRoutes(
  app,
  {
    authenticate,
    asyncHandler,
    getOnlineUserIds,
    sendNotificationChanged,
    sendRelationshipsChanged,
    openFriendThread = ensureFriendThreadForUser,
    recordFriendThreadOpen = createUsageEvent,
  },
) {
  app.get(
    "/api/social/blocks",
    authenticate,
    asyncHandler(async (req, res) => {
      const beforeUserId = blockedUserId.optional().parse(req.query.before);
      res.json({ data: await listBlockedUsers(req.user.id, beforeUserId) });
    }),
  );
  for (const [method, active] of [["post", true], ["delete", false]]) {
    app[method](
      "/api/social/blocks/:targetUserId",
      authenticate,
      blockChangeLimit,
      asyncHandler(async (req, res) => {
        const targetUserId = blockedUserId.parse(req.params.targetUserId);
        const { changed } = await setUserBlock({ userId: req.user.id, targetUserId, active });
        if (changed) {
          sendRelationshipsChanged(req.user.id, "social.visibility.changed");
          sendRelationshipsChanged(targetUserId, "social.visibility.changed");
        }
        res.json({ data: { ok: true } });
      }),
    );
  }

  app.post(
    "/api/social/follows/:targetUserId",
    authenticate,
    asyncHandler(async (req, res) => {
      const target = await getRawUserById(req.params.targetUserId);
      if (!target || target.status !== "active") throw new HttpError(404, "User not found");
      const result = await followUser({
        followerUserId: req.user.id,
        followedUserId: target.id,
      });
      if (result.notification) {
        sendNotificationChanged(target.id, "follow.created", result.notification);
      }
      sendRelationshipsChanged(req.user.id, "follow.created");
      sendRelationshipsChanged(target.id, "follow.created");
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.follow",
        targetType: "user",
        targetId: target.id,
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.status(201).json({ data: result });
    }),
  );

  app.delete(
    "/api/social/follows/:targetUserId",
    authenticate,
    asyncHandler(async (req, res) => {
      const target = await getRawUserById(req.params.targetUserId);
      if (!target || target.status !== "active") throw new HttpError(404, "User not found");
      const result = await unfollowUser({
        followerUserId: req.user.id,
        followedUserId: target.id,
      });
      sendRelationshipsChanged(req.user.id, "follow.deleted");
      sendRelationshipsChanged(target.id, "follow.deleted");
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.unfollow",
        targetType: "user",
        targetId: target.id,
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: result });
    }),
  );

  app.post(
    "/api/social/friend-requests/:targetUserId",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = friendRequestSchema.parse(req.body);
      const target = await getRawUserById(req.params.targetUserId);
      if (!target || target.status !== "active") throw new HttpError(404, "User not found");
      const request = await createFriendRequest({
        requesterUserId: req.user.id,
        targetUserId: target.id,
        message: body.message,
      }).catch((error) => {
        if (error.status === 429) {
          res.set("Retry-After", String(error.details.retryAfterSeconds));
        }
        throw error;
      });
      if (request.notification) {
        sendNotificationChanged(target.id, "friend.request", request.notification);
        sendNotificationChanged(req.user.id, "friend.request.sent");
      }
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.friend_request",
        targetType: "user",
        targetId: target.id,
        payload: { requestId: request.id },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.status(201).json({ data: request });
    }),
  );

  app.post(
    "/api/social/friend-requests/:requestId/accept",
    authenticate,
    asyncHandler(async (req, res) => {
      const request = await acceptFriendRequest({
        requestId: req.params.requestId,
        targetUserId: req.user.id,
      });
      sendNotificationChanged(req.user.id, "friend.request.accepted", {
        id: req.params.requestId,
        kind: "friend.request",
      });
      if (request.notification) {
        sendNotificationChanged(request.notification.userId, "friend.accepted", request.notification);
      }
      sendRelationshipsChanged(req.user.id, "friend.accepted");
      if (request.notification?.userId) {
        sendRelationshipsChanged(request.notification.userId, "friend.accepted");
      }
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.friend_accept",
        targetType: "friend_request",
        targetId: request.id,
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: request });
    }),
  );

  app.post(
    "/api/social/friend-requests/:requestId/reject",
    authenticate,
    asyncHandler(async (req, res) => {
      const request = await rejectFriendRequest({
        requestId: req.params.requestId,
        targetUserId: req.user.id,
      });
      sendNotificationChanged(req.user.id, "friend.request.rejected", {
        id: req.params.requestId,
        kind: "friend.request",
      });
      sendNotificationChanged(request.requesterUserId, "friend.rejected", request.notification);
      sendRelationshipsChanged(req.user.id, "friend.rejected");
      sendRelationshipsChanged(request.requesterUserId, "friend.rejected");
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.friend_reject",
        targetType: "friend_request",
        targetId: request.id,
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: request });
    }),
  );

  app.post(
    "/api/social/friend-requests/:requestId/cancel",
    authenticate,
    asyncHandler(async (req, res) => {
      const request = await cancelFriendRequest({
        requestId: req.params.requestId,
        requesterUserId: req.user.id,
      });
      sendNotificationChanged(request.targetUserId, "friend.request.cancelled", {
        id: req.params.requestId,
        kind: "friend.request",
      });
      sendNotificationChanged(req.user.id, "friend.request.cancelled");
      sendRelationshipsChanged(req.user.id, "friend.cancelled");
      sendRelationshipsChanged(request.targetUserId, "friend.cancelled");
      await createUsageEvent({
        userId: req.user.id,
        eventType: "social.friend_cancel",
        targetType: "friend_request",
        targetId: request.id,
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: request });
    }),
  );

  app.get(
    "/api/social/relationships/:type",
    authenticate,
    asyncHandler(async (req, res) => {
      const { type } = relationshipTypeSchema.parse(req.params);
      const { limit, beforeCreatedAt, beforeRelationId } = relationshipPageSchema.parse(req.query);
      res.json({ data: await listRelationshipProfiles(req.user.id, type, limit, getOnlineUserIds(),
        beforeCreatedAt ? { createdAt: beforeCreatedAt, relationId: beforeRelationId } : null) });
    }),
  );

  app.delete(
    "/api/social/friends/:friendUserId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { friendUserId } = req.params;
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(friendUserId))
        throw new HttpError(400, "用户编号无效。");
      const notification = await removeFriend({ userId: req.user.id, friendUserId });
      if (notification) {
        sendNotificationChanged(friendUserId, "friend.removed", notification);
        sendRelationshipsChanged(req.user.id, "friend.removed");
        sendRelationshipsChanged(friendUserId, "friend.removed");
      }
      res.json({ data: { ok: true } });
    }),
  );

  app.post(
    "/api/social/friends/:friendUserId/thread",
    authenticate,
    asyncHandler(async (req, res) => {
      const windowed = chatHistoryMode.parse(req.query?.history) === "windowed";
      const bundle = await openFriendThread(req.user.id, req.params.friendUserId, getOnlineUserIds(), windowed);
      await recordFriendThreadOpen({
        userId: req.user.id,
        eventType: "social.friend_thread.open",
        targetType: "user",
        targetId: req.params.friendUserId,
        payload: { threadId: bundle.thread.id },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: { ...bundle, messages: bundle.messages.map(publicMessage) } });
    }),
  );
}
