import type { RefObject } from 'react';
import type { MessageDTO } from '../../../models/api';
import type { Language } from '../../../models/language';
import { textFor } from '../../../shared/i18n';
import { MiaoxunApiError } from '../../../services/api/http';
import type { useChatHistoryAnchor } from '../useChatHistoryAnchor';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import {
  mergeMessages,
  type ChatMessage,
  type ChatThread,
} from '../../session';

type HistoryDestination = {
  origin: 'pin' | 'mention' | 'quote';
  isAvailable: () => boolean;
  limit?: number;
};

export type ChatHistoryRequest = {
  before?: string;
  around?: string;
  isolated?: boolean;
  limit?: number;
  isCurrent?: () => boolean;
  beforeApply?: () => void;
  destination?: HistoryDestination;
};

export type ChatHistoryPage = {
  items: ChatMessage[];
  nextCursor: string | null;
  historyRevision: number;
  hasNewer?: boolean;
};

type SearchWindow = ChatHistoryPage & {
  scope: string;
  messageId: string;
  revision: number;
  origin?: HistoryDestination['origin'];
};

type RequestState = {
  scope: string;
  request: ChatHistoryRequest;
  kind: 'loading' | 'error';
  error?: unknown;
};

export function useChatHistory(
  scope: string,
  thread: ChatThread,
  load?: (request?: ChatHistoryRequest) => Promise<ChatHistoryPage>,
  getDeletedMessageIds?: (threadId: string) => ReadonlySet<string> | undefined,
) {
  const isCurrent = useCurrentScope(scope);
  const [window, setWindow] = useState<SearchWindow>();
  const [activity, setActivity] = useState<RequestState>();
  const serial = useRef(0);
  const running = useRef<{ scope: string; around?: string } | undefined>(
    undefined,
  );
  const searchWindow = load && window?.scope === scope ? window : undefined;
  const status = load && activity?.scope === scope ? activity : undefined;
  const cursor = searchWindow
    ? searchWindow.nextCursor
    : thread.historyPage?.nextCursor;
  const deletedIds = searchWindow && getDeletedMessageIds?.(thread.id);
  const visibleMessages = useMemo(() => {
    if (!searchWindow) return thread.messages;
    const liveMessages = new Map(
      thread.messages.map(message => [message.id, message]),
    );
    return mergeMessages(
      searchWindow.items,
      searchWindow.items.flatMap(message => {
        const current =
          liveMessages.get(message.id) ??
          thread.historyCorrections?.get(message.id);
        return current ? [current] : [];
      }),
    ).filter(
      message => !deletedIds || !deletedIds.has(message.id.toLowerCase()),
    );
  }, [deletedIds, searchWindow, thread.historyCorrections, thread.messages]);

  const returnToLive = useCallback(() => {
    running.current = undefined;
    setActivity(undefined);
    setWindow(undefined);
  }, []);

  const cancelAround = useCallback(() => {
    if (running.current?.scope === scope && running.current.around)
      running.current = undefined;
    setActivity(current =>
      current?.scope === scope && current.request.around ? undefined : current,
    );
  }, [scope]);

  const read = useCallback(
    async (request: ChatHistoryRequest) => {
      if (!load || !isCurrent()) return false;
      if (running.current?.scope === scope && !request.around) return false;
      const revision = ++serial.current;
      const operation = { scope, around: request.around };
      running.current = operation;
      const isActive = () => isCurrent() && running.current === operation;
      setActivity({ scope, request, kind: 'loading' });
      try {
        const page = await load({ ...request, isCurrent: isActive });
        if (!isActive()) return false;
        if (
          (request.isolated || request.around) &&
          page.historyRevision !== (thread.historyRevision ?? 0)
        )
          throw new Error('CHAT_HISTORY_CHANGED');
        if (request.around) {
          if (
            request.destination?.isAvailable() === false ||
            !page.items.some(
              message =>
                message.id === request.around &&
                !message.deletedAt &&
                !message.recalledAt,
            )
          )
            throw new Error('CHAT_HISTORY_TARGET_UNAVAILABLE');
          setWindow({
            ...page,
            scope,
            messageId: request.around,
            revision,
            origin: request.destination?.origin,
          });
        } else if (request.isolated && searchWindow) {
          setWindow({
            ...searchWindow,
            items: mergeMessages(page.items, searchWindow.items),
            nextCursor: page.nextCursor,
          });
        }
        setActivity(undefined);
        return true;
      } catch (error) {
        if (isActive()) setActivity({ scope, request, kind: 'error', error });
        return false;
      } finally {
        if (isActive()) running.current = undefined;
      }
    },
    [isCurrent, load, scope, searchWindow, thread.historyRevision],
  );
  const initialize = useCallback(() => read({}), [read]);

  return {
    cursor,
    searchWindow,
    status,
    visibleMessages,
    returnToLive,
    cancelAround,
    initialize,
    loadOlder: (beforeApply?: () => void) =>
      typeof cursor === 'string'
        ? read({ before: cursor, isolated: Boolean(searchWindow), beforeApply })
        : undefined,
    openAround: (messageId: string, destination?: HistoryDestination) =>
      read({ around: messageId, limit: destination?.limit, destination }),
    retry: (beforeApply?: () => void) =>
      status?.kind === 'error'
        ? read({ ...status.request, beforeApply })
        : undefined,
  };
}

