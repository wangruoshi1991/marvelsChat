import { useCallback, useRef } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { ChatHistoryPageDTO } from '../../models/api';
import { MiaoxunApiError } from '../../services/api/http';
import type { ChatHistoryRequest } from '../../services/api/messageApi';
import { apiClient } from '../../services/apiClient';
import {
  applyHistoryCorrections,
  applyThreadState,
  isOrdinaryConversation,
  latestHistoryWindow,
  mapMessage,
  mergeThreadMessageActivity,
} from './sessionMappers';
import type { ChatMessage, ChatThread } from './sessionTypes';

type ConversationHistoryRequest = ChatHistoryRequest & {
  isolated?: boolean;
  isCurrent?: () => boolean;
  beforeApply?: () => void;
};

type ConversationHistoryPage = Omit<ChatHistoryPageDTO, 'items'> & {
  items: ChatMessage[];
};

export const chatHistoryChangedCode = 'CHAT_HISTORY_CHANGED';

const changedHistory = () =>
  new MiaoxunApiError('聊天记录已更新，请重新加载。', {
    status: 409,
    code: chatHistoryChangedCode,
  });

function pageMessages(
  thread: ChatThread,
  page: ChatHistoryPageDTO,
  deletedIds: ReadonlySet<string> | undefined,
) {
  return applyHistoryCorrections(
    page.items.filter(message => !deletedIds?.has(message.id)).map(mapMessage),
    thread.historyCorrections,
  );
}

export function useConversationHistory({
  token,
  enabled,
  threads,
  isCurrentSession,
  historyRecoveryGenerationRef,
  getDeletedMessageIds,
  setThreads,
}: {
  token: string;
  enabled: boolean;
  threads: ChatThread[];
  isCurrentSession: () => boolean;
  historyRecoveryGenerationRef: RefObject<number>;
  getDeletedMessageIds: (threadId: string) => ReadonlySet<string> | undefined;
  setThreads: Dispatch<SetStateAction<ChatThread[]>>;
}) {
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const lookup = useCallback(
    (threadId: string) =>
      threadsRef.current.find(thread => thread.id === threadId),
    [],
  );

  return useCallback(
    async (
      threadId: string,
      {
        isolated,
        isCurrent,
        beforeApply,
        before,
        around,
        limit,
      }: ConversationHistoryRequest = {},
    ): Promise<ConversationHistoryPage> => {
      const generation = historyRecoveryGenerationRef.current;
      const active = () => isCurrentSession() && (isCurrent?.() ?? true);
      const assertActive = () => {
        if (!active())
          throw new MiaoxunApiError('聊天记录加载已取消。', {
            code: 'CHAT_HISTORY_CANCELLED',
          });
        if (historyRecoveryGenerationRef.current !== generation)
          throw changedHistory();
      };

      assertActive();
      const initial = lookup(threadId);
      if (!token || !enabled || !initial || !isOrdinaryConversation(initial))
        throw new Error('该会话暂不支持分页读取聊天记录。');
      const independent = isolated || around !== undefined;
      if (before && !independent && initial.historyPage?.nextCursor !== before)
        throw changedHistory();

      const applyPage = (
        page: ChatHistoryPageDTO,
        requestBefore?: string,
        independentWindow?: boolean,
      ) => {
        assertActive();
        const current = lookup(threadId);
        if (
          !current ||
          page.historyRevision < (current.historyRevision ?? 0) ||
          (requestBefore &&
            page.historyRevision !== (initial.historyRevision ?? 0)) ||
          (requestBefore &&
            !independentWindow &&
            current.historyPage?.nextCursor !== requestBefore)
        )
          throw changedHistory();

        const items = pageMessages(
          current,
          page,
          getDeletedMessageIds(threadId),
        );
        if (
          !requestBefore &&
          !independentWindow &&
          page.historyRevision === (current.historyRevision ?? 0) &&
          !current.historyPage &&
          latestHistoryWindow(current, items).stale
        )
          throw changedHistory();

        // The setter compares again against its in-queue state, where a socket
        // clear or deletion may already have landed before the latest render.
        setThreads(all =>
          all.map(thread => {
            if (
              thread.id !== threadId ||
              historyRecoveryGenerationRef.current !== generation ||
              page.historyRevision < (thread.historyRevision ?? 0) ||
              (requestBefore &&
                !independentWindow &&
                thread.historyPage?.nextCursor !== requestBefore)
            )
              return thread;
            const canonical = applyThreadState(thread, {
              historyRevision: page.historyRevision,
            });
            if (independentWindow) return canonical;

            const messages = pageMessages(
              canonical,
              page,
              getDeletedMessageIds(threadId),
            );
            const window = requestBefore
              ? { thread: canonical, incoming: messages }
              : latestHistoryWindow(canonical, messages);
            if (!requestBefore && 'stale' in window && window.stale)
              return canonical;
            const merged = mergeThreadMessageActivity(
              window.thread,
              window.incoming,
            );
            return {
              ...merged,
              historyPage:
                requestBefore || !window.thread.historyPage
                  ? {
                      nextCursor: page.nextCursor,
                      historyRevision: page.historyRevision,
                    }
                  : window.thread.historyPage,
            };
          }),
        );

        return items;
      };

      let page: ChatHistoryPageDTO;
      try {
        page = await apiClient.messageHistory(threadId, token, {
          before,
          around,
          limit,
        });
      } catch (error) {
        assertActive();
        if (
          before &&
          error instanceof MiaoxunApiError &&
          error.code === chatHistoryChangedCode
        ) {
          try {
            const latest = await apiClient.messageHistory(threadId, token, {});
            applyPage(latest);
          } catch {
            // Report the original expired-cursor error and leave retry to UI.
          }
        }
        assertActive();
        throw error;
      }

      assertActive();
      if (before && page.items.length) beforeApply?.();
      const items = applyPage(page, before, independent);
      if (around && !items.some(item => item.id === around && !item.recalledAt))
        throw new MiaoxunApiError('这条消息已不可用。', { status: 404 });
      return { ...page, items };
    },
    [
      enabled,
      getDeletedMessageIds,
      historyRecoveryGenerationRef,
      isCurrentSession,
      lookup,
      setThreads,
      token,
    ],
  );
}
