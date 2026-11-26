import { useCallback, useMemo, useRef, useState } from 'react';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { mergeMessages } from '../session/sessionMappers';
import type { ChatMessage, ChatThread } from '../session/sessionTypes';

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
