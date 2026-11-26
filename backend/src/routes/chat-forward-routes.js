import { z } from "zod";
import { forwardChatMessage, forwardMergedChatMessages, getMergedChatForward } from "../chat-forward-repository.js";
import { HttpError } from "../http-error.js";
import { publicMergedForwardItems, publicMessage } from "../public-message.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { notifyMessageRevival, notifyThreadMessage } from "../thread-management-events.js";

const uuid = z.uuid().transform(value => value.toLowerCase());
const threadInput = z.object({ threadId: uuid }).strict();
const input = threadInput.extend({
  messageId: uuid,
}).strict();
const forwardBody = z.object({
  targetThreadId: uuid,
  clientMessageId: uuid,
}).strict();
const mergedBody = forwardBody.extend({
  messageIds: z.array(uuid).min(2).max(20).refine(ids => new Set(ids).size === ids.length, "Messages must be unique"),
}).strict();
const limitForwarding = createRateLimitMiddleware({
  action: "chat.message.forward",
  limit: 60,
  windowMs: 60 * 60 * 1000,
  message: "转发过于频繁，请稍后重试。",
});

export function registerChatForwardRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser }) {
  function respondWithForward(res, userId, result) {
    if (!result.reused) notifyMessageRevival(sendRealtimeToUser, userId, result.message);
    for (const delivery of result.deliveries) {
      notifyThreadMessage(sendRealtimeToUser, delivery.userId, delivery.message);
    }
    res.set("Cache-Control", "private, no-store").status(result.reused ? 200 : 201).json({
      data: { messages: [publicMessage(result.message)] },
    });
  }

  app.post(
    "/api/threads/:threadId/messages/:messageId/forward",
    authenticate,
    limitForwarding,
    asyncHandler(async (req, res) => {
      const result = await forwardChatMessage({
        user: req.user,
        ...input.parse(req.params),
        ...forwardBody.parse(req.body),
      });
      respondWithForward(res, req.user.id, result);
    }),
  );
  app.post(
    "/api/threads/:threadId/messages/forward-merged",
    authenticate,
    limitForwarding,
    asyncHandler(async (req, res) => {
      const result = await forwardMergedChatMessages({
        user: req.user,
        ...threadInput.parse(req.params),
        ...mergedBody.parse(req.body),
      });
      respondWithForward(res, req.user.id, result);
    }),
  );
  app.get(
    "/api/threads/:threadId/messages/:messageId/merged-forward",
    authenticate,
    asyncHandler(async (req, res) => {
      const record = await getMergedChatForward({
        userId: req.user.id,
        ...input.parse(req.params),
      });
      const items = publicMergedForwardItems(record);
      if (!items) throw new HttpError(404, "聊天记录不存在。", { code: "CHAT_FORWARD_NOT_FOUND" });
      res.set("Cache-Control", "private, no-store").json({ data: { items } });
    }),
  );
}