export function useTimelineHistory({
  thread,
  chatScope,
  onLoadHistory,
  getDeletedMessageIds,
  language,
}: {
  thread: ChatThread;
  chatScope: string;
  onLoadHistory?: (request?: ChatHistoryRequest) => Promise<ChatHistoryPage>;
  getDeletedMessageIds?: (threadId: string) => ReadonlySet<string> | undefined;
  language: Language;
}) {
  const historyRevision = thread.historyRevision ?? 0;
  const historyRevisionRef = useRef(historyRevision);
  historyRevisionRef.current = historyRevision;
  const historyScope = `${chatScope}:${historyRevision}:${
    thread.historyRecoveryGeneration ?? 0
  }`;
  const history = useChatHistory(
    historyScope,
    thread,
    onLoadHistory,
    getDeletedMessageIds,
  );
  const {
    cursor: historyCursor,
    searchWindow,
    status: historyRequest,
    initialize: initializeHistory,
  } = history;
  const historyError =
    historyRequest?.kind === 'error'
      ? (historyRequest.error instanceof MiaoxunApiError &&
          historyRequest.error.status === 404) ||
        (historyRequest.error instanceof Error &&
          historyRequest.error.message === 'CHAT_HISTORY_TARGET_UNAVAILABLE')
        ? textFor(
            language,
            '这条消息已不可用。',
            'This message is no longer available.',
          )
        : textFor(
            language,
            '聊天记录加载失败。',
            'Could not load chat history.',
          )
      : undefined;
  const historyInitialization = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      !onLoadHistory ||
      historyCursor !== undefined ||
      historyInitialization.current === historyScope
    )
      return;
    historyInitialization.current = historyScope;
    initializeHistory();
  }, [initializeHistory, historyCursor, historyScope, onLoadHistory]);
  const [historyFocus, setHistoryFocus] = useState<{
    scope: string;
    messageId: string;
    revision: number;
    windowRevision?: number;
    origin?: 'pin' | 'quote';
  }>();
  const historyFocusRequest = useRef(0);
  const historyTarget =
    historyFocus?.scope === historyScope &&
    historyFocus.windowRevision === searchWindow?.revision
      ? historyFocus
      : searchWindow;

  return {
    ...history,
    historyRevision,
    historyRevisionRef,
    historyScope,
    historyError,
    historyFocus,
    setHistoryFocus,
    historyFocusRequest,
    historyTarget,
  };
}

