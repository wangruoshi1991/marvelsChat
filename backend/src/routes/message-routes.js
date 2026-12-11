import crypto from "crypto";
import { z } from "zod";
import { getAgent, listAgents } from "../../../agents/registry.js";
import { listRegisteredAgentsWithCatalogue } from "../agent-catalog-repository.js";
import { assertAgentExecutionMode, chatImageAIAvailable, runAgent } from "../agent-runtime.js";
import { config } from "../config.js";
import { HttpError } from "../http-error.js";
import { chatHistoryQuerySchema, listChatHistory } from "../chat-message-history.js";
import {
  requireChatContentContract,
  requireAIClientContract,
  requireAgentWorkspaceContract,
  requireUIPreferencesContract,
  requestsAlbumChatDelivery,
  requestsAlbumChanges,
  requestsWorkspacePlan,
} from "../ai-client-contract.js";
import { applyRateLimitResult, createInMemoryRateLimiter, createRateLimitMiddleware } from "../rate-limit-service.js";
import { query, withTransaction } from "../db.js";
import {
  assertAgentAvailable,
  assertCurrentAgentAccess,
  buildAgentAppContext,
  agentScopesMatchDeclaration,
  assertAgentProductEntitlement,
} from "../ai-agent-access.js";
import { readAIChatImage, resolveAIContextReferences } from "../ai-context.js";
import { getAITask } from "../ai-task-repository.js";
import { getAlbumChatMediaArtifact, submitAgentWorkspace } from "../agent-workspace-service.js";
import { createWorkspaceDiscussionService } from "../workspace-discussion-service.js";
import { readContributionDiscussion } from "../contribution-discussion-reader.js";
import { createSpecialistMessageService } from "../specialist-message-service.js";
import {
  assertMatchingMessageRetry,
  messageRequestFingerprint,
} from "../message-request.js";
export {
  assertMatchingMessageRetry,
  messageRequestFingerprint,
} from "../message-request.js";
import {
  buildButlerDispatchContext,
  validateButlerDispatch,
  resolveButlerRequestMessages,
  buildButlerWorkspaceGoal,
} from "../butler-dispatch.js";
import { publicMessage } from "../public-message.js";
import { resolveCustomStickerForMessage } from "../custom-sticker-service.js";
import { resolveChatAttachmentsForMessage } from "../chat-attachment-service.js";
import { sendGroupMessage } from "../group-chat-repository.js";
import { registerChatForwardRoutes } from "./chat-forward-routes.js";
import { notifyMessageRevival, notifyThreadManagement, notifyThreadMessage } from "../thread-management-events.js";
import { uiPreferenceService } from "../ui-preference-service.js";
export {
  assertAgentAvailable,
  buildAgentAppContext,
} from "../ai-agent-access.js";
import { mediaRetrievalRepository } from "../media-retrieval-default-service.js";
import { listStationMediaAssetsByIdsForUser } from "../station-library-repository.js";
import {
  addMessageToThreadOnce,
  clearThreadHistoryForUser,
  completeAgentMessageOnce,
  deleteMessageForUser,
  deleteMessagesForUser,
  getAgentResultForInput,
  getMessageByClientId,
  getMessageForUser,
  getThreadForUser,
  getThreadStateForUser,
  hideThreadForUser,
  listMessagesForThreadSince,
  listMessagesForThreads,
  listAgentHistoryBeforeInput,
  listRecentMessagesForThread,
  markThreadReadForUser,
  mirrorDirectMessageToPeer,
  recallMessageForUser,
  recordDiscardedUIAgentMessageReceipt,
  setThreadPreferencesForUser,
} from "../message-repository.js";
import {
  createUsageEvent,
  getAgentContextForUser,
  hashRequestIp,
} from "../repositories.js";
import {
  incrementalMessagesSchema,
  messageSchema,
  threadPreferencesSchema,
} from "../schemas.js";

