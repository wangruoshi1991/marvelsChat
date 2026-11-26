import { z } from "zod";
import {
  acknowledgeGroupMessageReceipts,
  getGroupMessageReceiptPreference,
  listGroupMessageReceipts,
  setGroupMessageReceiptPreference,
} from "../group-message-receipts.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";

const id = z.uuid().transform(value => value.toLowerCase());
const params = z.object({ threadId: id });
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const messageIds = (min = 0) => z.array(id).min(min).max(50).transform(ids => [...new Set(ids)]);
const statusSchema = z.object({ messageIds: messageIds(1) }).strict();
const ackSchema = z.object({
  deliveredMessageIds: messageIds(),
  readMessageIds: messageIds(),
  readPreferenceRevision: revision.optional(),
}).strict().refine(data => data.deliveredMessageIds.length + data.readMessageIds.length > 0);
const preferenceSchema = z.object({
  shareReadReceipts: z.boolean(),
  baseRevision: revision,
}).strict();

export function registerGroupMessageReceiptRoutes(app, { authenticate, asyncHandler }) {
  const limit = createRateLimitMiddleware({
    action: "chat.group.message.receipts", limit: 120, windowMs: 60_000,
    message: "回执同步过于频繁，请稍后重试。",
  });
  for (const [method, suffix, schema, operation] of [
    ["get", "preference", null, getGroupMessageReceiptPreference],
    ["patch", "preference", preferenceSchema, setGroupMessageReceiptPreference],
    ["post", "ack", ackSchema, acknowledgeGroupMessageReceipts],
    ["post", "status", statusSchema, listGroupMessageReceipts],
  ]) {
    app[method](`/api/threads/:threadId/group-message-receipts/${suffix}`,
      (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); },
      authenticate, limit, asyncHandler(async (req, res) => {
        const { threadId } = params.parse(req.params);
        const input = schema?.parse(req.body);
        res.json({ data: await operation({ ...input, userId: req.user.id, threadId }) });
      }));
  }
}
