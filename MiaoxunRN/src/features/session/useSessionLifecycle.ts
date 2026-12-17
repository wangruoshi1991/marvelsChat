import { useCallback, useEffect } from 'react';
import { setAuthSessionExpiredHandler } from '../../services/apiClient';
import { avatar3dAttemptStore } from '../../services/avatar3dAttemptStore';
import { tokenStore } from '../../services/tokenStore';
import { clearAIContractSession } from '../../services/aiContract';
import {
  defaultProfileVisibility,
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from './sessionDefaults';
import { defaultUIPreferences } from '../ui';
import type { SessionDomains } from './useSessionDomains';
import type { SessionBootstrap } from './useSessionBootstrap';

export async function clearLocalSession({ requireTokenClear = false } = {}) {
  const [tokenResult, avatarAttemptResult] = await Promise.allSettled([
    tokenStore.clear(),
    avatar3dAttemptStore.clear(),
  ]);

  if (avatarAttemptResult.status === 'rejected') {
    console.warn(
      '[MiaoxunSession] Failed to clear pending 3D submission state.',
    );
  }
  if (tokenResult.status === 'rejected') {
    if (requireTokenClear) {
      throw new Error('无法清除本机登录凭证，请重试退出登录。');
    }
    console.warn('[MiaoxunSession] Failed to clear the local auth credential.');
  }
}

export function useSessionLifecycle(
  domains: SessionDomains,
  bootstrap: SessionBootstrap,
) {
  const { scope, chat, catalog, directory, identity, station, notifications } =
    domains;
  const {
    setToken,
    setUser,
    setCapabilities,
    setNotices,
    setUnreadNoticeCount,
    setRelationships,
    setSearchHistory,
    replaceQueryScope,
    setRestoreStatus,
    setErrorMessage,
    setAccountDeletionStatus,
    tokenRef,
    accountDeletionRef,
    sessionVersionRef,
    sessionExpiryPromiseRef,
    expiredTokenRef,
  } = scope;
  const {
    setDeletedMessageIds,
    setChatSyncFailed,
    activeThreadIdRef,
    deletedMessageIdsRef,
    groupThreadsSyncRevisionRef,
    lastSyncAtRef,
    chatSyncCursorRef,
    syncPromiseRef,
    clearChatSyncRetry,
    applyGroupMessagePinCapability,
    applyGroupAnnouncementCapability,
    setThreads,
  } = chat;
  const { setProducts, setEntitlements, setCatalogRevision } = catalog;
  const { setModules, setAgents, setAgentReadiness, setOwnedAgents } =
    directory;
  const {
    setProfile,
    setProfileVisibility,
    setUIPreferences,
    uiPreferencesRef,
    profileRevisionRef,
  } = identity;
  const { setStationContent, stationContentMutationRevisionRef } = station;
  const { setRealtimeNotificationNotice } = notifications;
  const { bootstrapPromiseRef } = bootstrap;

  const updateToken = useCallback(
    (nextToken: string) => {
      clearAIContractSession();
      accountDeletionRef.current = null;
      setAccountDeletionStatus('idle');
      sessionVersionRef.current += 1;
      deletedMessageIdsRef.current = new Map();
      setDeletedMessageIds(deletedMessageIdsRef.current);
      lastSyncAtRef.current = null;
      chatSyncCursorRef.current = null;
      clearChatSyncRetry();
      setChatSyncFailed(false);
      groupThreadsSyncRevisionRef.current = 0;
      profileRevisionRef.current = 0;
      uiPreferencesRef.current = defaultUIPreferences();
      bootstrapPromiseRef.current = null;
      syncPromiseRef.current = null;
      if (nextToken) {
        expiredTokenRef.current = '';
      }
      replaceQueryScope();
      tokenRef.current = nextToken;
      setToken(nextToken);
    },
    [
      accountDeletionRef,
      bootstrapPromiseRef,
      chatSyncCursorRef,
      clearChatSyncRetry,
      deletedMessageIdsRef,
      expiredTokenRef,
      groupThreadsSyncRevisionRef,
      lastSyncAtRef,
      profileRevisionRef,
      replaceQueryScope,
      sessionVersionRef,
      setAccountDeletionStatus,
      setChatSyncFailed,
      setDeletedMessageIds,
      setToken,
      syncPromiseRef,
      tokenRef,
      uiPreferencesRef,
    ],
  );

  const resetAuthenticatedState = useCallback(() => {
    setUser(null);
    setProfile(emptyProfile);
    setThreads([]);
    setCapabilities();
    applyGroupMessagePinCapability(false);
    applyGroupAnnouncementCapability(false);
    setModules({});
    setAgents([]);
    setAgentReadiness({});
    setOwnedAgents([]);
    setProducts([]);
    setEntitlements([]);
    setCatalogRevision(null);
    setNotices([]);
    setUnreadNoticeCount(0);
    setProfileVisibility(defaultProfileVisibility);
    setSearchHistory([]);
    setRelationships(emptyRelationships);
    stationContentMutationRevisionRef.current += 1;
    setStationContent(emptyStationContent);
    setUIPreferences(defaultUIPreferences());
    setRealtimeNotificationNotice(null);
    lastSyncAtRef.current = null;
    activeThreadIdRef.current = null;
  }, [
    setUser,
    setProfile,
    setThreads,
    setCapabilities,
    applyGroupMessagePinCapability,
    applyGroupAnnouncementCapability,
    setModules,
    setAgents,
    setAgentReadiness,
    setOwnedAgents,
    setProducts,
    setEntitlements,
    setCatalogRevision,
    setNotices,
    setUnreadNoticeCount,
    setProfileVisibility,
    setSearchHistory,
    setRelationships,
    stationContentMutationRevisionRef,
    setStationContent,
    setUIPreferences,
    setRealtimeNotificationNotice,
    lastSyncAtRef,
    activeThreadIdRef,
  ]);

  const expireSession = useCallback(
    (expiredToken: string, confirmedDeletion = false) => {
      if (
        expiredTokenRef.current === expiredToken &&
        sessionExpiryPromiseRef.current
      ) {
        return sessionExpiryPromiseRef.current;
      }
      if (!expiredToken || tokenRef.current !== expiredToken) {
        return Promise.resolve();
      }

      const deletionPending =
        accountDeletionRef.current?.token === expiredToken;
      expiredTokenRef.current = expiredToken;
      updateToken('');
      resetAuthenticatedState();
      if (deletionPending && !confirmedDeletion) {
        setAccountDeletionStatus('session-expired');
      }
      setErrorMessage(
        deletionPending || confirmedDeletion
          ? null
          : '登录状态已失效，请重新登录。',
      );
      setRestoreStatus('signedOut');
      const expiry = (async () => {
        await clearLocalSession();
      })();
      sessionExpiryPromiseRef.current = expiry;
      expiry.finally(() => {
        if (sessionExpiryPromiseRef.current === expiry) {
          sessionExpiryPromiseRef.current = null;
        }
      });
      return expiry;
    },
    [
      accountDeletionRef,
      expiredTokenRef,
      resetAuthenticatedState,
      sessionExpiryPromiseRef,
      setAccountDeletionStatus,
      setErrorMessage,
      setRestoreStatus,
      tokenRef,
      updateToken,
    ],
  );

  useEffect(
    () =>
      setAuthSessionExpiredHandler(({ token: expiredToken }) =>
        expireSession(expiredToken),
      ),
    [expireSession],
  );

  return { updateToken, resetAuthenticatedState, expireSession };
}

export type SessionLifecycle = ReturnType<typeof useSessionLifecycle>;