const defaultLogger = {
  error: (entry) => console.error(JSON.stringify(entry)),
};
const batchDeleteParams = z.object({ threadId: z.uuid() });
const stateRevision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const destructiveThreadBody = z.object({ baseRevision: stateRevision }).strict();
const batchDeleteBody = z.object({
  messageIds: z.array(z.uuid()).min(1).max(20).refine(
    (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
    "Message IDs must be distinct",
  ),
}).strict();
const recallBody = z.object({ mode: z.literal("moderation").optional() }).strict();

const agentRuntimeFailureCode = "AGENT_RUNTIME_FAILED";
const minute = 60 * 1000;
const hour = 60 * minute;
const staleAgentMessageMs = Math.max(
  2 * 60 * 1000,
  config.newApi.timeoutMs + 30 * 1000,
);
const agentFailureReply =
  "模型服务暂时没有返回。请稍后再试，或让管理员检查后端模型配置。";

export function uiPreferenceFailureReply(error, language) {
  const english = language === "en";
  if (error?.details?.code === "UI_PREFERENCE_NO_CHANGE") {
    return english
      ? "There are no applicable interface changes. Please describe a different adjustment."
      : "当前界面没有可应用的变化，请换一种方式描述需求。";
  }
  if (["UI_AGENT_INVALID_RESPONSE", "UI_AGENT_EMPTY_RESPONSE"].includes(error?.details?.code)) {
    return english
      ? "The interface suggestion could not be validated. Please rephrase your request and retry."
      : "界面调整建议无效，请调整描述后重试。";
  }
  return null;
}
const agentMessageCreateLimit = createRateLimitMiddleware({
  action: "agent.message.send",
  limit: 120,
  windowMs: hour,
  message: "Agent 消息发送过于频繁，请稍后再试。",
});
const chatThreadSendLimiter = createInMemoryRateLimiter({ limit: 30, windowMs: minute });
const chatUserSendLimiter = createInMemoryRateLimiter({ limit: 600, windowMs: hour });
const chatSendLimitMessage = "聊天消息发送过于频繁，请稍后再试。";

export function resetChatMessageSendLimitsForTests() {
  chatThreadSendLimiter.reset();
  chatUserSendLimiter.reset();
}

function enforceChatMessageCreateLimit(userId, threadId, res) {
  const threadKey = `${userId}:${threadId}`;
  const threadLimit = chatThreadSendLimiter.peek(threadKey);
  if (!threadLimit.limited) {
    const userLimit = chatUserSendLimiter.check(userId);
    if (userLimit.limited) {
      applyRateLimitResult(res, { action: "chat.message.send.user", message: chatSendLimitMessage, result: userLimit });
    }
  }
  applyRateLimitResult(res, {
    action: "chat.message.send.thread",
    message: chatSendLimitMessage,
    result: threadLimit.limited ? threadLimit : chatThreadSendLimiter.check(threadKey),
  });
}

function enforceAgentMessageCreateLimit(req, res) {
  let nextError = null;
  agentMessageCreateLimit(req, res, (error) => {
    nextError = error || null;
  });
  if (nextError) throw nextError;
}

export function agentRuntimeFailureDiagnostic(error) {
  const status = Number(error?.status);
  return {
    code: agentRuntimeFailureCode,
    errorName:
      typeof error?.name === "string" && error.name.trim()
        ? error.name.trim().slice(0, 80)
        : "Error",
    status:
      Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500,
  };
}

function assertMatchingPeerMirror(message, fingerprint, senderUserId) {
  if (
    message.metadata?.source !== "direct" ||
    message.metadata?.senderUserId !== senderUserId ||
    message.metadata?.requestFingerprint !== fingerprint
  ) {
    throw new HttpError(409, "Client message ID conflicts with a peer message");
  }
}

// Recheck access to the current message, Agent, consent epoch and assets. New
// chat deliveries also bind the result to the workspace's verified asset set.
export async function getAuthorizedMediaResults({
  userId,
  threadId,
  messageId,
  getMessage = getMessageForUser,
  queryFn = query,
  retrievalRepository = mediaRetrievalRepository,
  listAssets = listStationMediaAssetsByIdsForUser,
  loadAgent = getAgent,
  getChatMediaArtifact = getAlbumChatMediaArtifact,
}) {
  const message = await getMessage({ userId, threadId, messageId });
  if (!message || message.senderType !== "agent" || message.deletedAt || message.recalledAt) {
    throw new HttpError(404, "Message not found");
  }
  const delivery = message.metadata?.albumAssistant;
  if (delivery?.workspaceId && delivery.outcome !== "found") return [];
  const access = await queryFn(
    "SELECT enabled, granted_scopes FROM user_agents WHERE user_id = ? AND agent_id = 'album-manager'",
    [userId],
  );
  const profile = await retrievalRepository.getMediaRetrievalProfile({
    userId,
  });
  const agent = await loadAgent("album-manager");
  if (
    profile?.indexState !== "enabled" ||
    profile.consentVersion !== "media-retrieval-consent-v1" ||
    !access[0]?.enabled ||
    !agentScopesMatchDeclaration(agent, access[0].granted_scopes)
  ) {
    throw new HttpError(
      403,
      "相册 Agent 授权已撤回或范围已变化，请在“我”重新确认 Agent 权限。",
      { code: "AI_ACCESS_REVOKED" },
    );
  }
  await assertAgentProductEntitlement({ userId, agent, queryFn });
  const artifact = delivery?.workspaceId
    ? await getChatMediaArtifact({ userId, threadId, workspaceId: delivery.workspaceId })
    : null;
  const runIds = artifact?.retrievalRunIds ?? delivery?.retrievalRunIds ?? [];
  const responses = await Promise.all(
    runIds.slice(0, 1).map((agentRunId) =>
      retrievalRepository.getMediaRetrievalSearchResponse({
        userId,
        agentRunId,
      }),
    ),
  );
  const allowedAssets = artifact && new Map(artifact.assets.map(asset => [asset.id, asset]));
  const results = responses.flatMap((response) => response?.results || []).filter(result => {
    if (!allowedAssets) return true;
    const match = allowedAssets.get(result.mediaAssetId);
    return match?.kind === result.kind && match.matchedFrameTimestampMs === result.matchedFrameTimestampMs;
  });
  const assets = await listAssets({
    userId,
    mediaAssetIds: results.map((result) => result.mediaAssetId),
  });
  const live = new Map(
    assets
      .filter((asset) => asset.status === "uploaded")
      .map((asset) => [asset.id, asset]),
  );
  return results.filter(
    (result) => live.get(result.mediaAssetId)?.kind === result.kind,
  );
}

export function registerMessageRoutes(
  app,
  {
    authenticate,
    asyncHandler,
    getOnlineUserIds,
    sendRealtimeToUser,
    logger = defaultLogger,
    retrievalRepository = mediaRetrievalRepository,
    runAgentRuntime = runAgent,
    uiPreferences = uiPreferenceService,
  },
) {
  registerChatForwardRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser });
  const broadcastDeletedMessages = (userId, threadId, messageIds) => {
    if (!messageIds.length) return;
    sendRealtimeToUser(userId, { type: "thread.messages.deleted", threadId, messageIds });
  };
  const discussWorkspace = createWorkspaceDiscussionService({
    runAgentRuntime,
  });
  const sendSpecialistMessage = createSpecialistMessageService({
    runAgentRuntime,
  });
  app.get(
    "/api/threads/:threadId/messages/:messageId/contribution-discussion",
    authenticate,
    asyncHandler(async (req, res) => {
      requireAIClientContract(req);
      requireAgentWorkspaceContract(req);
      const data = await readContributionDiscussion({ userId: req.user.id, threadId: req.params.threadId, messageId: req.params.messageId });
      res.set("Cache-Control", "no-store").json({ data });
    }),
  );
  app.get(
    "/api/threads/:threadId/messages/:messageId/media-results",
    authenticate,
    asyncHandler(async (req, res) => {
      const data = await getAuthorizedMediaResults({
        userId: req.user.id,
        threadId: req.params.threadId,
        messageId: req.params.messageId,
        retrievalRepository,
      });
      res.set("Cache-Control", "private, no-store").json({ data });
    }),
  );

  app.get(
    "/api/threads/:threadId/messages/history",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    authenticate,
    asyncHandler(async (req, res) => {
      const threadId = z.uuid().parse(req.params.threadId).toLowerCase();
      const input = chatHistoryQuerySchema.parse(req.query);
      const data = await listChatHistory({
        userId: req.user.id, threadId, ...input, around: input.around?.toLowerCase(),
      });
      res.json({ data });
    }),
  );

  app.get(
    "/api/threads/:threadId/messages",
    authenticate,
    asyncHandler(async (req, res) => {
      const thread = await getThreadForUser(
        req.user.id,
        req.params.threadId,
        getOnlineUserIds(),
      );
      if (!thread) throw new HttpError(404, "Thread not found");
      const { after } = incrementalMessagesSchema.parse(req.query);
      const messages = after
        ? await listMessagesForThreadSince(
            req.user.id,
            req.params.threadId,
            after,
          )
        : (await listMessagesForThreads(req.user.id, [req.params.threadId]))[
            req.params.threadId
          ] || [];
      if (thread.agentId === "album-manager") res.set("Cache-Control", "private, no-store");
      res.json({ data: messages.map(publicMessage) });
    }),
  );

  app.get(
    "/api/threads/:threadId/state",
    authenticate,
    asyncHandler(async (req, res) => {
      res.json({ data: await getThreadStateForUser(req.user.id, req.params.threadId) });
    }),
  );

  app.post(
    "/api/threads/:threadId/read",
    authenticate,
    asyncHandler(async (req, res) => {
      const { readThrough, baseRevision } = z.object({
        readThrough: stateRevision.optional(),
        baseRevision: stateRevision.optional(),
      }).strict().parse(req.body ?? {});
      const { state, changed } = await markThreadReadForUser(req.user.id, req.params.threadId, readThrough, baseRevision);
      if (changed) notifyThreadManagement(sendRealtimeToUser, req.user.id, req.params.threadId, state);
      res.json({ data: { ok: true, ...state } });
    }),
  );

  app.patch(
    "/api/threads/:threadId/preferences",
    authenticate,
    asyncHandler(async (req, res) => {
      const preferences = threadPreferencesSchema.parse(req.body);
      const state = await setThreadPreferencesForUser(
        req.user.id,
        req.params.threadId,
        preferences,
      );
      notifyThreadManagement(sendRealtimeToUser, req.user.id, req.params.threadId, state);
      res.set("Cache-Control", "private, no-store").json({ data: state });
    }),
  );

  for (const [action, mutate] of [
    ["hide", hideThreadForUser],
    ["clear-history", clearThreadHistoryForUser],
  ]) {
    app.post(
      `/api/threads/:threadId/${action}`,
      authenticate,
      asyncHandler(async (req, res) => {
        const threadId = z.uuid().parse(req.params.threadId).toLowerCase();
        const { baseRevision } = destructiveThreadBody.parse(req.body);
        const state = await mutate(req.user.id, threadId, baseRevision);
        notifyThreadManagement(sendRealtimeToUser, req.user.id, threadId, state);
        res.set("Cache-Control", "private, no-store").json({ data: state });
      }),
    );
  }

  app.delete(
    "/api/threads/:threadId/messages/:messageId",
    authenticate,
    asyncHandler(async (req, res) => {
      const removed = await deleteMessageForUser({
        userId: req.user.id,
        threadId: req.params.threadId,
        messageId: req.params.messageId,
      });
      if (!removed.already_deleted && !removed.agent_id && (removed.kind === "direct" || removed.kind === "group")) {
        broadcastDeletedMessages(req.user.id, removed.thread_id, [removed.id]);
        if (removed.was_mention)
          sendRealtimeToUser(req.user.id, { type: "threads.changed" });
      }
      res.json({ data: { ok: true } });
    }),
  );

  app.post(
    "/api/threads/:threadId/messages/batch-delete",
    authenticate,
    asyncHandler(async (req, res) => {
      const { threadId } = batchDeleteParams.parse(req.params);
      const { messageIds } = batchDeleteBody.parse(req.body);
      const normalizedThreadId = threadId.toLowerCase();
      const results = await deleteMessagesForUser({
        userId: req.user.id,
        threadId: normalizedThreadId,
        messageIds: messageIds.map((id) => id.toLowerCase()),
      });
      const deletedIds = results.filter(({ status }) => status === "deleted").map(({ messageId }) => messageId);
      broadcastDeletedMessages(req.user.id, normalizedThreadId, deletedIds);
      if (results.some(result => result.wasMention))
        sendRealtimeToUser(req.user.id, { type: "threads.changed" });
      res.set("Cache-Control", "no-store").json({
        data: {
          results: results.map(({ status }, index) => ({ messageId: messageIds[index], status })),
        },
      });
    }),
  );

  app.post(
    "/api/threads/:threadId/messages/:messageId/recall",
    authenticate,
    asyncHandler(async (req, res) => {
      const { mode } = recallBody.parse(req.body === undefined ? {} : req.body);
      const result = await recallMessageForUser({
        userId: req.user.id,
        threadId: req.params.threadId,
        messageId: req.params.messageId,
        mode,
      });
      const mentionedUsers = new Set(result.mentionedUserIds);
      const changedThreads = new Set(result.groupPinChangedUserIds);
      if (result.originalChanged) {
        sendRealtimeToUser(req.user.id, {
          type: "thread.message.updated",
          threadId: result.message.threadId,
          message: publicMessage(result.message),
        });
        if (mentionedUsers.has(req.user.id))
          changedThreads.add(req.user.id);
      }
      if (result.peerUserId && result.peerMessage) {
        sendRealtimeToUser(result.peerUserId, {
          type: "thread.message.updated",
          threadId: result.peerMessage.threadId,
          message: publicMessage(result.peerMessage),
        });
      }
      for (const delivery of result.groupDeliveries || []) {
        sendRealtimeToUser(delivery.userId, {
          type: "thread.message.updated",
          threadId: delivery.message.threadId,
          message: publicMessage(delivery.message),
        });
        if (mentionedUsers.has(delivery.userId))
          changedThreads.add(delivery.userId);
      }
      for (const delivery of result.quoteDeliveries || []) {
        sendRealtimeToUser(delivery.userId, {
          type: "thread.message.updated",
          threadId: delivery.message.threadId,
          message: publicMessage(delivery.message),
        });
      }
      for (const userId of changedThreads) sendRealtimeToUser(userId, { type: "threads.changed" });
      res.json({ data: { message: publicMessage(result.message) } });
    }),
  );

  app.post(
    "/api/threads/:threadId/messages",
    authenticate,
    asyncHandler(async (req, res) => {
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) {
        if (parsed.error.issues.some(issue => issue.path[0] === "mentions"))
          throw new HttpError(400, "群聊提及的格式无效。", { code: "GROUP_MENTION_INVALID" });
        throw parsed.error;
      }
      const body = parsed.data;
      const thread = await getThreadForUser(
        req.user.id,
        req.params.threadId,
        getOnlineUserIds(),
      );
      if (!thread) throw new HttpError(404, "Thread not found");
      if (body.mentions?.length && (thread.kind !== "group" || thread.agentId))
        throw new HttpError(400, "提及成员仅支持普通群聊。", { code: "GROUP_MENTION_UNSUPPORTED" });
      if (thread.agentId && body.stickerId) {
        throw new HttpError(400, "自定义表情仅支持普通聊天。", { code: "CUSTOM_STICKER_AGENT_UNSUPPORTED" });
      }
      if (thread.agentId && body.attachmentIds.length) {
        throw new HttpError(400, "Agent会话请使用素材引用；语音可先转成文字后发送。", {
          code: "AGENT_ATTACHMENT_REFERENCE_REQUIRED",
        });
      }
      if (body.contentPreviewContext && thread.agentId !== "comic-diary") throw new HttpError(400,"此会话不支持创作预览续作。",{code:"SPECIALIST_CONTEXT_INVALID"});
      if (thread.agentId === "album-manager" || body.contextRefs.length)
        requireAIClientContract(req);
      const isUIAgent = thread.agentId === "ui-agent";
      if (isUIAgent) {
        requireAIClientContract(req);
        requireUIPreferencesContract(req);
        if (!body.clientMessageId || body.contextRefs.length || body.attachmentIds.length ||
            body.workspaceContext || body.agentContextReset !== undefined || body.butlerContextReset !== undefined) {
          throw new HttpError(400, "UI Agent 仅接受带消息标识的界面调整文字，请移除附件和任务引用后重试。", { code: "UI_PREFERENCE_MESSAGE_INVALID" });
        }
        if (body.content.length > 1200) {
          throw new HttpError(422, "界面调整描述超过1200字，请精简后重试。", { code: "UI_PREFERENCE_INSTRUCTION_TOO_LONG" });
        }
      }
      const clientMessageId = body.clientMessageId || crypto.randomUUID();
      const requestFingerprint = messageRequestFingerprint(body);
      const admitNewMessage = () => enforceChatMessageCreateLimit(req.user.id, thread.id, res);
      if (thread.kind === "group") {
        if (body.contextRefs.length || body.workspaceContext || body.clientContext || body.butlerContextReset !== undefined || body.agentContextReset !== undefined)
          throw new HttpError(400, "群聊消息不能包含 Agent 执行上下文。");
        let replyMetadata = {};
        if (body.replyToMessageId) {
          const target = await getMessageForUser({ userId: req.user.id, threadId: thread.id, messageId: body.replyToMessageId });
          if (!target || target.recalledAt) throw new HttpError(404, "回复目标不存在或已撤回。");
          replyMetadata = { replyTo: { messageId: target.id, senderName: target.senderName, content: target.content.slice(0, 200) } };
        }
        const attachments = await resolveChatAttachmentsForMessage({
          userId: req.user.id,
          threadId: thread.id,
          attachmentIds: body.attachmentIds,
        });
        const priorStickerMessage = body.stickerId ? await getMessageByClientId({ userId:req.user.id, threadId:thread.id, clientMessageId, source:"app" }) : null;
        if (priorStickerMessage) assertMatchingMessageRetry(priorStickerMessage, requestFingerprint);
        const sticker = body.stickerId
          ? (priorStickerMessage ? priorStickerMessage.metadata?.sticker : await resolveCustomStickerForMessage({userId:req.user.id,threadId:thread.id,stickerId:body.stickerId}))
          : null;
        const result = await sendGroupMessage({
          userId: req.user.id,
          threadId: thread.id,
          content: body.content,
          clientMessageId,
          requestFingerprint,
          mentions: body.mentions,
          metadata: { ...replyMetadata, ...(attachments.length ? { attachments } : {}), ...(sticker ? {sticker} : {}) },
          admitNewMessage,
        });
        if (!result.reused) {
          notifyMessageRevival(sendRealtimeToUser, req.user.id, result.message);
          for (const delivery of result.deliveries) {
            notifyThreadMessage(sendRealtimeToUser, delivery.userId, delivery.message);
            if (delivery.message.metadata.mentionedCurrentUser)
              sendRealtimeToUser(delivery.userId, { type: "threads.changed" });
          }
        }
        return res.status(result.reused ? 200 : 201).json({
          data: { messages: [publicMessage(result.message)] },
        });
      }
      if (body.workspaceContext) {
        requireAIClientContract(req);
        requireAgentWorkspaceContract(req);
        enforceAgentMessageCreateLimit(req, res);
        const discussion = body.workspaceContext.nodeId
          ? createWorkspaceDiscussionService({ runAgentRuntime, agentId: thread.agentId, contribution: true })
          : discussWorkspace;
        const result = await discussion({
          userId: req.user.id,
          threadId: thread.id,
          body,
        });
        if (!result.reused)
          await createUsageEvent({
            userId: req.user.id,
            eventType: "message.send",
            targetType: "thread",
            targetId: thread.id,
            payload: { agentId: thread.agentId },
            ipHash: hashRequestIp(req.ip),
            userAgent: req.get("user-agent") || "",
          });
        return res
          .status(result.reused ? 200 : 201)
          .json({ data: { messages: result.messages.map(publicMessage) } });
      }
      if (
        body.agentContextReset !== undefined &&
        (!thread.agentId || thread.agentId === "miaoxun-butler")
      ) {
        throw new HttpError(400, "仅专业 Agent 会话支持清除专业待续需求。", {
          code: "SPECIALIST_CONTEXT_INVALID",
        });
      }
      const replay = async (message) => {
        assertMatchingMessageRetry(message, requestFingerprint);
        if (message.deletedAt) {
          throw new HttpError(409, "这条消息已删除，不能重试。", {
            code: "MESSAGE_DELETED",
          });
        }
        if (message.metadata?.taskId) {
          const task = await getAITask({
            userId: req.user.id,
            taskId: message.metadata.taskId,
          });
          if (!task) throw new HttpError(409, "任务记录不可用，请刷新会话。");
          const result = await getAgentResultForInput(message.id);
          return res.status(200).json({
            data: {
              task,
              messages: [
                message,
                ...(result?.outputMessage && !result.outputMessage.deletedAt
                  ? [result.outputMessage]
                  : []),
              ].map(publicMessage),
            },
          });
        }
        if (thread.peerUserId) {
          const peer = await mirrorDirectMessageToPeer({
            thread,
            senderUser: req.user,
            content: body.content,
            metadata: message.metadata?.replyTo
              ? { replyTo: message.metadata.replyTo, requestFingerprint, ...(message.metadata.attachments ? { attachments: message.metadata.attachments } : {}), ...(message.metadata.sticker ? {sticker: message.metadata.sticker} : {}) }
              : { requestFingerprint, ...(message.metadata.attachments ? { attachments: message.metadata.attachments } : {}), ...(message.metadata.sticker ? {sticker: message.metadata.sticker} : {}) },
            clientMessageId,
          });
          if (peer)
            assertMatchingPeerMirror(
              peer.message,
              requestFingerprint,
              req.user.id,
            );
          if (peer?.created) {
            notifyThreadMessage(sendRealtimeToUser, thread.peerUserId, peer.message);
          }
        }
        const messages = [message];
        if (thread.agentId) {
          let result = await getAgentResultForInput(message.id);
          const createdAt = Date.parse(message.createdAt || "");
          const staleAfter =
            thread.agentId === "album-manager"
              ? Math.max(staleAgentMessageMs, 15 * 60 * 1000)
              : staleAgentMessageMs;
          if (
            !result?.outputMessage &&
            Number.isFinite(createdAt) &&
            Date.now() - createdAt >= staleAfter
          ) {
            const stalePending = message.metadata?.butlerClarification;
            if (thread.agentId === "miaoxun-butler" && stalePending) {
              await resolveButlerRequestMessages({
                userId: req.user.id,
                threadId: thread.id,
                requestMessageIds: stalePending.requestMessageIds,
                queryFn: query,
              });
            }
            result = await completeAgentMessageOnce({
              userId: req.user.id,
              threadId: thread.id,
              inputMessageId: message.id,
              agentId: thread.agentId,
              senderName: thread.title,
              content: agentFailureReply,
              metadata: {
                provider: "runtime-error",
                errorCode: agentRuntimeFailureCode,
                ...(thread.agentId === "miaoxun-butler" &&
                  !message.metadata?.contextRefs?.some(ref => ref.kind === "chat-image")
                  ? {
                      butlerClarification: {
                        requestMessageIds: [
                          ...(stalePending
                            ? stalePending.requestMessageIds
                            : []),
                          message.id,
                        ],
                        contextRefs: stalePending
                          ? stalePending.contextRefs
                          : message.metadata?.contextRefs || [],
                        source: {
                          currentPage:
                            (stalePending
                              ? stalePending.source.currentPage
                              : message.metadata?.assistSource?.currentPage) ||
                            "messages.butler",
                        },
                      },
                    }
                  : {}),
              },
              status: "error",
              provider: "runtime-error",
              latencyMs: Date.now() - createdAt,
              errorMessage: agentRuntimeFailureCode,
            });
          }
          if (!result?.outputMessage) {
            throw new HttpError(
              409,
              "Message is still processing; retry shortly",
            );
          }
          if (!result.outputMessage.deletedAt)
            messages.push(result.outputMessage);
        }
        res
          .status(200)
          .json({ data: { messages: messages.map(publicMessage) } });
      };
      const specialist = async () => {
        if (thread.agentId === "comic-diary") requireChatContentContract(req);
        requireAIClientContract(req);
        requireAgentWorkspaceContract(req);
        enforceAgentMessageCreateLimit(req, res);
        const result = await sendSpecialistMessage({
          userId: req.user.id,
          threadId: thread.id,
          body,
          albumChatDelivery: thread.agentId === "album-manager" && requestsAlbumChatDelivery(req),
          albumChangesRequested: thread.agentId === "album-manager" && requestsAlbumChanges(req),
        });
        // An older server may have admitted this key before the cutover. Its
        // durable target wins; never create a second album or workspace task.
        if (result.legacy) return replay(result.legacy);
        if (!result.reused)
          await createUsageEvent({
            userId: req.user.id,
            eventType: "message.send",
            targetType: "thread",
            targetId: thread.id,
            payload: { agentId: thread.agentId },
            ipHash: hashRequestIp(req.ip),
            userAgent: req.get("user-agent") || "",
          });
        return res
          .status(result.reused ? 200 : 201)
          .json({ data: { messages: result.messages.map(publicMessage) } });
      };
      const existing = await getMessageByClientId({
        userId: req.user.id,
        threadId: thread.id,
        clientMessageId,
        source: "app",
      });
      if (existing)
        return existing.metadata?.specialistMessage
          ? specialist()
          : replay(existing);
      const hasSelectedImage = body.contextRefs.some(ref => ref.kind === "chat-image");
      if (hasSelectedImage) {
        if (thread.agentId !== "miaoxun-butler" || body.contextRefs.length !== 1 || body.workspaceContext)
          throw new HttpError(422, "妙讯管家每次只读取一张明确选中的聊天图片。", { code: "AI_CHAT_IMAGE_UNSUPPORTED" });
        if (!chatImageAIAvailable())
          throw new HttpError(503, "妙讯管家读图暂未启用。", { code: "AI_CHAT_IMAGE_UNAVAILABLE" });
      }
      if (thread.agentId && thread.agentId !== "miaoxun-butler" && !isUIAgent)
        return specialist();
      if (body.butlerContextReset && thread.agentId !== "miaoxun-butler") {
        throw new HttpError(400, "仅妙管家支持清除待续需求上下文。", {
          code: "BUTLER_CONTEXT_INVALID",
        });
      }
      if (thread.agentId === "miaoxun-butler") {
        requireAIClientContract(req);
        requireAgentWorkspaceContract(req);
        if ((body.clientContext?.currentPage?.length || 0) > 80) {
          throw new HttpError(400, "请求来源过长，请重新打开妙管家后发送。", {
            code: "BUTLER_SOURCE_INVALID",
          });
        }
      }
      const agentContext = thread.agentId
        ? await getAgentContextForUser(
            req.user,
            await listRegisteredAgentsWithCatalogue(await listAgents()),
          )
        : null;
      let agentAccess = null;
      if (thread.agentId) {
        agentAccess = assertAgentAvailable(agentContext, thread.agentId);
        await assertCurrentAgentAccess({ userId: req.user.id, agent: agentAccess.agent, grantedScopes: agentAccess.grantedScopes, contextRefs: [] });
        enforceAgentMessageCreateLimit(req, res);
      }
      let replyTo = null;
      if (body.replyToMessageId) {
        replyTo = await getMessageForUser({
          userId: req.user.id,
          threadId: thread.id,
          messageId: body.replyToMessageId,
        });
        if (!replyTo) throw new HttpError(404, "Reply target not found");
      }
      const replyMetadata = replyTo
        ? {
            replyTo: {
              messageId: replyTo.id,
              senderName: replyTo.senderName,
              content: replyTo.recalledAt ? "" : replyTo.content,
              recalledAt: replyTo.recalledAt || null,
            },
          }
        : {};

      if (!thread.agentId && body.contextRefs.length)
        throw new HttpError(
          400,
          "AI context references require an Agent conversation",
        );
      const messageMode =
        isUIAgent ? "plan" : thread.agentId === "miaoxun-butler" ? "dispatch" : "chat";
      if (thread.agentId) {
        // A generation plan is not a conversation. Reject unsupported chat
        // before persisting a new message or attempting a model call.
        assertAgentExecutionMode(await getAgent(thread.agentId), messageMode);
      }
      const resolvedContext = thread.agentId
        ? await resolveAIContextReferences({
            userId: req.user.id,
            refs: body.contextRefs,
            grantedScopes: agentAccess.grantedScopes,
          })
        : { references: [], context: [] };

      const rawButlerHistory =
        thread.agentId === "miaoxun-butler"
          ? await listRecentMessagesForThread(req.user.id, thread.id, 12)
          : [];
      // A linked task discussion is a hard boundary for the ordinary Butler
      // clarification chain. Starting a new ordinary request after it (the
      // client sends butlerContextReset) must not resurrect an older pending
      // question or carry its source references across the boundary.
      const latestLinkedIndex = rawButlerHistory.findLastIndex((message) =>
        Boolean(message.metadata?.workspaceContext),
      );
      const butlerHistory =
        latestLinkedIndex >= 0
          ? rawButlerHistory.slice(latestLinkedIndex + 1)
          : rawButlerHistory;
      const previousButlerMessage = butlerHistory.at(-1);
      // A different message can arrive while the preceding answer is still
      // running. Its source=app snapshot was written below by this server, not
      // accepted from client metadata, and must retain the same scope guard.
      const carriesPendingContext =
        previousButlerMessage?.senderType === "agent" ||
        (previousButlerMessage?.senderType === "user" &&
          previousButlerMessage.metadata?.source === "app" &&
          previousButlerMessage.metadata?.butlerContextReset !== true);
      const pendingClarification =
        !body.butlerContextReset &&
        !previousButlerMessage?.metadata?.workspaceContext &&
        carriesPendingContext &&
        !previousButlerMessage.recalledAt
          ? previousButlerMessage.metadata?.butlerClarification
          : null;
      const pendingContextMissing = Boolean(
        pendingClarification?.contextRefs?.some(
          (prior) =>
            !resolvedContext.references.some(
              (ref) => prior.kind === ref.kind && prior.id === ref.id,
            ),
        ),
      );
      const continuesPendingContext = Boolean(
        pendingClarification &&
        (!resolvedContext.references.length ||
          resolvedContext.references.every((ref) =>
            pendingClarification.contextRefs.some(
              (prior) => prior.kind === ref.kind && prior.id === ref.id,
            ),
          )),
      );
      const assertPendingInput = async (queryFn = query, lock = false) => {
        if (!continuesPendingContext) return;
        await resolveButlerRequestMessages({
          userId: req.user.id,
          threadId: thread.id,
          requestMessageIds: pendingClarification.requestMessageIds,
          queryFn,
          lock,
        });
        await resolveAIContextReferences({
          userId: req.user.id,
          refs: pendingClarification.contextRefs,
          grantedScopes: agentAccess.grantedScopes,
          queryFn,
          lock,
        });
      };
      await assertPendingInput();
      const attachments = await resolveChatAttachmentsForMessage({
        userId: req.user.id,
        threadId: thread.id,
        attachmentIds: body.attachmentIds,
      });

      const sticker = body.stickerId ? await resolveCustomStickerForMessage({userId:req.user.id,threadId:thread.id,stickerId:body.stickerId}) : null;
      const userInsert = await addMessageToThreadOnce({
        userId: req.user.id,
        threadId: thread.id,
        senderType: "user",
        senderName: req.user.displayName,
        content: body.content,
        metadata: {
          source: "app",
          ...replyMetadata,
          requestFingerprint,
          contextRefs: resolvedContext.references,
          ...(sticker ? {sticker} : {}),
          ...(attachments.length ? { attachments, attachmentIds: body.attachmentIds } : {}),
          ...(body.butlerContextReset ? { butlerContextReset: true } : {}),
          ...(continuesPendingContext
            ? { butlerClarification: pendingClarification }
            : {}),
          ...(thread.agentId === "miaoxun-butler" &&
          body.clientContext?.currentPage
            ? { assistSource: { currentPage: body.clientContext.currentPage } }
            : {}),
        },
        clientMessageId,
        ...(thread.kind === "direct" && !thread.agentId ? { admitNewMessage } : {}),
      });
      if (!userInsert.created) return replay(userInsert.message);
      const userMessage = userInsert.message;
      notifyMessageRevival(sendRealtimeToUser, req.user.id, userMessage);
      const requestContinuation =
        thread.agentId === "miaoxun-butler"
          ? {
              requestMessageIds: [
                ...(continuesPendingContext
                  ? pendingClarification.requestMessageIds
                  : []),
                userMessage.id,
              ],
              contextRefs: continuesPendingContext
                ? pendingClarification.contextRefs
                : resolvedContext.references,
              source: {
                currentPage:
                  (continuesPendingContext
                    ? pendingClarification.source.currentPage
                    : userMessage.metadata?.assistSource?.currentPage) ||
                  "messages.butler",
              },
            }
          : null;

      const responseMessages = [userMessage];
      if (thread.peerUserId) {
        const peerMessage = await mirrorDirectMessageToPeer({
          thread,
          senderUser: req.user,
          content: body.content,
          metadata: { ...replyMetadata, requestFingerprint, ...(sticker ? {sticker} : {}), ...(attachments.length ? { attachments, attachmentIds: body.attachmentIds } : {}) },
          clientMessageId,
        });
        if (peerMessage)
          assertMatchingPeerMirror(
            peerMessage.message,
            requestFingerprint,
            req.user.id,
          );
        if (peerMessage?.created) {
          notifyThreadMessage(sendRealtimeToUser, thread.peerUserId, peerMessage.message);
        }
      } else if (thread.agentId) {
        const startedAt = Date.now();
        let completion;
        let dispatchDecision = null;
        let dispatchContext = null;
        let uiPreviewPrepared = null;
        let uiPreviewInstruction = null;
        let uiModelReceipt = null;
        try {
          const isButler = thread.agentId === "miaoxun-butler";
          if (isButler) {
            const requestMessages = await resolveButlerRequestMessages({
              userId: req.user.id,
              threadId: thread.id,
              requestMessageIds: requestContinuation.requestMessageIds,
              queryFn: query,
            });
            dispatchContext = {
              ...buildButlerDispatchContext({ agentContext, agentAccess }),
              pendingContextMissing,
              contextReset: body.butlerContextReset === true,
              requestMessages: requestMessages.map(({ content }) => ({
                content,
              })),
            };
          }
          let result;
          if (isUIAgent) {
            // The UI Agent has a dedicated preview contract, not a generic
            // specialist dispatch or a chat fallback to raw model JSON.
            dispatchDecision = { type: "ui_preference" };
            const requestMessages = await resolveButlerRequestMessages({
              userId: req.user.id, threadId: thread.id, requestMessageIds: [userMessage.id], queryFn: query,
            });
            uiPreviewInstruction = buildButlerWorkspaceGoal(requestMessages);
            uiPreviewPrepared = await uiPreferences.prepare({
              user: req.user, instruction: uiPreviewInstruction,
              onModelReceipt: receipt => { uiModelReceipt = receipt; },
              beforeModelCall: async () => {
                await resolveButlerRequestMessages({
                  userId: req.user.id, threadId: thread.id, requestMessageIds: [userMessage.id], queryFn: query,
                });
                await assertCurrentAgentAccess({ userId: req.user.id, agent: agentAccess.agent,
                  grantedScopes: agentAccess.grantedScopes, contextRefs: [] });
              },
            });
            result = uiPreviewPrepared.receipt;
          } else result = await runAgentRuntime({
            agentId: thread.agentId,
            mode: messageMode,
            input: body.content,
            user: req.user,
            thread,
            messages: agentAccess.grantedScopes.includes("messages:read")
              ? isButler
                ? butlerHistory
                : await listAgentHistoryBeforeInput(
                    req.user.id,
                    thread.id,
                    userMessage.id,
                    12,
                  )
              : [],
            appContext: {
              ...buildAgentAppContext(
                agentContext,
                agentAccess,
                body.clientContext,
              ),
              resolvedReferences: resolvedContext.context,
              ...(isButler ? { dispatch: dispatchContext } : {}),
            },
            ...(hasSelectedImage ? {
              loadImage: () => readAIChatImage({
                userId: req.user.id,
                ref: resolvedContext.references[0],
              }),
            } : {}),
            beforeModelCall: async () => {
              await assertPendingInput();
              if (isButler)
                await resolveButlerRequestMessages({
                  userId: req.user.id,
                  threadId: thread.id,
                  requestMessageIds: requestContinuation.requestMessageIds,
                  queryFn: query,
                });
              return assertCurrentAgentAccess({
                userId: req.user.id,
                agent: agentAccess.agent,
                grantedScopes: agentAccess.grantedScopes,
                contextRefs: resolvedContext.references,
              });
            },
          });
          if (isButler)
            dispatchDecision = validateButlerDispatch(
              result.reply,
              dispatchContext,
            );
          if (hasSelectedImage && !["reply", "clarify"].includes(dispatchDecision?.type))
            throw new HttpError(422, "图片问答支持读图和讨论。", { code: "AI_CHAT_IMAGE_UNSUPPORTED" });
          if (["workspace", "ui_preference"].includes(dispatchDecision?.type) && pendingContextMissing) {
            dispatchDecision = {
              type: "clarify",
              question:
                body.clientContext?.language === "en"
                  ? "Keep or select the original material again before sending, so this task stays within your selection."
                  : "请保留原来的素材引用或重新选择后再发送，这样任务会限定在你选中的内容内。",
            };
          }
          if (dispatchDecision?.type === "workspace") {
            const requestMessages = await resolveButlerRequestMessages({
              userId: req.user.id,
              threadId: thread.id,
              requestMessageIds: requestContinuation.requestMessageIds,
              queryFn: query,
            });
            buildButlerWorkspaceGoal(requestMessages);
          }
          if (dispatchDecision?.type === "ui_preference" && !isUIAgent) {
            requireUIPreferencesContract(req);
            const requestMessages = await resolveButlerRequestMessages({
              userId: req.user.id,
              threadId: thread.id,
              requestMessageIds: requestContinuation.requestMessageIds,
              queryFn: query,
            });
            uiPreviewInstruction = buildButlerWorkspaceGoal(requestMessages);
            if (uiPreviewInstruction.length > 1200) {
              throw new HttpError(422, "界面调整描述超过1200字，请精简后重试。", { code: "UI_PREFERENCE_INSTRUCTION_TOO_LONG" });
            }
            uiPreviewPrepared = await uiPreferences.prepare({
              user: req.user, instruction: uiPreviewInstruction,
              beforeModelCall: async () => {
                await assertPendingInput();
                await resolveButlerRequestMessages({ userId: req.user.id, threadId: thread.id,
                  requestMessageIds: requestContinuation.requestMessageIds, queryFn: query });
                await assertCurrentAgentAccess({ userId: req.user.id, agent: agentAccess.agent,
                  grantedScopes: agentAccess.grantedScopes, contextRefs: resolvedContext.references });
              },
            });
          }
          const clarification = hasSelectedImage
            ? null
            : dispatchDecision?.type === "reply" && continuesPendingContext
              ? pendingClarification
              : dispatchDecision?.type === "clarify"
                ? {
                    requestMessageIds: requestContinuation.requestMessageIds,
                    contextRefs: pendingContextMissing
                      ? pendingClarification.contextRefs
                      : resolvedContext.references,
                    source: continuesPendingContext
                      ? pendingClarification.source
                      : {
                          currentPage:
                            userMessage.metadata?.assistSource?.currentPage ||
                            "messages.butler",
                        },
                  }
                : null;
          completion = {
            content:
              dispatchDecision?.type === "reply"
                ? dispatchDecision.reply
                : dispatchDecision?.type === "clarify"
                  ? hasSelectedImage
                    ? `${dispatchDecision.question}\n${body.clientContext?.language === "en"
                        ? "Select the image again to continue."
                        : "要继续讨论这张图，请再长按选择。"}`
                    : dispatchDecision.question
                  : dispatchDecision
                    ? ""
                    : result.reply,
            metadata: {
              provider: result.provider,
              tokenUsage: result.tokenUsage,
              ...(clarification ? { butlerClarification: clarification } : {}),
              ...(result.albumAssistant
                ? { albumAssistant: result.albumAssistant }
                : {}),
            },
            status: "success",
            provider: result.provider,
            latencyMs: result.latencyMs,
            tokenUsage: result.tokenUsage,
          };
        } catch (error) {
          const failure = agentRuntimeFailureDiagnostic(error);
          logger.error({
            type: "agent_runtime_failure",
            ...failure,
            agentId: thread.agentId,
            requestId: req.requestId || null,
            threadId: thread.id,
          });
          completion = {
            content:
              error?.details?.code === "BUTLER_GOAL_LIMIT" || error?.details?.code === "UI_PREFERENCE_INSTRUCTION_TOO_LONG"
                ? error.message
                : hasSelectedImage && ["AI_CONTEXT_NOT_FOUND", "AI_CONTEXT_CHANGED", "AI_CHAT_IMAGE_UNSUPPORTED", "AI_CHAT_IMAGE_UNAVAILABLE"].includes(error?.details?.code)
                  ? error.message
                : error?.details?.code === "UI_PREFERENCES_CLIENT_UPDATE_REQUIRED"
                  ? "当前客户端不支持界面调整预览，请更新后重试。"
                  : dispatchDecision?.type === "ui_preference" && uiPreferenceFailureReply(error, body.clientContext?.language)
                    ? uiPreferenceFailureReply(error, body.clientContext?.language)
                  : dispatchDecision?.type === "ui_preference" && ([403, 404, 409].includes(error?.status) || error?.details?.code === "UI_AGENT_UNAVAILABLE")
                    ? "UI Agent 暂不可用或尚未授权，请检查其发布及授权状态后重试。"
                    : agentFailureReply,
            metadata: {
              provider: uiModelReceipt?.provider || "runtime-error",
              errorCode: failure.code,
              ...(requestContinuation && !hasSelectedImage
                ? { butlerClarification: requestContinuation }
                : {}),
            },
            status: "error",
            provider: uiModelReceipt?.provider || "runtime-error",
            tokenUsage: uiModelReceipt?.tokenUsage ?? null,
            latencyMs: Date.now() - startedAt,
            errorMessage: failure.code,
          };
        }
        const completionInput = {
          userId: req.user.id,
          threadId: thread.id,
          inputMessageId: userMessage.id,
          agentId: thread.agentId,
          senderName: thread.title,
        };
        const completeFailure = async failure => {
          try {
            return await completeAgentMessageOnce({ ...completionInput, ...failure });
          } catch (error) {
            if (isUIAgent && uiModelReceipt && error?.status === 404) {
              await recordDiscardedUIAgentMessageReceipt({
                userId: req.user.id, threadId: thread.id, inputMessageId: userMessage.id,
                receipt: uiModelReceipt, latencyMs: Date.now() - startedAt,
              });
            }
            throw error;
          }
        };
        let completed;
        if (completion.status === "success") {
          try {
            completed = await withTransaction(async (connection) => {
              if (dispatchDecision?.type === "ui_preference") {
                await uiPreferences.lockPreparedAuthorization({ user: req.user, prepared: uiPreviewPrepared, connection });
              }
              return completeAgentMessageOnce({
                ...completionInput,
                ...completion,
                connection,
                prepareCompletion: async (lockedConnection) => {
                  await assertPendingInput(lockedConnection.query, true);
                  const requestMessages = requestContinuation || isUIAgent
                    ? await resolveButlerRequestMessages({
                        userId: req.user.id,
                        threadId: thread.id,
                        requestMessageIds:
                          requestContinuation?.requestMessageIds || [userMessage.id],
                        queryFn: lockedConnection.query,
                        lock: true,
                      })
                    : null;
                  await assertCurrentAgentAccess({
                    userId: req.user.id,
                    agent: agentAccess.agent,
                    grantedScopes: agentAccess.grantedScopes,
                    contextRefs: resolvedContext.references,
                    queryFn: lockedConnection.query,
                    lock: true,
                  });
                  if (dispatchDecision?.type === "ui_preference") {
                    if (buildButlerWorkspaceGoal(requestMessages) !== uiPreviewInstruction) {
                      throw new HttpError(409, "原需求已变化，请重新发送。", { code: "BUTLER_CONTEXT_CHANGED" });
                    }
                    const preview = await uiPreferences.persistPrepared({
                      user: req.user, inputMessageId: userMessage.id, threadId: thread.id,
                      prepared: uiPreviewPrepared, connection: lockedConnection,
                    });
                    return {
                      content: body.clientContext?.language === "en" ? "Review the interface preview before applying it." : "请先查看界面调整预览，确认后才会应用。",
                      metadata: { uiPreferencePreview: { id: preview.id } },
                    };
                  }
                  if (dispatchDecision?.type !== "workspace") return {};
                  const workspace = await submitAgentWorkspace({
                    user: req.user,
                    connection: lockedConnection,
                    requirePlanApproval: requestsWorkspacePlan(req),
                    idempotencyKey: `butler-message:${userMessage.id}`,
                    goal: buildButlerWorkspaceGoal(requestMessages),
                    contextRefs: resolvedContext.references,
                    source: {
                      page: continuesPendingContext
                        ? pendingClarification.source.currentPage
                        : userMessage.metadata?.assistSource?.currentPage ||
                          "messages.butler",
                      module: null,
                    },
                    // A grant added while the model was responding does not
                    // become authority for this already-submitted request.
                    authorityCeiling: dispatchContext.availableCapabilities,
                  });
                  return {
                    content:
                      body.clientContext?.language === "en"
                        ? "I've created your task. Follow its agents, progress and results in Miao."
                        : "已创建任务，可在妙页查看参与的 Agent、进展和成果。",
                    metadata: { agentWorkspace: { id: workspace.id } },
                  };
                },
              });
            });
          } catch (error) {
            if (![403, 404, 409].includes(error?.status)) throw error;
            completed = await completeFailure({
              content:
                error?.details?.code === "UI_PREFERENCE_REVISION_CONFLICT"
                  ? "界面偏好已发生变化，请重新发送以生成新的预览。"
                  : "授权或引用内容已变化，本次未交付结果。请核对后重新发送。",
              metadata: {
                provider: uiModelReceipt?.provider || "runtime-error",
                errorCode: "AI_CONTEXT_CHANGED",
                ...(requestContinuation && !hasSelectedImage
                  ? { butlerClarification: requestContinuation }
                  : {}),
              },
              status: "error",
              provider: uiModelReceipt?.provider || "runtime-error",
              tokenUsage: uiModelReceipt?.tokenUsage ?? null,
              latencyMs: Date.now() - startedAt,
              errorMessage: "AI_CONTEXT_CHANGED",
            });
          }
        } else {
          completed = await completeFailure(completion);
        }
        responseMessages.push(completed.outputMessage);
      }

      await createUsageEvent({
        userId: req.user.id,
        eventType: "message.send",
        targetType: "thread",
        targetId: thread.id,
        payload: { agentId: thread.agentId || null },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });

      res.status(201).json({
        data: { messages: responseMessages.map(publicMessage) },
      });
    }),
  );
}
