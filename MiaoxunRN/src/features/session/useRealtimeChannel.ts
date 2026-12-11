import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MessageDTO, PresenceMode } from '../../models/api';
import { buildRealtimeUrl } from '../../services/apiClient';
import { isConversationState } from '../../services/api/messageApi';
import { trackRealtimeQueryTransport } from '../../shared/query/realtimeQueryTransport';
import { invalidateTaskQueries } from '../../shared/query/taskQueryEvents';
import {
  invalidateGroupJoinTasks,
  isGroupJoinResultKind,
} from '../messages/groupJoinNotice';
import { realtimeReconnectDelaysMs } from './sessionDefaults';
import {
  applyPresenceToRelationships,
  applyThreadState,
  isOrdinaryConversation,
  mapMessage,
  mergeThreadMessageActivity,
  mergeThreadState,
  rememberHistoryCorrections,
  sortThreadsByActivity,
} from './sessionMappers';
import { ChatThread, RealtimeStatus, RelationshipsState } from './sessionTypes';
import { useRealtimeTyping } from './useRealtimeTyping';

export type RealtimeNotificationNotice = {
  id: string | null;
  kind: string | null;
  title: string;
  body: string;
};

type RealtimeChannelOptions = {
  token: string;
  userId?: string;
  chatTypingEnabled: boolean;
  chatHistoryPaginationEnabled: boolean;
  canPublishTyping: boolean;
  isCurrentSession: () => boolean;
  refreshNotifications: () => Promise<void>;
  refreshRelationships: () => Promise<void>;
  incrementalSync: (
    showError?: boolean,
    syncAfterPending?: boolean,
  ) => Promise<void>;
  invalidateGroupChatDetails: () => void;
  applyDeletedMessages: (threadId: string, messageIds: string[]) => void;
  setThreads: Dispatch<SetStateAction<ChatThread[]>>;
  setRelationships: Dispatch<SetStateAction<RelationshipsState>>;
  setUserPresenceMode: (presenceMode: PresenceMode) => void;
  setRealtimeNotificationNotice: Dispatch<
    SetStateAction<RealtimeNotificationNotice | null>
  >;
};