export function useHistoryNavigation({
  history,
  historyIndex,
  threadId,
  language,
  getDeletedMessageIds,
  recalledHistoryMessageIds,
  isPinTargetUnavailable,
  isChatActive,
  onActionError,
  onLoadHistory,
  onRefreshThread,
  scroll,
  isChatInteractionBlocked,
  openUnreadMention,
  onUnreadMentionReturnToLatest,
}: {
  history: ReturnType<typeof useTimelineHistory>;
  historyIndex: number;
  threadId: string;
  language: Language;
  getDeletedMessageIds?: (threadId: string) => ReadonlySet<string> | undefined;
  recalledHistoryMessageIds: ReadonlySet<string>;
  isPinTargetUnavailable: (id: string) => boolean;
  isChatActive: () => boolean;
  onActionError: (message: string) => void;
  onLoadHistory?: (request?: ChatHistoryRequest) => Promise<ChatHistoryPage>;
  onRefreshThread?: (signal?: AbortSignal) => Promise<void>;
  isChatInteractionBlocked: boolean;
  scroll: {
    userPulledForHistory: RefObject<boolean>;
    historyAnchor: ReturnType<typeof useChatHistoryAnchor>;
    captureHistoryAnchor: () => void;
    liveScrollIntent: RefObject<string | null>;
    pauseFollowing: () => void;
    follow: () => void;
    setNearLatest: (near: boolean) => void;
    scrollToBottom: (animated: boolean) => void;
  };
  openUnreadMention: boolean;
  onUnreadMentionReturnToLatest?: () => void;
}) {
  const {
    historyRevision,
    historyRevisionRef,
    historyScope,
    historyError,
    cursor: historyCursor,
    searchWindow,
    status: historyRequest,
    setHistoryFocus,
    historyTarget,
    historyFocusRequest,
  } = history;
  const {
    userPulledForHistory,
    historyAnchor,
    captureHistoryAnchor,
    liveScrollIntent,
    pauseFollowing,
    follow,
    setNearLatest,
    scrollToBottom,
  } = scroll;
  const requestOlderHistory = () => {
    if (
      !userPulledForHistory.current ||
      isChatInteractionBlocked ||
      historyRequest ||
      typeof historyCursor !== 'string'
    )
      return;
    userPulledForHistory.current = false;
    pauseFollowing();
    history.loadOlder(captureHistoryAnchor);
  };
  const loadHistory = () => {
    if (historyError && !historyRequest?.request.around)
      history.retry(captureHistoryAnchor);
    else if (historyCursor === undefined) history.initialize();
    else {
      pauseFollowing();
      history.loadOlder(captureHistoryAnchor);
    }
  };
  const openHistoryMessage = async (
    result: Pick<
      MessageDTO,
      'id' | 'deletedAt' | 'recalledAt' | 'historyRevision'
    >,
    origin?: 'pin' | 'quote',
  ) => {
    const revision = ++historyFocusRequest.current;
    history.cancelAround();
    if (
      result.deletedAt ||
      result.recalledAt ||
      (result.historyRevision !== undefined &&
        result.historyRevision !== historyRevision) ||
      getDeletedMessageIds?.(threadId)?.has(result.id) ||
      recalledHistoryMessageIds.has(result.id)
    ) {
      onActionError(
        textFor(
          language,
          '这条消息已不可用。',
          'This message is no longer available.',
        ),
      );
      return;
    }
    liveScrollIntent.current = null;
    historyAnchor.cancel();
    pauseFollowing();
    if (
      !history.visibleMessages.some(
        item => item.id === result.id && !item.recalledAt,
      )
    ) {
      if (onLoadHistory) {
        await history.openAround(
          result.id,
          origin
            ? {
                origin,
                isAvailable: () =>
                  historyRevisionRef.current === historyRevision &&
                  !isPinTargetUnavailable(result.id),
              }
            : undefined,
        );
        return;
      }
      try {
        await onRefreshThread?.();
      } catch {
        if (isChatActive() && historyFocusRequest.current === revision)
          onActionError(
            textFor(
              language,
              '无法读取原消息，请重试。',
              'Could not load the original message. Try again.',
            ),
          );
        return;
      }
    }
    if (isChatActive() && historyFocusRequest.current === revision)
      setHistoryFocus({
        scope: historyScope,
        messageId: result.id,
        revision,
        windowRevision: searchWindow?.revision,
        origin,
      });
  };
  const returnToLive = history.returnToLive;
  const returnToLatest = useCallback(() => {
    historyFocusRequest.current += 1;
    historyAnchor.cancel();
    setHistoryFocus(undefined);
    returnToLive();
    setNearLatest(true);
    follow();
    scrollToBottom(false);
  }, [
    follow,
    historyAnchor,
    historyFocusRequest,
    returnToLive,
    scrollToBottom,
    setHistoryFocus,
    setNearLatest,
  ]);
  const openLatest = () => {
    returnToLatest();
    if (openUnreadMention) onUnreadMentionReturnToLatest?.();
  };
  useEffect(() => {
    if (!historyTarget || historyIndex >= 0) return;
    onActionError(
      textFor(
        language,
        '这条消息已不可用。',
        'This message is no longer available.',
      ),
    );
    if (searchWindow) returnToLatest();
    else setHistoryFocus(undefined);
  }, [
    historyIndex,
    historyTarget,
    language,
    onActionError,
    returnToLatest,
    searchWindow,
    setHistoryFocus,
  ]);

  return {
    requestOlderHistory,
    loadHistory,
    openHistoryMessage,
    openLatest,
    returnToLatest,
  };
}
