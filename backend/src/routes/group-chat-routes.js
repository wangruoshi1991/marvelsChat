import { z } from "zod";
import { chatHistoryMode } from "../chat-message-history.js";
import { acknowledgeGroupAnnouncement, getGroupAnnouncement } from "../group-announcement-repository.js";
import {
  createGroupChat, disbandGroupChat, getGroupDetails, getGroupMembers, inviteGroupMembers, leaveGroupChat, removeGroupMember,
  transferGroupOwnership, updateGroupDetails, updateGroupMemberMute, updateGroupMemberRole, updateOwnGroupNickname,
} from "../group-chat-repository.js";
import { clearGroupMessagePin, getGroupMessagePin, setGroupMessagePin } from "../group-message-pin-repository.js";
import { HttpError } from "../http-error.js";
import { getFirstUnreadGroupMention } from "../message-repository.js";
import { publicMessage } from "../public-message.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { registerGroupJoinRoutes } from "./group-join-routes.js";

const groupPath = '/api/chat-groups/:groupId';
const memberPath = `${groupPath}/members/:userId`;
const announcementPath = `${groupPath}/announcement`;
const pinPath = '/api/threads/:threadId/group-pin';
const id = z.string().uuid().transform(value => value.toLowerCase());
const title = z.string().trim().min(1).max(80);
const baseRevision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const createSchema = z.object({ title, memberUserIds: z.array(id).min(2).max(49), idempotencyKey: id }).strict();
const updateSchema = z.object({
  baseRevision, title: title.optional(), announcement: z.string().trim().max(500).optional(),
}).strict().refine(input => input.title !== undefined || input.announcement !== undefined, "请选择要更新的群资料。");
const nicknameSchema = z.object({ baseRevision, nickname: z.string() }).strict()
  .transform(({ nickname, ...input }) => {
    const cleanNickname = nickname.trim();
    if (cleanNickname.length > 30 || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(nickname))
      throw new HttpError(400, "群内昵称限 30 个字符，且不能包含换行或控制字符。", { code: "GROUP_NICKNAME_INVALID" });
    return { ...input, nickname: cleanNickname };
  });
const inviteSchema = z.object({ baseRevision, memberUserIds: z.array(id).min(1).max(49) }).strict();
const removeSchema = z.object({ baseRevision }).strict();
const roleSchema = z.object({ baseRevision, role: z.enum(['admin', 'member']) }).strict();
const muteSchema = z.object({ baseRevision, duration: z.enum(['10m', '1h', '24h', '7d', 'clear']) }).strict();
const transferSchema = z.object({ baseRevision, userId: id }).strict()
  .transform(({ baseRevision, userId }) => ({ baseRevision, memberUserId: userId }));
const pinRevision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const clearPinSchema = z.object({ baseRevision: pinRevision }).strict();
const setPinSchema = clearPinSchema.extend({ messageId: id, duration: z.enum(['24h', '7d', 'indefinite']) });
const readAnnouncementSchema = z.object({ version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }).strict();
const createLimit = createRateLimitMiddleware({ action: 'chat.group.create', limit: 30, windowMs: 3600000, message: '创建群聊过于频繁，请稍后重试。' });
const privateThreadResponse = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};