export function useRealtimeChannel({
  token,
  userId,
  chatTypingEnabled,
  chatHistoryPaginationEnabled,
  canPublishTyping,
  isCurrentSession,
  refreshNotifications,
  refreshRelationships,
  incrementalSync,
  invalidateGroupChatDetails,
  applyDeletedMessages,
  setThreads,
  setRelationships,
  setUserPresenceMode,
  setRealtimeNotificationNotice,
}: RealtimeChannelOptions) {
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>('disconnected');
  const realtimeSocketRef = useRef<{ socket: WebSocket; token: string } | null>(
    null,
  );
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sendTypingFrame = useCallback(
    (threadId: string, active: boolean) => {
      const connection = realtimeSocketRef.current;
      if (
        !userId ||
        !isCurrentSession() ||
        connection?.token !== token ||
        connection.socket.readyState !== WebSocket.OPEN
      )
        return false;

      try {
        connection.socket.send(
          JSON.stringify({ type: 'thread.typing', threadId, active }),
        );
        return true;
      } catch {
        return false;
      }
    },
    [isCurrentSession, token, userId],
  );
  const {
    typingSnapshot,
    setTypingThread,
    reportTyping,
    receiveTyping,
    resetTyping,
  } = useRealtimeTyping({
    enabled: chatTypingEnabled,
    canPublish: canPublishTyping,
    userId,
    sendFrame: sendTypingFrame,
  });

  useEffect(() => {
    if (!token) {
      setRealtimeStatus('disconnected');
      return undefined;
    }

    const queryTransport = trackRealtimeQueryTransport();
    let reconnectAttempt = 0;
    let closedByEffect = false;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const reportBackgroundFailure = () => {
      setRealtimeStatus('error');
    };

    const connect = () => {
      clearReconnectTimer();
      setRealtimeStatus('connecting');
      const socket = new WebSocket(buildRealtimeUrl('/api/realtime'), [
        `miaoxun.auth.${token}`,
      ]);
      realtimeSocketRef.current = { socket, token };

      socket.onopen = () => {
        if (closedByEffect || realtimeSocketRef.current?.socket !== socket)
          return;
        reconnectAttempt = 0;
        if (isCurrentSession()) queryTransport.setOnline(true);
        setRealtimeStatus('connected');
      };
      socket.onerror = () => {
        if (closedByEffect || realtimeSocketRef.current?.socket !== socket)
          return;
        if (isCurrentSession()) queryTransport.setOnline(false);
        resetTyping();
        setRealtimeStatus('error');
      };
      socket.onclose = () => {
        if (closedByEffect || realtimeSocketRef.current?.socket !== socket)
          return;
        realtimeSocketRef.current = null;
        resetTyping();
        if (isCurrentSession()) queryTransport.setOnline(false);

        const delay =
          realtimeReconnectDelaysMs[
            Math.min(reconnectAttempt, realtimeReconnectDelaysMs.length - 1)
          ];
        reconnectAttempt += 1;
        setRealtimeStatus(current =>
          current === 'error' ? 'error' : 'disconnected',
        );
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
      socket.onmessage = event => {
        if (closedByEffect || realtimeSocketRef.current?.socket !== socket)
          return;
        const payload = parseRealtimePayload(event.data);
        if (!payload) {
          setRealtimeStatus('error');
          return;
        }
        if (!isCurrentSession()) return;

        if (
          payload.type === 'connection.ready' ||
          payload.type === 'connection.events.changed'
        ) {
          queryTransport.setTaskEvents(payload.events);
          invalidateTaskQueries();
          if (payload.type === 'connection.events.changed') return;
        }

        if (
          payload.type === 'tasks.changed' ||
          payload.type === 'workspaces.changed'
        ) {
          const task = payload.type === 'tasks.changed';
          const id = task ? payload.taskId : payload.workspaceId;
          if (
            typeof id === 'string' &&
            id &&
            Number.isSafeInteger(payload.revision) &&
            Number(payload.revision) > 0
          ) {
            invalidateTaskQueries(task ? 'tasks' : 'workspaces', id);
          }
          return;
        }

        if (payload.type === 'thread.typing') {
          if (socket.readyState === WebSocket.OPEN && isCurrentSession())
            receiveTyping(payload);
          return;
        }

        if (
          payload.type === 'connection.ready' ||
          payload.type === 'threads.changed'
        ) {
          if (!isCurrentSession()) return;
          // Open group detail panels can revalidate even if app sync fails.
          invalidateGroupChatDetails();
          invalidateGroupJoinTasks(
            payload.type === 'threads.changed' ? 'approvals' : undefined,
          );
          incrementalSync(false, true).catch(reportBackgroundFailure);
          return;
        }

        if (payload.type === 'thread.management.changed') {
          const { threadId, state } = payload;
          if (typeof threadId !== 'string' || !isConversationState(state)) {
            setRealtimeStatus('error');
            return;
          }
          if (!isCurrentSession()) return;
          setThreads(current =>
            sortThreadsByActivity(
              current.map(thread =>
                thread.id === threadId
                  ? applyThreadState(thread, state)
                  : thread,
              ),
            ),
          );
          return;
        }

        if (
          (payload.type === 'thread.message' ||
            payload.type === 'thread.message.updated') &&
          'message' in payload
        ) {
          const isNewMessage = payload.type === 'thread.message';
          const message = mapMessage(payload.message as MessageDTO);
          setThreads(current =>
            sortThreadsByActivity(
              current.map(thread => {
                if (thread.id !== message.threadId) return thread;
                if (
                  !isNewMessage &&
                  chatHistoryPaginationEnabled &&
                  isOrdinaryConversation(thread)
                )
                  return rememberHistoryCorrections(thread, [message]);
                const merged = mergeThreadMessageActivity(thread, [message]);
                if (merged === thread || !isNewMessage) return merged;
                return {
                  ...merged,
                  ...mergeThreadState(merged, {
                    unreadSequence: message.unreadSequence,
                  }),
                };
              }),
            ),
          );
          return;
        }

        if (payload.type === 'thread.messages.deleted') {
          if (
            typeof payload.threadId !== 'string' ||
            !Array.isArray(payload.messageIds) ||
            !payload.messageIds.every(id => typeof id === 'string')
          ) {
            setRealtimeStatus('error');
            return;
          }
          applyDeletedMessages(payload.threadId, payload.messageIds);
          return;
        }

        if (
          payload.type === 'notification.changed' ||
          payload.type === 'relationships.changed'
        ) {
          if (payload.type === 'notification.changed') {
            if (payload.reason === 'group.join.queue.changed') {
              invalidateGroupJoinTasks('approvals');
              return;
            }
            if (isGroupJoinResultKind(payload.notificationKind)) {
              invalidateGroupJoinTasks('mine');
            }
            const title =
              typeof payload.title === 'string' ? payload.title.trim() : '';
            const body =
              typeof payload.body === 'string' ? payload.body.trim() : '';
            if (title || body) {
              setRealtimeNotificationNotice({
                id:
                  typeof payload.notificationId === 'string'
                    ? payload.notificationId
                    : null,
                kind:
                  typeof payload.notificationKind === 'string'
                    ? payload.notificationKind
                    : null,
                title,
                body,
              });
            }
          }
          refreshNotifications().catch(reportBackgroundFailure);
          incrementalSync(
            false,
            payload.reason === 'social.visibility.changed',
          ).catch(reportBackgroundFailure);
          if (payload.type === 'relationships.changed') {
            refreshRelationships().catch(reportBackgroundFailure);
          }
          return;
        }

        if (payload.type === 'presence.changed') {
          const changedUserId =
            'userId' in payload && typeof payload.userId === 'string'
              ? payload.userId
              : '';
          const presenceStatus =
            'presenceStatus' in payload &&
            (payload.presenceStatus === 'online' ||
              payload.presenceStatus === 'offline')
              ? payload.presenceStatus
              : null;
          const presenceMode =
            'presenceMode' in payload &&
            (payload.presenceMode === 'online' ||
              payload.presenceMode === 'offline' ||
              payload.presenceMode === 'hidden')
              ? payload.presenceMode
              : null;

          if (changedUserId && changedUserId === userId && presenceMode) {
            setUserPresenceMode(presenceMode);
          }
          if (changedUserId && presenceStatus) {
            setThreads(current =>
              current.map(thread =>
                thread.peerUserId === changedUserId
                  ? { ...thread, peerPresenceStatus: presenceStatus }
                  : thread,
              ),
            );
            setRelationships(current =>
              applyPresenceToRelationships(
                current,
                changedUserId,
                presenceStatus,
              ),
            );
          }
          incrementalSync().catch(reportBackgroundFailure);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      clearReconnectTimer();
      queryTransport.dispose();
      const socket = realtimeSocketRef.current?.socket;
      resetTyping();
      if (socket) {
        realtimeSocketRef.current = null;
        socket.close();
      }
    };
  }, [
    applyDeletedMessages,
    chatHistoryPaginationEnabled,
    incrementalSync,
    invalidateGroupChatDetails,
    isCurrentSession,
    receiveTyping,
    refreshNotifications,
    refreshRelationships,
    resetTyping,
    setRelationships,
    setThreads,
    setRealtimeNotificationNotice,
    setUserPresenceMode,
    token,
    userId,
  ]);

  return {
    realtimeStatus,
    typingSnapshot: chatTypingEnabled ? typingSnapshot : null,
    setTypingThread,
    reportTyping,
  };
}

function parseRealtimePayload(
  data: unknown,
): { type?: unknown; [key: string]: unknown } | null {
  try {
    const payload = JSON.parse(String(data));
    return payload && typeof payload === 'object' && 'type' in payload
      ? payload
      : null;
  } catch {
    return null;
  }
}
