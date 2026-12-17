import { useCallback, useRef, useState } from 'react';
import { PresenceMode } from '../../models/api';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { RestoreStatus } from './sessionTypes';
import { useSessionSetter } from './useSessionSetter';
import { useSessionStore } from './sessionStore';
import { useSessionQueries } from './useSessionQueries';

export type AccountDeletionStatus =
  | 'idle'
  | 'submitting'
  | 'pending'
  | 'checking'
  | 'session-active'
  | 'session-expired';

export type AccountDeletionAttempt = {
  token: string;
  userId: string;
  phase: 'submitting' | 'pending' | 'checking';
};

export function useSessionScope() {
  const [
    { token, user, language, appearance, capabilities },
    { setToken, setUser, setLanguage, setAppearance, setCapabilities },
  ] = useSessionStore();
  const {
    chatBatchDeleteEnabled,
    chatConversationManagementEnabled,
    chatGroupJoinApprovalEnabled,
    chatGroupMentionsEnabled,
    chatTypingEnabled,
    chatHistoryPaginationEnabled,
  } = capabilities;
  const {
    threads,
    threadList,
    setThreadsState,
    notices,
    setNotices,
    unreadNoticeCount,
    setUnreadNoticeCount,
    relationships,
    setRelationships,
    searchHistory,
    setSearchHistory,
    replaceQueryScope,
    fetchBootstrap,
    cacheBootstrap,
  } = useSessionQueries();

  const [isBusy, setIsBusy] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);
  const [restoreStatus, setRestoreStatus] = useState<RestoreStatus>('checking');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accountDeletionStatus, setAccountDeletionStatus] =
    useState<AccountDeletionStatus>('idle');

  const tokenRef = useRef('');
  const isCurrentSession = useCurrentScope(token);
  const accountDeletionRef = useRef<AccountDeletionAttempt | null>(null);
  const sessionVersionRef = useRef(0);

  const sessionExpiryPromiseRef = useRef<Promise<void> | null>(null);
  const expiredTokenRef = useRef('');

  const setSessionUser = useSessionSetter(token, tokenRef, setUser);

  const setSessionSearchHistory = useSessionSetter(
    token,
    tokenRef,
    setSearchHistory,
  );
  const setSessionRelationships = useSessionSetter(
    token,
    tokenRef,
    setRelationships,
  );

  const setSessionError = useSessionSetter(token, tokenRef, setErrorMessage);

  const setUserPresenceMode = useCallback(
    (presenceMode: PresenceMode) => {
      setSessionUser(current =>
        current ? { ...current, presenceMode } : current,
      );
    },
    [setSessionUser],
  );

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    token,
    user,
    language,
    appearance,
    capabilities,
    setToken,
    setUser,
    setLanguage,
    setAppearance,
    setCapabilities,
    chatBatchDeleteEnabled,
    chatConversationManagementEnabled,
    chatGroupJoinApprovalEnabled,
    chatGroupMentionsEnabled,
    chatTypingEnabled,
    chatHistoryPaginationEnabled,
    threads,
    threadList,
    setThreadsState,
    notices,
    setNotices,
    unreadNoticeCount,
    setUnreadNoticeCount,
    relationships,
    setRelationships,
    searchHistory,
    setSearchHistory,
    replaceQueryScope,
    fetchBootstrap,
    cacheBootstrap,
    isBusy,
    setIsBusy,
    isRestoring,
    setIsRestoring,
    restoreStatus,
    setRestoreStatus,
    errorMessage,
    setErrorMessage,
    accountDeletionStatus,
    setAccountDeletionStatus,
    tokenRef,
    isCurrentSession,
    accountDeletionRef,
    sessionVersionRef,
    sessionExpiryPromiseRef,
    expiredTokenRef,
    setSessionUser,
    setSessionSearchHistory,
    setSessionRelationships,
    setSessionError,
    setUserPresenceMode,
    clearError,
  };
}

export type SessionScope = ReturnType<typeof useSessionScope>;
