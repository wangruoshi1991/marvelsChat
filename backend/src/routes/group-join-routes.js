import { z } from "zod";
import {
  cancelGroupJoinRequest, decideGroupJoinRequest, getGroupJoinCode, issueGroupJoinCode,
  listApplicantGroupJoinRequests, listGroupJoinTaskRequests, listManagerGroupJoinRequests, previewGroupJoinCode,
  revokeGroupJoinCode, submitGroupJoinRequest,
} from "../group-join-repository.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";

const groupPath = '/api/chat-groups/:groupId';
const applicantPath = '/api/chat-group-join';
const id = z.string().uuid().transform(value => value.toLowerCase());
const codeInput = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
const decisionInput = z.object({ decision: z.enum(['approve', 'reject']) }).strict();
const scanLimit = createRateLimitMiddleware({
  action: 'chat.group.join.scan', limit: 90, windowMs: 60_000, message: '扫码申请过于频繁，请稍后重试。',
});
const issueLimit = createRateLimitMiddleware({
  action: 'chat.group.join.issue', limit: 30, windowMs: 60_000, message: '更新群二维码过于频繁，请稍后重试。',
});

export function registerGroupJoinRoutes(app, { authenticate, asyncHandler, notifyThreadChanges, sendNotificationChanged }) {
  const groupScope = req => ({ userId: req.user.id, groupId: id.parse(req.params.groupId) });
  const send = (res, data, status = 200) => res.set('Cache-Control', 'no-store').status(status).json({ data });
  const notifyManagerQueueChanged = managerIds => {
    for (const userId of managerIds) sendNotificationChanged(userId, 'group.join.queue.changed');
  };

  app.get(`${groupPath}/join-code`, authenticate, asyncHandler(async (req, res) => {
    send(res, await getGroupJoinCode(groupScope(req)));
  }));
  app.post(`${groupPath}/join-code`, authenticate, issueLimit, asyncHandler(async (req, res) => {
    send(res, await issueGroupJoinCode(groupScope(req)), 201);
  }));
  app.delete(`${groupPath}/join-code`, authenticate, asyncHandler(async (req, res) => {
    send(res, await revokeGroupJoinCode(groupScope(req)));
  }));
  app.post(`${applicantPath}/preview`, authenticate, scanLimit, asyncHandler(async (req, res) => {
    send(res, await previewGroupJoinCode({ userId: req.user.id, ...codeInput.parse(req.body) }));
  }));
  app.post(`${applicantPath}/requests`, authenticate, scanLimit, asyncHandler(async (req, res) => {
    const { request, created, managerIds } = await submitGroupJoinRequest({ userId: req.user.id, ...codeInput.parse(req.body) });
    notifyManagerQueueChanged(managerIds);
    send(res, { request }, created ? 201 : 200);
  }));
  app.get(`${applicantPath}/requests`, authenticate, asyncHandler(async (req, res) => {
    const requests = await listApplicantGroupJoinRequests({ userId: req.user.id });
    send(res, { requests });
  }));
  app.get(`${applicantPath}/pending`, authenticate, asyncHandler(async (req, res) => {
    const requests = await listGroupJoinTaskRequests({ userId: req.user.id });
    send(res, { requests });
  }));
  app.post(`${applicantPath}/requests/:requestId/cancel`, authenticate, asyncHandler(async (req, res) => {
    const { request, managerIds } = await cancelGroupJoinRequest({ userId: req.user.id, requestId: id.parse(req.params.requestId) });
    notifyManagerQueueChanged(managerIds);
    send(res, { request });
  }));
  app.get(`${groupPath}/join-requests`, authenticate, asyncHandler(async (req, res) => {
    const requests = await listManagerGroupJoinRequests(groupScope(req));
    send(res, { requests });
  }));
  app.post(`${groupPath}/join-requests/:requestId/decision`, authenticate, asyncHandler(async (req, res) => {
    const { request, recipients, notification, managerIds } = await decideGroupJoinRequest({
      ...groupScope(req),
      requestId: id.parse(req.params.requestId),
      ...decisionInput.parse(req.body),
    });
    notifyThreadChanges(recipients);
    if (notification) sendNotificationChanged(notification.userId, notification.kind, notification);
    notifyManagerQueueChanged(managerIds);
    send(res, { request });
  }));
}
