import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { apiClient } from '../../services/apiClient';
import { removeThreadMessages, sortThreadsByActivity } from './sessionMappers';
import { ChatThread } from './sessionTypes';
import { useSessionSetter } from './useSessionSetter';
import type { SessionScope } from './useSessionScope';

export function useSessionThreads(scope: SessionScope) {
  const {
    token,
    chatBatchDeleteEnabled,
    threads,
    setThreadsState,
    tokenRef,
    isCurrentSession,
    sessionVersionRef,
  } = scope;

  const [deletedMessageIds, setDeletedMessageIds] = useState<
    ReadonlyMap<string, ReadonlySet<string>>
  >(() => new Map());
  const [groupMessagePinSync, setGroupMessagePinSync] = useState({
    enabled: false,
    version: 0,
  });
  const [groupAnnouncementSync, setGroupAnnouncementSync] = useState({
    enabled: false,
    version: 0,
  });
  const [chatSyncFailed, setChatSyncFailed] = useState(false);

  const activeThreadIdRef = useRef<string | null>(null);

  const deletedMessageIdsRef = useRef(deletedMessageIds);

  const groupThreadsSyncRevisionRef = useRef(0);
  const lastSyncAtRef = useRef<string | null>(null);
  const chatSyncCursorRef = useRef<string | null>(null);
  const historyRecoveryGenerationRef = useRef(0);
  const chatSyncRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncPromiseRef = useRef<Promise<void> | null>(null);

  const clearChatSyncRetry = useCallback(() => {
    if (chatSyncRetryRef.current === null) return;
    clearTimeout(chatSyncRetryRef.current);
    chatSyncRetryRef.current = null;
  }, []);
  useEffect(() => clearChatSyncRetry, [clearChatSyncRetry]);

  const applyGroupMessagePinCapability = useCallback((enabled: boolean) => {
    setGroupMessagePinSync(current => {
      if (enabled) return { enabled, version: current.version + 1 };
      return current.enabled ? { ...current, enabled } : current;
    });
  }, []);

  const applyGroupAnnouncementCapability = useCallback((enabled: boolean) => {
    setGroupAnnouncementSync(current => {
      if (enabled) return { enabled, version: current.version + 1 };
      return current.enabled ? { ...current, enabled } : current;
    });
  }, []);

  const invalidateGroupChatDetails = useCallback(() => {
    // The announcement may be open directly from the list, with no chat mounted.
    setGroupAnnouncementSync(current =>
      current.enabled ? { ...current, version: current.version + 1 } : current,
    );
    if (!activeThreadIdRef.current) return;
    setGroupMessagePinSync(current =>
      current.enabled ? { ...current, version: current.version + 1 } : current,
    );
  }, []);

  const setThreads = useCallback(
    (value: SetStateAction<ChatThread[]>) => {
      const version = sessionVersionRef.current;
      setThreadsState(current => {
        if (sessionVersionRef.current !== version) return current;
        const next = typeof value === 'function' ? value(current) : value;
        const deletedIdsByThread = deletedMessageIdsRef.current;
        if (!deletedIdsByThread.size) return next;

        const reconciled = next.map(thread => {
          const deletedIds = deletedIdsByThread.get(thread.id);
          return deletedIds ? removeThreadMessages(thread, deletedIds) : thread;
        });
        return reconciled.some((thread, index) => thread !== next[index])
          ? sortThreadsByActivity(reconciled)
          : next;
      });
    },
    [sessionVersionRef, setThreadsState],
  );

  const rememberDeletedMessages = useCallback(
    (messageIdsByThread: Record<string, string[]>) => {
      const current = deletedMessageIdsRef.current;
      let next: Map<string, ReadonlySet<string>> | undefined;
      for (const [threadId, messageIds] of Object.entries(messageIdsByThread)) {
        const previous = current.get(threadId);
        const ids = messageIds.map(id =>
          id.startsWith('local-') ? id : id.toLowerCase(),
        );
        if (!ids.some(id => !previous?.has(id))) continue;
        next ??= new Map(current);
        next.set(threadId, new Set([...(previous ?? []), ...ids]));
      }
      if (!next) return;
      // The ref filters queued history merges before the next render, while
      // the snapshot also updates drafts whose deleted row was never loaded.
      deletedMessageIdsRef.current = next;
      setDeletedMessageIds(next);
    },
    [],
  );

  const getDeletedMessageIds = useCallback(
    (threadId: string) =>
      tokenRef.current === token
        ? deletedMessageIdsRef.current.get(threadId)
        : undefined,
    [token, tokenRef],
  );

  const applyDeletedMessages = useCallback(
    (threadId: string, messageIds: string[]) => {
      if (tokenRef.current !== token || !isCurrentSession()) return;
      rememberDeletedMessages({ [threadId]: messageIds });
      setThreads(current => current);
    },
    [isCurrentSession, rememberDeletedMessages, setThreads, token, tokenRef],
  );

  const deleteMessage = useCallback(
    async (threadId: string, messageId: string) => {
      if (tokenRef.current !== token || !isCurrentSession())
        throw new Error('登录账号已切换。');
      if (messageId.startsWith('local-')) {
        applyDeletedMessages(threadId, [messageId]);
        return;
      }
      if (!token) throw new Error('请先登录。');

      const version = sessionVersionRef.current;
      const result = await apiClient.deleteMessage(threadId, messageId, token);
      if (sessionVersionRef.current !== version || !isCurrentSession())
        throw new Error('登录账号已切换。');
      if (result?.ok !== true) throw new Error('删除消息未获确认。');
      applyDeletedMessages(threadId, [messageId]);
    },
    [
      applyDeletedMessages,
      isCurrentSession,
      sessionVersionRef,
      token,
      tokenRef,
    ],
  );

  const batchDeleteMessages = useCallback(
    async (threadId: string, messageIds: string[]) => {
      if (!token || tokenRef.current !== token || !isCurrentSession())
        throw new Error('请先登录。');
      if (!chatBatchDeleteEnabled)
        throw new Error('当前服务暂不支持批量删除。');

      const version = sessionVersionRef.current;
      const { results } = await apiClient.batchDeleteMessages(
        threadId,
        messageIds,
        token,
      );
      if (sessionVersionRef.current !== version || !isCurrentSession())
        throw new Error('登录账号已切换。');

      applyDeletedMessages(
        threadId,
        results
          .filter(result => result.status !== 'unavailable')
          .map(result => result.messageId),
      );
      return results;
    },
    [
      applyDeletedMessages,
      chatBatchDeleteEnabled,
      isCurrentSession,
      sessionVersionRef,
      token,
      tokenRef,
    ],
  );

  const setSessionThreads = useSessionSetter(token, tokenRef, setThreads);

  const butlerThread = useMemo(
    () => threads.find(thread => thread.agentId === 'miaoxun-butler') || null,
    [threads],
  );

  const setActiveThreadId = useCallback((threadId: string | null) => {
    activeThreadIdRef.current = threadId;
  }, []);

  const chatHistoryRecoveryGeneration = historyRecoveryGenerationRef.current;

  return {
    setDeletedMessageIds,
    groupMessagePinSync,
    groupAnnouncementSync,
    chatSyncFailed,
    setChatSyncFailed,
    activeThreadIdRef,
    deletedMessageIdsRef,
    groupThreadsSyncRevisionRef,
    lastSyncAtRef,
    chatSyncCursorRef,
    historyRecoveryGenerationRef,
    chatSyncRetryRef,
    syncPromiseRef,
    clearChatSyncRetry,
    applyGroupMessagePinCapability,
    applyGroupAnnouncementCapability,
    invalidateGroupChatDetails,
    setThreads,
    rememberDeletedMessages,
    getDeletedMessageIds,
    applyDeletedMessages,
    deleteMessage,
    batchDeleteMessages,
    setSessionThreads,
    butlerThread,
    setActiveThreadId,
    chatHistoryRecoveryGeneration,
  };
}

export type SessionThreads = ReturnType<typeof useSessionThreads>;
