import type { AIContextReference } from '../../models/aiTask';
import type { ContentPreviewContext } from '../../models/chatContentPreview';
import {
  WorkspaceContextSelector,
  workspaceContextSelector,
} from '../../models/workspaceContext';
import {
  ButlerClientContextPayload,
  ChatAttachmentDTO,
  ChatHistoryPageDTO,
  ChatMessageRecallMode,
  ConversationPreferences,
  ConversationStateDTO,
  GroupMentionInput,
  MergedForwardItemDTO,
  MessageDTO,
  SendMessageResponse,
  ThreadStateDTO,
} from '../../models/api';
import { request } from './http';
import {
  agentWorkspaceHeaders,
  albumChangesHeaders,
  albumChatHeaders,
  assertAlbumChatContract,
  assertAgentWorkspaceContract,
  assertAIContract,
  supportsUIPreferences,
  uiPreferencesHeaders,
  chatContentHeaders,
  supportsChatContent,
  supportsAlbumChangeAdmission,
  workspacePlanHeaders,
} from '../aiContract';

export const maxBatchDeleteSelection = 20;
export const maxMergedForwardMessages = 20;

export type ChatHistoryRequest = {
  before?: string;
  around?: string;
  limit?: number;
};

export type ChatHistoryAttachmentKind = Exclude<
  ChatAttachmentDTO['kind'],
  'location'
>;

export type ChatHistorySearchCriteria = {
  q?: string;
  startAt?: string;
  endBefore?: string;
  senderUserId?: string;
  attachmentKind?: ChatHistoryAttachmentKind;
};

export type ChatHistorySearchSender = {
  userId: string;
  displayName: string;
};

export type ChatImageHistoryGroup = {
  messageId: string;
  images: ChatAttachmentDTO[];
};

export type ChatImageHistoryDirection = 'older' | 'newer';

export type ChatImageHistoryPage = {
  items: ChatImageHistoryGroup[];
  historyRevision: number;
};

export type ChatImageHistoryWindow = ChatImageHistoryPage & {
  olderCursor: string | null;
  newerCursor: string | null;
};

export type ChatImageHistorySlice = ChatImageHistoryPage & {
  nextCursor: string | null;
};

function isChatImageHistoryPage(page: unknown): page is ChatImageHistoryPage {
  if (!page || typeof page !== 'object') return false;
  const value = page as ChatImageHistoryPage;
  return (
    isNonnegativeInteger(value.historyRevision) &&
    Array.isArray(value.items) &&
    value.items.length <= 49 &&
    new Set(value.items.map(item => item?.messageId)).size ===
      value.items.length &&
    value.items.every(
      item =>
        isMessageUuid(item?.messageId) &&
        Array.isArray(item.images) &&
        item.images.length >= 1 &&
        item.images.length <= 6 &&
        item.images.every(
          photo =>
            photo?.kind === 'image' &&
            isMessageUuid(photo.id) &&
            typeof photo.filename === 'string' &&
            photo.downloadPath === `/api/chat-attachments/${photo.id}/content`,
        ),
    )
  );
}

const isImageCursor = (cursor: unknown) =>
  cursor === null || isSearchCursor(cursor);

export const chatHistoryPageSize = 40;
export const maxChatHistoryPageSize = 80;

export type ChatBatchDeleteResult = {
  messageId: string;
  status: 'deleted' | 'already_deleted' | 'unavailable';
};

export function isConversationState(
  value: unknown,
): value is ConversationStateDTO {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<ConversationStateDTO>;
  return (
    typeof state.muted === 'boolean' &&
    typeof state.pinned === 'boolean' &&
    typeof state.manualUnread === 'boolean' &&
    typeof state.hidden === 'boolean' &&
    isNonnegativeInteger(state.historyRevision) &&
    isNonnegativeInteger(state.preferencesRevision) &&
    isNonnegativeInteger(state.unreadSequence) &&
    isNonnegativeInteger(state.readSequence) &&
    state.readSequence <= state.unreadSequence
  );
}

const isNonnegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isMessageUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const isSearchCursor = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,240}$/.test(value);

function isBatchDeleteResult(
  value: unknown,
  expectedId: string,
): value is ChatBatchDeleteResult {
  if (!value || typeof value !== 'object') return false;
  const { messageId, status } = value as Partial<ChatBatchDeleteResult>;
  return (
    messageId === expectedId &&
    (status === 'deleted' ||
      status === 'already_deleted' ||
      status === 'unavailable')
  );
}

function confirmedForward(
  result: { messages: MessageDTO[] },
  targetThreadId: string,
  clientMessageId: string,
  mergedCount?: number,
) {
  const [message] = Array.isArray(result?.messages) ? result.messages : [];
  if (
    result?.messages?.length !== 1 ||
    !message ||
    !isMessageUuid(message.id) ||
    message.threadId !== targetThreadId.toLowerCase() ||
    message.clientMessageId !== clientMessageId.toLowerCase() ||
    message.metadata?.forwarded !== true ||
    message.metadata?.mergedForward?.itemCount !== mergedCount
  )
    throw new Error('未收到有效的转发确认。');
  return result;
}

export const messageApi = {
  async imageHistoryAround(threadId: string, token: string, messageId: string) {
    if (!isMessageUuid(messageId)) throw new Error('Invalid image message ID.');
    const query = new URLSearchParams({ around: messageId });
    const page = await request<ChatImageHistoryWindow>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/images?${query.toString()}`,
      { token },
    );
    if (
      !isChatImageHistoryPage(page) ||
      !isImageCursor(page.olderCursor) ||
      !isImageCursor(page.newerCursor) ||
      !page.items.some(item => item.messageId === messageId.toLowerCase())
    )
      throw new Error('Invalid conversation image history.');
    return page;
  },

  async imageHistoryPage(
    threadId: string,
    token: string,
    direction: ChatImageHistoryDirection,
    cursor: string,
  ) {
    if (!isSearchCursor(cursor))
      throw new Error('Invalid image history cursor.');
    const query = new URLSearchParams({ direction, cursor });
    const page = await request<ChatImageHistorySlice>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/images?${query.toString()}`,
      { token },
    );
    if (
      !isChatImageHistoryPage(page) ||
      !isImageCursor(page.nextCursor) ||
      page.nextCursor === cursor
    )
      throw new Error('Invalid conversation image history.');
    return page;
  },

  async searchHistory(
    threadId: string,
    token: string,
    criteria: string | ChatHistorySearchCriteria,
    cursor?: string,
  ) {
    const { q, startAt, endBefore, senderUserId, attachmentKind } =
      typeof criteria === 'string' ? { q: criteria } : criteria;
    const keyword = q?.trim() || undefined;
    if (
      (!keyword &&
        !startAt &&
        !endBefore &&
        !senderUserId &&
        !attachmentKind) ||
      (keyword && (keyword.length > 200 || keyword.includes('\u0000'))) ||
      (cursor !== undefined && !isSearchCursor(cursor))
    )
      throw new Error('聊天记录搜索条件无效。');

    const page = await request<{
      items: MessageDTO[];
      nextCursor: string | null;
    }>(`/api/threads/${encodeURIComponent(threadId)}/messages/search`, {
      method: 'POST',
      token,
      body: {
        q: keyword,
        startAt,
        endBefore,
        senderUserId,
        attachmentKind,
        cursor,
      },
    });
    if (
      !page ||
      !Array.isArray(page.items) ||
      (page.nextCursor !== null && !isSearchCursor(page.nextCursor)) ||
      page.items.some(
        item =>
          !isMessageUuid(item?.id) ||
          item.threadId !== threadId.toLowerCase() ||
          item.deletedAt ||
          item.recalledAt ||
          typeof item.senderName !== 'string' ||
          typeof item.content !== 'string',
      )
    )
      throw new Error('服务器返回了无效的聊天记录搜索结果。');
    return page;
  },

  async searchHistorySenders(
    threadId: string,
    token: string,
    { q, cursor }: { q?: string; cursor?: string } = {},
  ) {
    const keyword = q?.trim();
    if (
      (keyword && (keyword.length > 200 || keyword.includes('\u0000'))) ||
      (cursor !== undefined && !isSearchCursor(cursor))
    )
      throw new Error('聊天记录发送人搜索条件无效。');

    const params = new URLSearchParams();
    if (keyword) params.set('q', keyword);
    if (cursor !== undefined) params.set('cursor', cursor);
    const query = params.toString();
    const page = await request<{
      items: ChatHistorySearchSender[];
      nextCursor: string | null;
    }>(
      `/api/threads/${encodeURIComponent(threadId)}/messages/search/senders${
        query ? `?${query}` : ''
      }`,
      { token },
    );
    if (
      !page ||
      !Array.isArray(page.items) ||
      (page.nextCursor !== null && !isSearchCursor(page.nextCursor)) ||
      page.items.some(
        item =>
          !isMessageUuid(item?.userId) ||
          typeof item.displayName !== 'string' ||
          !item.displayName.trim(),
      )
    )
      throw new Error('服务器返回了无效的聊天记录发送人列表。');
    return page;
  },

  async forwardMessage(
    threadId: string,
    messageId: string,
    token: string,
    targetThreadId: string,
    clientMessageId: string,
  ) {
    const result = await request<{ messages: MessageDTO[] }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/forward`,
      { method: 'POST', token, body: { targetThreadId, clientMessageId } },
    );
    return confirmedForward(result, targetThreadId, clientMessageId);
  },

  async forwardMergedMessages(
    threadId: string,
    messageIds: string[],
    token: string,
    targetThreadId: string,
    clientMessageId: string,
  ) {
    if (
      !isMessageUuid(threadId) ||
      !isMessageUuid(targetThreadId) ||
      !isMessageUuid(clientMessageId) ||
      messageIds.length < 2 ||
      messageIds.length > maxMergedForwardMessages ||
      !messageIds.every(isMessageUuid) ||
      new Set(messageIds.map(id => id.toLowerCase())).size !== messageIds.length
    )
      throw new Error('合并转发请求无效。');
    const result = await request<{ messages: MessageDTO[] }>(
      `/api/threads/${encodeURIComponent(threadId)}/messages/forward-merged`,
      {
        method: 'POST',
        token,
        body: { messageIds, targetThreadId, clientMessageId },
      },
    );
    return confirmedForward(
      result,
      targetThreadId,
      clientMessageId,
      messageIds.length,
    );
  },

  async mergedForwardDetails(
    threadId: string,
    messageId: string,
    token: string,
  ) {
    if (!isMessageUuid(threadId) || !isMessageUuid(messageId))
      throw new Error('聊天记录标识无效。');
    const result = await request<{ items: MergedForwardItemDTO[] }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/merged-forward`,
      { method: 'GET', token },
    );
    if (
      !Array.isArray(result?.items) ||
      result.items.length < 2 ||
      result.items.length > maxMergedForwardMessages ||
      !result.items.every(
        item =>
          item &&
          typeof item.senderName === 'string' &&
          typeof item.content === 'string' &&
          (item.createdAt === null ||
            (typeof item.createdAt === 'string' &&
              Number.isFinite(Date.parse(item.createdAt)))) &&
          Array.isArray(item.attachments) &&
          item.attachments.length <= 6 &&
          item.attachments.every(
            attachment =>
              attachment &&
              ['image', 'audio', 'video', 'file'].includes(attachment.kind) &&
              isMessageUuid(attachment.id) &&
              attachment.downloadPath ===
                `/api/chat-attachments/${attachment.id}/content` &&
              typeof attachment.filename === 'string',
          ) &&
          Boolean(item.content.trim() || item.attachments.length),
      )
    )
      throw new Error('聊天记录读取结果无效。');
    return result;
  },
  async transcribeMessageText(
    threadId: string,
    messageId: string,
    token: string,
    attachmentId: string,
  ) {
    const result = await request<{ text: string; transcriptId?: string }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/transcribe`,
      { method: 'POST', token, timeoutMs: 40000, body: { attachmentId } },
    );
    if (typeof result?.text !== 'string' || !result.text.trim()) return null;
    return {
      text: result.text.trim(),
      transcriptId:
        typeof result.transcriptId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          result.transcriptId,
        )
          ? result.transcriptId
          : undefined,
    };
  },
  async translateTranscript(
    threadId: string,
    messageId: string,
    token: string,
    attachmentId: string,
    transcriptId: string,
    language: 'zh' | 'en',
  ) {
    const result = await request<{ text: string }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/translate`,
      {
        method: 'POST',
        token,
        timeoutMs: 40000,
        body: { language, attachmentId, transcriptId },
      },
    );
    return typeof result?.text === 'string' && result.text.trim()
      ? result.text.trim()
      : null;
  },
  async readMessageText(
    threadId: string,
    messageId: string,
    token: string,
    operation:
      | { kind: 'translate'; language: 'zh' | 'en' }
      | { kind: 'transcribe'; attachmentId: string },
  ) {
    const result = await request<{ text: string }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/${operation.kind}`,
      {
        method: 'POST',
        token,
        timeoutMs: 40000,
        body:
          operation.kind === 'translate'
            ? { language: operation.language }
            : { attachmentId: operation.attachmentId },
      },
    );
    if (typeof result?.text !== 'string' || !result.text.trim()) {
      return null;
    }
    return result.text.trim();
  },
  async contributionDiscussion(
    threadId: string,
    messageId: string,
    token: string,
  ) {
    assertAgentWorkspaceContract(token);
    const data = await request<{ content: string }>(
      `/api/threads/${encodeURIComponent(
        threadId,
      )}/messages/${encodeURIComponent(messageId)}/contribution-discussion`,
      { token, headers: agentWorkspaceHeaders },
    );
    if (!data || typeof data.content !== 'string' || !data.content.trim())
      throw new Error('协作讨论正文无效，请重新读取。');
    return { content: data.content };
  },
  async messageHistory(
    threadId: string,
    token: string,
    { before, around, limit }: ChatHistoryRequest = {},
  ) {
    const validCursor = (value: unknown): value is string =>
      typeof value === 'string' &&
      value.trim().length > 0 &&
      value.length <= 1024;
    if (
      !isMessageUuid(threadId) ||
      (before !== undefined &&
        (!validCursor(before) || around !== undefined)) ||
      (around !== undefined && !isMessageUuid(around)) ||
      (limit !== undefined &&
        (!Number.isSafeInteger(limit) ||
          limit < 1 ||
          limit > maxChatHistoryPageSize))
    )
      throw new Error('聊天记录分页参数无效。');

    const params = new URLSearchParams();
    if (before !== undefined) params.set('before', before);
    if (around !== undefined) params.set('around', around);
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString();
    const id = threadId.toLowerCase();
    const data = await request<ChatHistoryPageDTO>(
      `/api/threads/${id}/messages/history${query ? `?${query}` : ''}`,
      { token },
    );
    if (
      !data ||
      !isNonnegativeInteger(data.historyRevision) ||
      !Array.isArray(data.items) ||
      data.items.length > (limit ?? chatHistoryPageSize) ||
      (data.nextCursor !== null &&
        (!validCursor(data.nextCursor) ||
          data.nextCursor === before ||
          data.items.length === 0)) ||
      (around !== undefined &&
        (typeof data.hasNewer !== 'boolean' ||
          !data.items.some(
            item => item?.id === around.toLowerCase() && !item.recalledAt,
          ))) ||
      data.items.some(
        item =>
          !item ||
          !isMessageUuid(item.id) ||
          item.threadId !== id ||
          item.historyRevision !== data.historyRevision ||
          Boolean(item.deletedAt) ||
          typeof item.createdAt !== 'string' ||
          !Number.isFinite(Date.parse(item.createdAt)) ||
          typeof item.senderType !== 'string' ||
          typeof item.senderName !== 'string' ||
          typeof item.content !== 'string',
      ) ||
      new Set(data.items.map(item => item.id)).size !== data.items.length
    )
      throw new Error('服务器返回了无效的聊天记录分页结果。');

    return data;
  },

  messages(threadId: string, token: string, signal?: AbortSignal) {
    return request<MessageDTO[]>(`/api/threads/${threadId}/messages`, {
      token,
      signal,
    });
  },

  sendMessage(
    threadId: string,
    content: string,
    token: string,
    clientContext?: ButlerClientContextPayload | null,
    replyToMessageId?: string | null,
    clientMessageId?: string,
    timeoutMs = 45000,
    contextRefs: AIContextReference[] = [],
    butlerContextReset?: boolean,
    workspaceContext?: WorkspaceContextSelector,
    agentContextReset?: boolean,
    contentPreviewContext?: ContentPreviewContext,
    attachmentIds?: string[],
    stickerId?: string,
    mentions?: GroupMentionInput[],
    albumChat = false,
  ) {
    if (albumChat) assertAlbumChatContract(token);
    if (stickerId) {
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          stickerId,
        )
      )
        throw new Error('自定义表情标识无效。');
      if (
        content.trim() ||
        attachmentIds?.length ||
        mentions?.length ||
        clientContext ||
        contextRefs.length ||
        butlerContextReset !== undefined ||
        workspaceContext !== undefined ||
        agentContextReset !== undefined ||
        contentPreviewContext !== undefined ||
        replyToMessageId
      )
        throw new Error('自定义表情消息不能与文字、附件或其他上下文混用。');
    }
    if (
      attachmentIds?.length &&
      (clientContext ||
        contextRefs.length ||
        butlerContextReset ||
        agentContextReset ||
        workspaceContext ||
        contentPreviewContext)
    )
      throw new Error('普通聊天附件不能与 Agent、工作区或创作上下文混用。');
    if (
      agentContextReset !== undefined &&
      (clientContext ||
        butlerContextReset !== undefined ||
        workspaceContext !== undefined)
    )
      throw new Error('专业 Agent 的新需求不能混用管家或任务讨论上下文。');
    if (
      workspaceContext !== undefined &&
      (contextRefs.length ||
        replyToMessageId ||
        butlerContextReset !== undefined)
    )
      throw new Error('任务讨论不能同时附加其他素材、回复或新的需求上下文。');
    if (
      workspaceContext !== undefined &&
      (typeof clientMessageId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          clientMessageId,
        ))
    )
      throw new Error('任务讨论需要有效的消息标识，请重试。');
    if (
      clientContext ||
      butlerContextReset === true ||
      workspaceContext ||
      agentContextReset === true
    )
      assertAgentWorkspaceContract(token);
    else if (contextRefs.length) assertAIContract(token);
    const body: {
      content: string;
      contextRefs: AIContextReference[];
      butlerContextReset?: boolean;
      agentContextReset?: boolean;
      clientContext?: ButlerClientContextPayload;
      replyToMessageId?: string;
      clientMessageId?: string;
      workspaceContext?: WorkspaceContextSelector;
      contentPreviewContext?: ContentPreviewContext;
      attachmentIds?: string[];
      stickerId?: string;
      mentions?: GroupMentionInput[];
    } = { content, contextRefs };

    if (butlerContextReset === true) body.butlerContextReset = true;
    if (agentContextReset === true) body.agentContextReset = true;
    if (contentPreviewContext)
      body.contentPreviewContext = { ...contentPreviewContext };
    if (attachmentIds?.length) body.attachmentIds = [...attachmentIds];
    if (stickerId) body.stickerId = stickerId;
    if (mentions?.length)
      body.mentions = mentions.map(mention => ({ ...mention }));

    if (clientContext) {
      body.clientContext = clientContext;
    }
    if (replyToMessageId) {
      body.replyToMessageId = replyToMessageId;
    }
    if (clientMessageId) {
      body.clientMessageId = clientMessageId;
    }
    if (workspaceContext !== undefined) {
      body.workspaceContext = workspaceContextSelector(workspaceContext);
    }

    return request<SendMessageResponse>(`/api/threads/${threadId}/messages`, {
      method: 'POST',
      token,
      body,
      timeoutMs,
      headers: {
        ...agentWorkspaceHeaders,
        ...workspacePlanHeaders(token),
        ...(supportsUIPreferences(token) ? uiPreferencesHeaders : {}),
        ...(supportsChatContent(token) ? chatContentHeaders : {}),
        ...(albumChat ? albumChatHeaders : {}),
        ...(albumChat && supportsAlbumChangeAdmission(token)
          ? albumChangesHeaders
          : {}),
      },
    });
  },

  threadState(threadId: string, token: string) {
    return request<ThreadStateDTO>(`/api/threads/${threadId}/state`, { token });
  },

  markThreadRead(
    threadId: string,
    token: string,
    readThrough: number,
    baseRevision?: number,
  ) {
    return request<ThreadStateDTO & { ok: boolean }>(
      `/api/threads/${threadId}/read`,
      {
        method: 'POST',
        token,
        body: {
          readThrough,
          ...(baseRevision === undefined ? {} : { baseRevision }),
        },
      },
    );
  },

  updateThreadPreferences(
    threadId: string,
    preferences: ConversationPreferences & { baseRevision: number },
    token: string,
  ) {
    return request<
      Pick<ThreadStateDTO, 'muted' | 'preferencesRevision'> &
        Partial<ConversationStateDTO>
    >(`/api/threads/${threadId}/preferences`, {
      method: 'PATCH',
      token,
      body: preferences,
    });
  },

  hideConversation(threadId: string, baseRevision: number, token: string) {
    return request<ConversationStateDTO>(
      `/api/threads/${encodeURIComponent(threadId)}/hide`,
      { method: 'POST', token, body: { baseRevision } },
    );
  },

  clearConversationHistory(
    threadId: string,
    baseRevision: number,
    token: string,
  ) {
    return request<ConversationStateDTO>(
      `/api/threads/${encodeURIComponent(threadId)}/clear-history`,
      { method: 'POST', token, body: { baseRevision } },
    );
  },

  deleteMessage(threadId: string, messageId: string, token: string) {
    return request<{ ok: boolean }>(
      `/api/threads/${threadId}/messages/${messageId}`,
      {
        method: 'DELETE',
        token,
      },
    );
  },

  async batchDeleteMessages(
    threadId: string,
    messageIds: string[],
    token: string,
  ) {
    if (
      messageIds.length < 1 ||
      messageIds.length > maxBatchDeleteSelection ||
      !messageIds.every(isMessageUuid) ||
      new Set(messageIds.map(id => id.toLowerCase())).size !== messageIds.length
    )
      throw new Error('请选择 1 到 20 条不同的聊天消息。');

    const submittedIds = [...messageIds];
    const response = await request<{ results?: unknown }>(
      `/api/threads/${encodeURIComponent(threadId)}/messages/batch-delete`,
      { method: 'POST', token, body: { messageIds: submittedIds } },
    );
    const results = response?.results;
    if (
      !Array.isArray(results) ||
      results.length !== submittedIds.length ||
      !results.every((result, index) =>
        isBatchDeleteResult(result, submittedIds[index]),
      )
    )
      throw new Error('批量删除结果无效，请重试确认。');
    return { results: results as ChatBatchDeleteResult[] };
  },

  async recallMessage(
    threadId: string,
    messageId: string,
    token: string,
    mode?: ChatMessageRecallMode,
  ) {
    const result = await request<{ message: MessageDTO }>(
      `/api/threads/${threadId}/messages/${messageId}/recall`,
      {
        method: 'POST',
        token,
        ...(mode && { body: { mode } }),
      },
    );
    if (
      mode === 'moderation' &&
      (result?.message?.id !== messageId ||
        result.message.threadId !== threadId ||
        !result.message.recalledAt)
    )
      throw new Error('GROUP_MODERATED_RECALL_INVALID_RECEIPT');
    return result;
  },
};
