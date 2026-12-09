import type { AIContextReference } from '../../models/aiTask';
import type { ContentPreviewContext } from '../../models/chatContentPreview';
import { usesAgentDispatch } from '../../models/agentDispatch';
import {
  WorkspaceDiscussionContext,
  isWorkspaceDiscussionContext,
  workspaceContextSelector,
} from '../../models/workspaceContext';
import { Dispatch, SetStateAction, useCallback, useRef } from 'react';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  ButlerClientContextPayload,
  ChatMessageRecallMode,
  ConversationPreferences,
  GroupMentionInput,
  MessageDTO,
  ThreadStateDTO,
} from '../../models/api';
import { apiClient } from '../../services/apiClient';
import { MiaoxunApiError } from '../../services/api/http';
import { groupMuteStateFromError } from '../../services/api/groupChatApi';
import { isConversationState } from '../../services/api/messageApi';
import {
  assertAgentWorkspaceContract,
  assertAIContract,
  assertChatContentContract,
} from '../../services/aiContract';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import {
  AssistMessageSource,
  normalizeAssistMessageSource,
} from '../assist/assistMessageSource';
import { appErrorMessage } from './sessionDefaults';
import {
  applyThreadState,
  groupMembershipForThread,
  isOrdinaryConversation,
  mapMessage,
  mergeThreads,
  mergeThreadMessageActivity,
  rememberHistoryCorrections,
  sortThreadsByActivity,
} from './sessionMappers';
import { ChatMessage, ChatThread } from './sessionTypes';

type UseMessageActionsOptions = {
  token: string;
  threads: ChatThread[];
  currentUserName?: string;
  chatConversationManagementEnabled?: boolean;
  chatGroupMentionsEnabled?: boolean;
  chatHistoryPaginationEnabled?: boolean;
  loadConversationHistory?: (threadId: string) => Promise<unknown>;
  makeButlerContext: (currentPage: string) => ButlerClientContextPayload;
  setThreads: Dispatch<SetStateAction<ChatThread[]>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
};

