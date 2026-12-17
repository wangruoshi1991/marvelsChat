import { useState } from 'react';
import { useNotificationActions } from './useNotificationActions';
import { RealtimeNotificationNotice } from './useRealtimeChannel';
import { useSessionSetter } from './useSessionSetter';
import type { SessionScope } from './useSessionScope';

export function useSessionNotifications(scope: SessionScope) {
  const { token, setNotices, setUnreadNoticeCount, tokenRef } = scope;

  const [realtimeNotificationNotice, setRealtimeNotificationNotice] =
    useState<RealtimeNotificationNotice | null>(null);

  const setSessionNotices = useSessionSetter(token, tokenRef, setNotices);
  const setSessionUnreadNoticeCount = useSessionSetter(
    token,
    tokenRef,
    setUnreadNoticeCount,
  );

  const setSessionNotificationNotice = useSessionSetter(
    token,
    tokenRef,
    setRealtimeNotificationNotice,
  );

  const { refreshNotifications, markNotificationsRead, markNotificationRead } =
    useNotificationActions({
      token,
      setNotices: setSessionNotices,
      setUnreadNoticeCount: setSessionUnreadNoticeCount,
    });

  return {
    realtimeNotificationNotice,
    setRealtimeNotificationNotice,
    setSessionNotificationNotice,
    refreshNotifications,
    markNotificationsRead,
    markNotificationRead,
  };
}

export type SessionNotifications = ReturnType<typeof useSessionNotifications>;
