import { useCallback } from 'react';
import { useRealtimeChannel } from './useRealtimeChannel';
import { useSocialActions } from './useSocialActions';
import type { SessionScope } from './useSessionScope';
import type { SessionThreads } from './useSessionThreads';
import type { SessionNotifications } from './useSessionNotifications';
import type { SessionChatSync } from './useSessionChatSync';

export function useSessionRealtime(
  scope: SessionScope,
  chat: SessionThreads,
  notifications: SessionNotifications,
  sync: SessionChatSync,
) {
  const {
    token,
    user,
    chatTypingEnabled,
    chatHistoryPaginationEnabled,
    tokenRef,
    isCurrentSession,
    setSessionSearchHistory,
    setSessionRelationships,
    setUserPresenceMode,
  } = scope;
  const {
    invalidateGroupChatDetails,
    applyDeletedMessages,
    setSessionThreads,
  } = chat;
  const { setSessionNotificationNotice, refreshNotifications } = notifications;
  const { incrementalSync } = sync;

  const social = useSocialActions({
    token,
    setRelationships: setSessionRelationships,
    setSearchHistory: setSessionSearchHistory,
  });

  const canPublishTyping =
    user?.presenceMode !== 'offline' && user?.presenceMode !== 'hidden';
  const isCurrentRealtimeSession = useCallback(
    () => tokenRef.current === token && isCurrentSession(),
    [isCurrentSession, token, tokenRef],
  );
  const { realtimeStatus, typingSnapshot, setTypingThread, reportTyping } =
    useRealtimeChannel({
      token,
      userId: user?.id,
      chatTypingEnabled,
      chatHistoryPaginationEnabled,
      canPublishTyping,
      isCurrentSession: isCurrentRealtimeSession,
      refreshNotifications,
      refreshRelationships: social.refreshRelationships,
      incrementalSync,
      invalidateGroupChatDetails,
      applyDeletedMessages,
      setThreads: setSessionThreads,
      setRelationships: setSessionRelationships,
      setUserPresenceMode,
      setRealtimeNotificationNotice: setSessionNotificationNotice,
    });

  return {
    ...social,
    canPublishTyping,
    isCurrentRealtimeSession,
    realtimeStatus,
    typingSnapshot,
    setTypingThread,
    reportTyping,
  };
}

export type SessionRealtime = ReturnType<typeof useSessionRealtime>;