export function registerGroupChatRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser, sendNotificationChanged }) {
  const notifyThreadChanges = recipients => {
    for (const userId of recipients) sendRealtimeToUser(userId, { type: 'threads.changed' });
  };
  const groupScope = req => ({ userId: req.user.id, groupId: id.parse(req.params.groupId) });
  const threadScope = req => ({ userId: req.user.id, threadId: id.parse(req.params.threadId) });
  const sendGroupDetails = (res, group) => res.set('Cache-Control', 'no-store').json({ data: group });
  const withGroupUpdate = (schema, operation) => asyncHandler(async (req, res) => {
    const result = await operation({ ...groupScope(req), ...schema.parse(req.body) }, req);
    notifyThreadChanges(result.recipients);
    sendGroupDetails(res, result.group);
  });
  const withPinUpdate = (schema, operation) => asyncHandler(async (req, res) => {
    const { state, recipients } = await operation({ ...threadScope(req), ...schema.parse(req.body) });
    notifyThreadChanges(recipients);
    res.json({ data: state });
  });

  app.post('/api/chat-groups', authenticate, createLimit, asyncHandler(async (req, res) => {
    const windowed = chatHistoryMode.parse(req.query?.history) === "windowed";
    const result = await createGroupChat({ userId: req.user.id, windowed, ...createSchema.parse(req.body) });
    if (result.created) notifyThreadChanges(result.recipients);
    res.status(result.created ? 201 : 200).json({ data: { thread: result.thread, messages: result.messages.map(publicMessage) } });
  }));
  app.get(groupPath, authenticate, asyncHandler(async (req, res) => {
    sendGroupDetails(res, await getGroupDetails(groupScope(req)));
  }));
  app.get(`${groupPath}/members`, authenticate, asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ data: await getGroupMembers(groupScope(req)) });
  }));
  app.get(announcementPath, privateThreadResponse, authenticate, asyncHandler(async (req, res) => {
    res.json({ data: await getGroupAnnouncement(groupScope(req)) });
  }));
  app.post(`${announcementPath}/read`, privateThreadResponse, authenticate, asyncHandler(async (req, res) => {
    const result = await acknowledgeGroupAnnouncement({ ...groupScope(req), ...readAnnouncementSchema.parse(req.body) });
    notifyThreadChanges(result.recipients);
    res.json({ data: result.state });
  }));
  app.patch(groupPath, authenticate, withGroupUpdate(updateSchema, updateGroupDetails));
  app.patch(`${groupPath}/nickname`, authenticate, withGroupUpdate(nicknameSchema, updateOwnGroupNickname));
  app.post(`${groupPath}/members`, authenticate, withGroupUpdate(inviteSchema, inviteGroupMembers));
  app.delete(memberPath, authenticate, withGroupUpdate(removeSchema, (input, req) =>
    removeGroupMember({ ...input, memberUserId: id.parse(req.params.userId) })));
  app.patch(memberPath, authenticate, withGroupUpdate(roleSchema, (input, req) =>
    updateGroupMemberRole({ ...input, memberUserId: id.parse(req.params.userId) })));
  app.patch(`${memberPath}/mute`, authenticate, withGroupUpdate(muteSchema, (input, req) =>
    updateGroupMemberMute({ ...input, memberUserId: id.parse(req.params.userId) })));
  app.post(`${groupPath}/ownership`, authenticate, withGroupUpdate(transferSchema, transferGroupOwnership));
  app.delete(`${groupPath}/membership`, authenticate, asyncHandler(async (req, res) => {
    const { recipients, ...result } = await leaveGroupChat(groupScope(req));
    notifyThreadChanges(recipients);
    res.set('Cache-Control', 'no-store').json({ data: result });
  }));
  app.delete(`${groupPath}/disband`, authenticate, asyncHandler(async (req, res) => {
    const { recipients, notifications, managerIds, ...result } = await disbandGroupChat({
      ...groupScope(req), ...removeSchema.parse(req.body),
    });
    notifyThreadChanges(recipients);
    for (const notice of notifications) sendNotificationChanged(notice.userId, notice.kind, notice);
    for (const managerId of managerIds) sendNotificationChanged(managerId, 'group.join.queue.changed');
    res.set('Cache-Control', 'no-store').json({ data: result });
  }));
  app.get('/api/threads/:threadId/unread-mentions/first', privateThreadResponse, authenticate, asyncHandler(async (req, res) => {
    res.json({ data: await getFirstUnreadGroupMention(threadScope(req)) });
  }));
  app.get(pinPath, privateThreadResponse, authenticate, asyncHandler(async (req, res) => {
    res.json({ data: await getGroupMessagePin(threadScope(req)) });
  }));
  app.put(pinPath, privateThreadResponse, authenticate, withPinUpdate(setPinSchema, setGroupMessagePin));
  app.delete(pinPath, privateThreadResponse, authenticate, withPinUpdate(clearPinSchema, clearGroupMessagePin));
  registerGroupJoinRoutes(app, { authenticate, asyncHandler, notifyThreadChanges, sendNotificationChanged });
}
