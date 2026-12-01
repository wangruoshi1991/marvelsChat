import { z } from "zod";
import { listChatImages, listChatSearchSenders, searchChatMessages } from "../chat-message-search.js";

const paramsSchema = z.object({ threadId: z.uuid().transform((value) => value.toLowerCase()) });
const searchText = z.string().trim().min(1).max(200).refine((value) => !value.includes("\u0000"));
const cursor = z.string().max(240).regex(/^[A-Za-z0-9_-]+$/).optional();
const limit = z.int().min(1).max(50).default(30);
const dateTime = z.iso.datetime({ offset: true })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/)
  .transform((value, context) => {
    const milliseconds = Date.parse(value);
    const canonical = Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : "";
    if (!/^[0-9]{4}-/.test(canonical) || canonical.startsWith("0000-")) {
      context.issues.push({ code: "custom", message: "Invalid search date", input: value });
      return z.NEVER;
    }
    const fraction = value.match(/\.(\d+)/)?.[1] ?? "";
    return canonical.replace(/Z$/, fraction.padEnd(6, "0").slice(3) + "Z");
  });
const bodySchema = z.object({
  q: searchText.optional(),
  startAt: dateTime.optional(),
  endBefore: dateTime.optional(),
  senderUserId: z.uuid().transform((value) => value.toLowerCase()).optional(),
  attachmentKind: z.enum(["image", "video", "audio", "file"]).optional(),
  limit,
  cursor,
}).strict()
  .refine(({ q, startAt, endBefore, senderUserId, attachmentKind }) =>
    Boolean(q || startAt || endBefore || senderUserId || attachmentKind), "Choose at least one search criterion")
  .refine(({ startAt, endBefore }) => !startAt || !endBefore || startAt < endBefore, "Invalid search date range");
const senderQuerySchema = z.object({
  q: searchText.optional(),
  cursor,
  limit: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(limit).optional().default(30),
}).strict();
const imageQuerySchema = z.object({
  around: z.uuid().transform(value => value.toLowerCase()).optional(),
  direction: z.enum(["older", "newer"]).optional(),
  cursor,
  limit: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(z.int().min(1).max(24))
    .optional().transform(value => value ?? 8),
}).strict().refine(({ around, direction, cursor }) =>
  around ? !direction && !cursor : Boolean(direction && cursor),
  "Choose an image message or a direction and cursor");

const privateSearchResponse = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
};

export function registerChatMessageSearchRoutes(app, { authenticate, asyncHandler }) {
  const path = "/api/threads/:threadId/messages/search";
  app.get(
    "/api/threads/:threadId/messages/images",
    privateSearchResponse,
    authenticate,
    asyncHandler(async (req, res) => {
      const { threadId } = paramsSchema.parse(req.params);
      const input = imageQuerySchema.parse(req.query);
      const data = await listChatImages({ userId: req.user.id, threadId, ...input });
      res.json({ data });
    }),
  );
  app.post(
    path,
    privateSearchResponse,
    authenticate,
    asyncHandler(async (req, res) => {
      const { threadId } = paramsSchema.parse(req.params);
      const input = bodySchema.parse(req.body);
      const data = await searchChatMessages({ userId: req.user.id, threadId, ...input });
      res.json({ data });
    }),
  );
  app.get(
    `${path}/senders`,
    privateSearchResponse,
    authenticate,
    asyncHandler(async (req, res) => {
      const { threadId } = paramsSchema.parse(req.params);
      const input = senderQuerySchema.parse(req.query);
      const data = await listChatSearchSenders({ userId: req.user.id, threadId, ...input });
      res.json({ data });
    }),
  );
}