export function useMessageActions({
  token,
  threads,
  currentUserName,
  chatConversationManagementEnabled = false,
  chatGroupMentionsEnabled = false,
  chatHistoryPaginationEnabled = false,
  loadConversationHistory,
  makeButlerContext,
  setThreads,
  setErrorMessage,
}: UseMessageActionsOptions) {
  const refreshes = useRef(new Map<string, Promise<void>>());
  const isCurrentSession = useCurrentScope(token);
  const inFlightSends = useRef(new Set<string>());
  const isMessageSendInFlight = useCallback(
    (threadId: string) => inFlightSends.current.has(threadId),
    [],
  );
  const threadReads = useRef(new Map<string, Set<number>>());
  const threadPreferenceWrites = useRef(new Map<string, Promise<void>>());
  const pendingMuteOperations = useRef(new Map<string, Promise<void>>());
  const conversationWrites = useRef(new Set<string>());
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const applyForwardReceipt = useCallback(
    (threadId: string, messages: MessageDTO[]) => {
      if (!isCurrentSession()) return;
      setThreads(current =>
        sortThreadsByActivity(
          current.map(thread =>
            thread.id === threadId
              ? mergeThreadMessageActivity(thread, messages.map(mapMessage))
              : thread,
          ),
        ),
      );
    },
    [isCurrentSession, setThreads],
  );
  const applyGroupMuteRejection = useCallback(
    (threadId: string, issue: unknown) => {
      const state = groupMuteStateFromError(issue);
      if (!state || !isCurrentSession()) return;
      setThreads(current =>
        current.map(thread =>
          thread.id === threadId &&
          groupMembershipForThread(thread) === 'active' &&
          state.groupManagementRevision >= (thread.groupManagementRevision ?? 0)
            ? applyThreadState(thread, state)
            : thread,
        ),
      );
    },
    [isCurrentSession, setThreads],
  );
  const sendMessage = useCallback(
    async (
      threadId: string,
      content: string,
      retryMessageId?: string,
      replyToMessageId?: string | null,
      contextRefs: AIContextReference[] = [],
      assistSource?: AssistMessageSource,
      butlerContextReset?: boolean,
      workspaceContext?: WorkspaceDiscussionContext,
      agentContextReset?: boolean,
      contentPreviewContext?: ContentPreviewContext,
      attachmentIds?: string[],
      stickerId?: string,
      mentions?: GroupMentionInput[],
    ) => {
      if (inFlightSends.current.has(threadId)) return false;
      const thread = threads.find(item => item.id === threadId);
      const isButler = thread?.agentId === 'miaoxun-butler';
      const isProfessional = usesAgentDispatch(thread?.agentId);
      const retryMessage = thread?.messages.find(
        message => message.id === retryMessageId,
      );
      if (
        retryMessageId &&
        (!retryMessage ||
          retryMessage.senderType !== 'user' ||
          retryMessage.localStatus !== 'failed' ||
          !retryMessage.clientMessageId)
      ) {
        setErrorMessage('原失败消息已不可重试，请刷新会话后核对原提交。');
        return false;
      }
      if (
        !retryMessageId &&
        attachmentIds?.length &&
        thread?.messages.some(
          message =>
            message.localStatus === 'failed' &&
            message.metadata?.attachmentIds?.some(id =>
              attachmentIds.includes(id),
            ),
        )
      ) {
        setErrorMessage('这组附件已有失败消息，请从原消息入口精确重试。');
        return false;
      }
      const originalReply = retryMessage?.metadata?.replyTo;
      const submittedReplyToMessageId = retryMessage
        ? originalReply &&
          typeof originalReply === 'object' &&
          'messageId' in originalReply &&
          typeof originalReply.messageId === 'string'
          ? originalReply.messageId
          : null
        : replyToMessageId;
      const submittedMentions = (
        retryMessage ? retryMessage.metadata?.groupMentions : mentions
      )?.map(mention => ({ ...mention }));
      const originalContent = retryMessage?.content ?? content;
      const submittedContent = submittedMentions?.length
        ? originalContent.trim()
        : originalContent;
      const submittedReferences = (
        retryMessage ? retryMessage.metadata?.contextRefs || [] : contextRefs
      ).map(reference => ({ ...reference }));
      const submittedResetValue = retryMessage
        ? retryMessage.metadata?.butlerContextReset
        : butlerContextReset;
      const submittedReset = isButler && submittedResetValue === true;
      const submittedAgentResetValue = retryMessage
        ? retryMessage.metadata?.agentContextReset
        : agentContextReset;
      const submittedAgentReset =
        isProfessional && submittedAgentResetValue === true;
      const submittedWorkspace = retryMessage
        ? retryMessage.metadata?.workspaceContext
        : workspaceContext;
      const submittedPreview = retryMessage
        ? retryMessage.metadata?.contentPreviewContext
        : contentPreviewContext;
      const submittedStickerId = retryMessage
        ? retryMessage.metadata?.sticker?.id
        : stickerId;
      const requestedSource = retryMessage
        ? retryMessage.metadata?.assistSource
        : assistSource;
      const originalAttachmentIds = retryMessage
        ? retryMessage.metadata?.attachmentIds || []
        : attachmentIds || [];
      const submittedAttachmentIds = [...originalAttachmentIds];
      let submittedSource: AssistMessageSource | undefined;
      try {
        if (
          submittedMentions?.length &&
          (thread?.kind !== 'group' || !thread.groupId || thread.agentId)
        )
          throw new Error('仅普通群聊支持提及成员。');
        if (submittedMentions?.length && !chatGroupMentionsEnabled)
          throw new Error('当前服务暂不支持群聊提及，请刷新后再试。');
        if (
          retryMessage &&
          attachmentIds !== undefined &&
          (attachmentIds.length !== originalAttachmentIds.length ||
            attachmentIds.some(
              (id, index) => id !== originalAttachmentIds[index],
            ))
        )
          throw new Error('失败消息的附件已固定，请按原附件重试。');
        if (
          submittedAttachmentIds.length &&
          ((thread?.kind !== 'direct' && thread?.kind !== 'group') ||
            thread?.agentId ||
            isButler ||
            isProfessional ||
            submittedReferences.length ||
            submittedResetValue !== undefined ||
            submittedAgentResetValue !== undefined ||
            submittedWorkspace !== undefined ||
            submittedPreview !== undefined ||
            requestedSource !== undefined)
        )
          throw new Error('普通聊天附件不能与 Agent、工作区或创作上下文混用。');
        if (submittedStickerId) {
          if (
            submittedContent.trim() ||
            submittedAttachmentIds.length ||
            submittedMentions?.length ||
            submittedReferences.length ||
            submittedReplyToMessageId ||
            submittedResetValue !== undefined ||
            submittedAgentResetValue !== undefined ||
            submittedWorkspace !== undefined ||
            submittedPreview !== undefined ||
            requestedSource !== undefined ||
            (thread?.kind !== 'direct' && thread?.kind !== 'group') ||
            thread?.agentId
          )
            throw new Error('自定义表情消息不能与文字、附件或其他上下文混用。');
        }
        if (
          submittedPreview &&
          (thread?.agentId !== 'comic-diary' ||
            submittedWorkspace ||
            submittedReset ||
            submittedAgentReset ||
            submittedReplyToMessageId)
        )
          throw new Error('创作修改关联不能混用其他回复或任务上下文。');
        if (
          submittedAgentResetValue !== undefined &&
          (!isProfessional ||
            submittedResetValue !== undefined ||
            submittedWorkspace !== undefined)
        )
          throw new Error('专业 Agent 的新需求不能混用管家或任务讨论上下文。');
        if (submittedResetValue !== undefined && !isButler)
          throw new Error('专业 Agent 不能使用管家上下文重置。');
        if (
          submittedWorkspace !== undefined &&
          ((!isButler && !(isProfessional && submittedWorkspace.nodeId)) ||
            !isWorkspaceDiscussionContext(submittedWorkspace) ||
            submittedReferences.length ||
            submittedReplyToMessageId ||
            submittedResetValue !== undefined)
        )
          throw new Error(
            '任务讨论关联无效，不能同时附加其他素材或回复。请重新打开原任务。',
          );
        // Retries keep the original location even if the user has navigated
        // elsewhere. A new caller cannot replace an accepted request's source.
        submittedSource = normalizeAssistMessageSource(requestedSource);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'AI 请求来源无效。',
        );
        return false;
      }
      const clientMessageId =
        retryMessage?.clientMessageId || createIdempotencyKey();
      const optimisticId = retryMessageId || `local-${clientMessageId}`;
      const optimistic: ChatMessage = {
        id: optimisticId,
        threadId,
        historyRevision: thread?.historyRevision,
        senderType: 'user',
        senderName: currentUserName || '我',
        content: submittedContent,
        clientMessageId,
        metadata: {
          ...(submittedPreview
            ? { contentPreviewContext: { ...submittedPreview } }
            : {}),
          ...(submittedAttachmentIds.length
            ? { attachmentIds: submittedAttachmentIds }
            : {}),
          ...(submittedStickerId
            ? { sticker: { id: submittedStickerId } }
            : {}),
          ...(submittedMentions?.length
            ? { groupMentions: submittedMentions }
            : {}),
          contextRefs: submittedReferences,
          ...(submittedReset ? { butlerContextReset: true } : {}),
          ...(submittedAgentReset ? { agentContextReset: true } : {}),
          ...(submittedSource ? { assistSource: submittedSource } : {}),
          ...(submittedWorkspace
            ? { workspaceContext: { ...submittedWorkspace } }
            : {}),
          ...(submittedReplyToMessageId
            ? { replyTo: { messageId: submittedReplyToMessageId } }
            : {}),
        },
        localStatus: 'sending',
      };

      inFlightSends.current.add(threadId);

      setThreads(current =>
        current.map(item =>
          item.id === threadId
            ? {
                ...item,
                messages: retryMessageId
                  ? item.messages.map(message =>
                      message.id === retryMessageId
                        ? {
                            ...message,
                            localStatus: 'sending',
                            localFailure: undefined,
                          }
                        : message,
                    )
                  : [...item.messages, optimistic],
              }
            : item,
        ),
      );

      if (!token) {
        const reply = isButler
          ? '请先在设置里登录后端账号。登录后我会读取同账号的聊天、粉丝数、小站设置和 Agent 记录。'
          : '请先登录后端账号后再发送消息。';
        const localNotice: ChatMessage = {
          id: `system-local-${Date.now()}`,
          threadId,
          senderType: 'system',
          senderName: '系统',
          content: reply,
        };
        setThreads(current =>
          current.map(item =>
            item.id === threadId
              ? {
                  ...item,
                  messages: [
                    ...item.messages.map(message =>
                      message.id === optimisticId
                        ? { ...message, localStatus: 'failed' as const }
                        : message,
                    ),
                    localNotice,
                  ],
                  lastContent: reply,
                }
              : item,
          ),
        );
        inFlightSends.current.delete(threadId);
        return false;
      }

      try {
        if (thread?.agentId === 'comic-diary') assertChatContentContract(token);
        if (isButler || isProfessional) assertAgentWorkspaceContract(token);
        else if (thread?.agentId || submittedReferences.length)
          assertAIContract(token);
        const messageOptions: [
          mentions?: GroupMentionInput[],
          albumChat?: boolean,
        ] =
          thread?.agentId === 'album-manager' && !submittedWorkspace
            ? [undefined, true]
            : submittedMentions?.length
            ? [submittedMentions]
            : [];
        const response = await apiClient.sendMessage(
          threadId,
          submittedContent,
          token,
          isButler
            ? makeButlerContext(
                submittedSource?.currentPage || 'messages.butler',
              )
            : null,
          submittedReplyToMessageId,
          clientMessageId,
          45000,
          submittedReferences,
          submittedReset || undefined,
          submittedWorkspace
            ? workspaceContextSelector(submittedWorkspace)
            : undefined,
          submittedAgentReset || undefined,
          submittedPreview,
          submittedAttachmentIds.length ? submittedAttachmentIds : undefined,
          submittedStickerId,
          ...messageOptions,
        );
        const incoming = response.messages.map(mapMessage);
        setThreads(current =>
          sortThreadsByActivity(
            current.map(item =>
              item.id === threadId
                ? {
                    ...mergeThreadMessageActivity(
                      {
                        ...item,
                        messages: item.messages.filter(
                          message => message.id !== optimisticId,
                        ),
                      },
                      incoming,
                    ),
                  }
                : item,
            ),
          ),
        );
        inFlightSends.current.delete(threadId);
        return true;
      } catch (error) {
        applyGroupMuteRejection(threadId, error);
        setErrorMessage(
          error instanceof Error ? error.message : '消息发送失败。',
        );
        setThreads(current =>
          current.map(item =>
            item.id === threadId
              ? {
                  ...item,
                  messages: item.messages.map(message =>
                    message.id === optimisticId
                      ? {
                          ...message,
                          localStatus: 'failed',
                          localFailure: {
                            message:
                              error instanceof Error
                                ? error.message
                                : '消息发送失败。',
                            ...(error instanceof MiaoxunApiError && error.code
                              ? { code: error.code }
                              : {}),
                          },
                        }
                      : message,
                  ),
                }
              : item,
          ),
        );
        inFlightSends.current.delete(threadId);
        return false;
      }
    },
    [
      applyGroupMuteRejection,
      chatGroupMentionsEnabled,
      currentUserName,
      makeButlerContext,
      setErrorMessage,
      setThreads,
      threads,
      token,
    ],
  );

  const refreshThreadMessages = useCallback(
    (threadId: string, signal?: AbortSignal) => {
      if (!token || !isCurrentSession() || signal?.aborted)
        return Promise.resolve();
      const key = `${token}:${threadId}`;
      const running = refreshes.current.get(key);
      if (running) return running;
      const thread = threadsRef.current.find(item => item.id === threadId);
      const bounded =
        thread &&
        chatHistoryPaginationEnabled &&
        loadConversationHistory &&
        isOrdinaryConversation(thread);
      const refresh = bounded
        ? loadConversationHistory(threadId).then(() => undefined)
        : (signal
            ? apiClient.messages(threadId, token, signal)
            : apiClient.messages(threadId, token)
          ).then(messages => {
            if (!isCurrentSession() || signal?.aborted) return;
            setThreads(current =>
              sortThreadsByActivity(
                current.map(item =>
                  item.id === threadId
                    ? mergeThreadMessageActivity(item, messages.map(mapMessage))
                    : item,
                ),
              ),
            );
          });
      if (signal) return refresh;
      const shared = refresh.finally(() => refreshes.current.delete(key));
      refreshes.current.set(key, shared);
      return shared;
    },
    [
      chatHistoryPaginationEnabled,
      isCurrentSession,
      loadConversationHistory,
      setThreads,
      token,
    ],
  );

  const recallMessage = useCallback(
    async (
      threadId: string,
      messageId: string,
      mode?: ChatMessageRecallMode,
    ) => {
      if (!token || !isCurrentSession()) {
        throw new Error('请先登录。');
      }
      const response = mode
        ? await apiClient.recallMessage(threadId, messageId, token, mode)
        : await apiClient.recallMessage(threadId, messageId, token);
      if (!isCurrentSession()) return;
      const message = mapMessage(response.message);
      setThreads(current =>
        current.map(thread => {
          if (thread.id !== threadId) return thread;
          return chatHistoryPaginationEnabled && isOrdinaryConversation(thread)
            ? rememberHistoryCorrections(thread, [message])
            : mergeThreadMessageActivity(thread, [message]);
        }),
      );
    },
    [chatHistoryPaginationEnabled, isCurrentSession, setThreads, token],
  );

  const markThreadRead = useCallback(
    async (
      threadId: string,
      readThrough: number,
      isCurrentScreen: () => boolean,
      {
        clearManualUnread = false,
        requireReceipt = false,
      }: { clearManualUnread?: boolean; requireReceipt?: boolean } = {},
    ) => {
      if (
        !token ||
        !isCurrentSession() ||
        (requireReceipt && !isCurrentScreen())
      )
        return;
      const key = JSON.stringify([token, threadId]);
      const positions = threadReads.current.get(key) || new Set<number>();
      if (positions.has(readThrough)) {
        if (requireReceipt) throw new Error('已读状态正在同步，请重试。');
        return;
      }
      positions.add(readThrough);
      threadReads.current.set(key, positions);
      const applyReadState = (state: ThreadStateDTO) => {
        const {
          unreadSequence,
          readSequence,
          unreadMentionCount,
          unreadMentionsUpdatedAt,
        } = state;
        if (
          !Number.isSafeInteger(unreadSequence) ||
          !Number.isSafeInteger(readSequence) ||
          readSequence < 0 ||
          readSequence > unreadSequence
        )
          throw new Error('服务器未返回有效的聊天已读位置。');
        if (isCurrentSession()) {
          setThreads(current =>
            sortThreadsByActivity(
              current.map(thread =>
                thread.id === threadId
                  ? applyThreadState(
                      thread,
                      chatConversationManagementEnabled &&
                        isConversationState(state)
                        ? state
                        : {
                            unreadSequence,
                            readSequence,
                            unreadMentionCount,
                            unreadMentionsUpdatedAt,
                          },
                    )
                  : thread,
              ),
            ),
          );
        }
      };
      try {
        const currentThread = threadsRef.current.find(
          thread => thread.id === threadId,
        );
        const base =
          chatConversationManagementEnabled && clearManualUnread
            ? currentThread?.preferencesRevision
            : undefined;
        const state =
          base === undefined
            ? await apiClient.markThreadRead(threadId, token, readThrough)
            : await apiClient.markThreadRead(
                threadId,
                token,
                readThrough,
                base,
              );
        applyReadState(state);
        if (requireReceipt && state.readSequence < readThrough)
          throw new Error('服务器未确认提及的已读状态。');
      } catch (error) {
        if (!isCurrentSession()) return;
        try {
          const state = await apiClient.threadState(threadId, token);
          applyReadState(state);
          if (requireReceipt && state.readSequence >= readThrough) return;
        } catch {
          // Keep the known position if the authoritative read also fails.
        }
        if (requireReceipt) throw error;
        if (isCurrentSession() && isCurrentScreen())
          setErrorMessage(appErrorMessage(error, '已读状态同步失败。'));
      } finally {
        positions.delete(readThrough);
        if (!positions.size) threadReads.current.delete(key);
      }
    },
    [
      chatConversationManagementEnabled,
      isCurrentSession,
      setErrorMessage,
      setThreads,
      token,
    ],
  );

  const applyConversationState = useCallback(
    (threadId: string, state: Partial<ThreadStateDTO>) => {
      if (!isCurrentSession()) return;
      setThreads(current =>
        sortThreadsByActivity(
          current.map(thread =>
            thread.id === threadId ? applyThreadState(thread, state) : thread,
          ),
        ),
      );
    },
    [isCurrentSession, setThreads],
  );

  const writeThreadPreferences = useCallback(
    async (
      threadId: string,
      patch: ConversationPreferences,
      managementRequired: boolean,
    ) => {
      if (!token || !isCurrentSession()) throw new Error('请先登录。');
      if (managementRequired && !chatConversationManagementEnabled)
        throw new Error('当前服务暂不支持会话管理。');
      const key = JSON.stringify([token, threadId]);
      const previous = threadPreferenceWrites.current.get(key);
      if (patch.muted !== undefined) {
        setThreads(current =>
          current.map(thread =>
            thread.id === threadId
              ? { ...thread, pendingMuted: patch.muted }
              : thread,
          ),
        );
      }

      const operation = Promise.resolve().then(async () => {
        if (previous) await previous.catch(() => undefined);
        if (!isCurrentSession()) throw new Error('登录账号已切换。');
        const write = async () => {
          const { preferencesRevision } = await apiClient.threadState(
            threadId,
            token,
          );
          if (!isCurrentSession()) throw new Error('登录账号已切换。');
          if (
            !Number.isSafeInteger(preferencesRevision) ||
            preferencesRevision < 0
          )
            throw new Error('服务器未返回有效的会话设置版本。');
          const preferences = await apiClient.updateThreadPreferences(
            threadId,
            { ...patch, baseRevision: preferencesRevision },
            token,
          );
          if (!isCurrentSession()) throw new Error('登录账号已切换。');
          if (
            (managementRequired && !isConversationState(preferences)) ||
            !Number.isSafeInteger(preferences?.preferencesRevision) ||
            preferences.preferencesRevision < preferencesRevision ||
            Object.entries(patch).some(
              ([field, value]) =>
                preferences[field as keyof ConversationPreferences] !== value,
            )
          )
            throw new Error('服务器未确认会话设置。');
          applyConversationState(threadId, preferences);
        };
        try {
          try {
            await write();
          } catch (error) {
            if (
              !(error instanceof MiaoxunApiError) ||
              error.code !== 'THREAD_PREFERENCES_CHANGED'
            )
              throw error;
            await write();
          }
        } catch (error) {
          if (!isCurrentSession()) throw new Error('登录账号已切换。');
          try {
            const state = await apiClient.threadState(threadId, token);
            if (isConversationState(state) || !managementRequired)
              applyConversationState(threadId, state);
          } catch {
            // Keep the last confirmed settings if the replacement fetch fails.
          }
          throw new Error(appErrorMessage(error, '会话设置同步失败。'));
        }
      });
      threadPreferenceWrites.current.set(key, operation);
      if (patch.muted !== undefined)
        pendingMuteOperations.current.set(key, operation);
      try {
        await operation;
      } finally {
        if (threadPreferenceWrites.current.get(key) === operation)
          threadPreferenceWrites.current.delete(key);
        if (pendingMuteOperations.current.get(key) === operation) {
          pendingMuteOperations.current.delete(key);
          if (isCurrentSession()) {
            setThreads(current =>
              current.map(thread =>
                thread.id === threadId
                  ? { ...thread, pendingMuted: undefined }
                  : thread,
              ),
            );
          }
        }
      }
    },
    [
      applyConversationState,
      chatConversationManagementEnabled,
      isCurrentSession,
      setThreads,
      token,
    ],
  );

  const setThreadMuted = useCallback(
    (threadId: string, muted: boolean) =>
      writeThreadPreferences(threadId, { muted }, false),
    [writeThreadPreferences],
  );

  const setConversationPreferences = useCallback(
    (threadId: string, patch: ConversationPreferences) =>
      writeThreadPreferences(threadId, patch, true),
    [writeThreadPreferences],
  );

  const changeConversation = useCallback(
    async (threadId: string, operation: 'read' | 'hide' | 'clear') => {
      if (!token || !isCurrentSession()) throw new Error('请先登录。');
      if (!chatConversationManagementEnabled)
        throw new Error('当前服务暂不支持会话管理。');
      const key = JSON.stringify([token, threadId]);
      if (conversationWrites.current.has(key))
        throw new Error('会话操作正在处理，请稍候。');
      conversationWrites.current.add(key);
      let current: Partial<ThreadStateDTO> | undefined =
        threadsRef.current.find(thread => thread.id === threadId);
      try {
        if (operation === 'read') {
          const state = await apiClient.threadState(threadId, token);
          if (!isCurrentSession()) throw new Error('登录账号已切换。');
          if (!isConversationState(state))
            throw new Error('会话未读状态尚未同步，请刷新后再试。');
          current = state;
        }
        const baseRevision = current?.preferencesRevision;
        if (!current || baseRevision === undefined)
          throw new Error('会话设置尚未同步，请刷新后再试。');
        const readThrough = current.unreadSequence ?? 0;
        const state =
          operation === 'read'
            ? await apiClient.markThreadRead(
                threadId,
                token,
                readThrough,
                baseRevision,
              )
            : operation === 'hide'
            ? await apiClient.hideConversation(threadId, baseRevision, token)
            : await apiClient.clearConversationHistory(
                threadId,
                baseRevision,
                token,
              );
        if (!isCurrentSession()) throw new Error('登录账号已切换。');
        if (
          !isConversationState(state) ||
          state.preferencesRevision < baseRevision ||
          (operation === 'read' && state.readSequence < readThrough) ||
          (operation === 'hide' && !state.hidden) ||
          (operation === 'clear' &&
            state.historyRevision <= (current.historyRevision ?? 0))
        )
          throw new Error('服务器未确认会话操作，请刷新后核对。');
        applyConversationState(threadId, state);
        if (operation === 'read' && state.manualUnread)
          throw new Error('其他设备已更新未读状态，请刷新后再试。');
      } catch (error) {
        if (
          isCurrentSession() &&
          error instanceof MiaoxunApiError &&
          (error.code === 'THREAD_PREFERENCES_CHANGED' || error.isNetworkError)
        ) {
          try {
            const latest = await apiClient.threadState(threadId, token);
            if (isConversationState(latest))
              applyConversationState(threadId, latest);
          } catch {
            // Preserve the original failure when refreshing state also fails.
          }
        }
        throw error;
      } finally {
        conversationWrites.current.delete(key);
      }
    },
    [
      applyConversationState,
      chatConversationManagementEnabled,
      isCurrentSession,
      token,
    ],
  );

  const markConversationRead = useCallback(
    (threadId: string) => changeConversation(threadId, 'read'),
    [changeConversation],
  );
  const hideConversation = useCallback(
    (threadId: string) => changeConversation(threadId, 'hide'),
    [changeConversation],
  );
  const clearConversationHistory = useCallback(
    (threadId: string) => changeConversation(threadId, 'clear'),
    [changeConversation],
  );

  const openFriendThread = useCallback(
    async (friendUserId: string) => {
      if (!token || !isCurrentSession()) {
        throw new Error('请先登录。');
      }
      const bundle = await apiClient.friendThread(friendUserId, token);
      if (!isCurrentSession()) throw new Error('登录账号已切换。');
      const thread: ChatThread = {
        ...bundle.thread,
        messages: bundle.messages.map(mapMessage),
      };
      setThreads(current =>
        isCurrentSession()
          ? mergeThreads(current, [thread], chatHistoryPaginationEnabled)
          : current,
      );
      return thread;
    },
    [chatHistoryPaginationEnabled, isCurrentSession, setThreads, token],
  );

  return {
    applyGroupMuteRejection,
    applyForwardReceipt,
    isMessageSendInFlight,
    sendMessage,
    refreshThreadMessages,
    recallMessage,
    markThreadRead,
    setThreadMuted,
    setConversationPreferences,
    markConversationRead,
    hideConversation,
    clearConversationHistory,
    openFriendThread,
  };
}
