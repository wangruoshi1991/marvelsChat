import { useCallback, useRef } from 'react';
import { BootstrapDTO } from '../../models/api';
import { setAIContractSession } from '../../services/aiContract';
import {
  buildThreads,
  isOrdinaryConversation,
  mergeThreads,
  restoreOrdinaryHistory,
} from './sessionMappers';
import { ChatThread } from './sessionTypes';
import { assertAgentDirectoryIdentity } from '../messages/public';
import type { SessionDomains } from './useSessionDomains';

export function useSessionBootstrap(domains: SessionDomains) {
  const { scope, chat, catalog, directory, identity, station } = domains;
  const {
    setUser,
    setLanguage,
    setAppearance,
    setCapabilities,
    setNotices,
    setUnreadNoticeCount,
    setRelationships,
    setSearchHistory,
    fetchBootstrap,
    cacheBootstrap,
    setErrorMessage,
    tokenRef,
    sessionVersionRef,
  } = scope;
  const {
    setDeletedMessageIds,
    deletedMessageIdsRef,
    groupThreadsSyncRevisionRef,
    lastSyncAtRef,
    chatSyncCursorRef,
    historyRecoveryGenerationRef,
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
    uiPreferencesRef,
    profileRevisionRef,
    profileVisibilityRevisionRef,
    applyProfileUIPreferences,
  } = identity;
  const { setStationContent, stationContentMutationRevisionRef } = station;

  const bootstrapPromiseRef = useRef<{
    token: string;
    promise: Promise<ChatThread[] | undefined>;
  } | null>(null);

  const applyBootstrap = useCallback(
    (
      bootstrap: BootstrapDTO,
      requestedProfileRevision = profileRevisionRef.current,
      requestedStationContentRevision = stationContentMutationRevisionRef.current,
      requestedProfileVisibilityRevision = profileVisibilityRevisionRef.current,
      requestedGroupThreadsSyncRevision = groupThreadsSyncRevisionRef.current,
      resetOrdinaryHistory = false,
    ) => {
      setAIContractSession(
        tokenRef.current,
        bootstrap.contracts,
        bootstrap.albumChangesEnabled,
      );
      assertAgentDirectoryIdentity(
        bootstrap.agents.registered,
        bootstrap.agents.owned,
      );
      cacheBootstrap(bootstrap);
      setCapabilities(bootstrap);
      // A bootstrap started before a confirmed save must not restore its older profile snapshot.
      const profileChanged =
        requestedProfileRevision !== profileRevisionRef.current;
      setUser(current =>
        profileChanged && current
          ? { ...bootstrap.user, displayName: current.displayName }
          : bootstrap.user,
      );
      // UI preferences have their own server CAS revision. A newer UI
      // revision remains valid even if a local identity save superseded
      // the rest of this bootstrap's profile snapshot.
      const previousUIRevision = uiPreferencesRef.current.revision;
      const preferenceProfile = applyProfileUIPreferences(bootstrap.profile);
      if (!profileChanged) {
        setProfile(preferenceProfile);
        setLanguage(bootstrap.profile.stationConfig.language || 'zh');
        setAppearance(bootstrap.profile.stationConfig.appearance || 'light');
      } else if (uiPreferencesRef.current.revision > previousUIRevision) {
        const preferences = uiPreferencesRef.current;
        setProfile(current => ({
          ...current,
          stationConfig: {
            ...current.stationConfig,
            uiPreferences: preferences,
          },
        }));
      }
      const incomingThreads = buildThreads(bootstrap);
      const incomingThreadIds = new Set(
        incomingThreads.map(thread => thread.id),
      );
      const recoveryGeneration = resetOrdinaryHistory
        ? ++historyRecoveryGenerationRef.current
        : undefined;
      if (recoveryGeneration !== undefined) {
        const retainedDeletions = new Map<string, ReadonlySet<string>>();
        for (const thread of incomingThreads) {
          const deletedIds = deletedMessageIdsRef.current.get(thread.id);
          if (!deletedIds) continue;
          // Local IDs belong to send attempts, independently of server history.
          const retained = isOrdinaryConversation(thread)
            ? new Set([...deletedIds].filter(id => id.startsWith('local-')))
            : deletedIds;
          if (retained.size) retainedDeletions.set(thread.id, retained);
        }
        deletedMessageIdsRef.current = retainedDeletions;
        setDeletedMessageIds(retainedDeletions);
      }
      const groupSyncCompleted =
        requestedGroupThreadsSyncRevision !==
        groupThreadsSyncRevisionRef.current;
      setThreads(current =>
        mergeThreads(
          recoveryGeneration !== undefined
            ? current.filter(thread => !isOrdinaryConversation(thread))
            : current,
          recoveryGeneration !== undefined
            ? restoreOrdinaryHistory(
                current,
                incomingThreads,
                recoveryGeneration,
              )
            : incomingThreads,
          bootstrap.chatHistoryPaginationEnabled === true,
        ).filter(
          thread =>
            incomingThreadIds.has(thread.id) ||
            (groupSyncCompleted &&
              thread.groupManagementRevision !== undefined),
        ),
      );
      setModules(bootstrap.modules);
      setAgents(bootstrap.agents.registered);
      setAgentReadiness(bootstrap.agentReadiness);
      setOwnedAgents(bootstrap.agents.owned);
      setProducts(bootstrap.products);
      setEntitlements(bootstrap.entitlements);
      setCatalogRevision(bootstrap.catalogRevision);
      setNotices(bootstrap.notices);
      setUnreadNoticeCount(bootstrap.unreadNoticeCount);
      if (
        requestedProfileVisibilityRevision ===
        profileVisibilityRevisionRef.current
      )
        setProfileVisibility(bootstrap.profileVisibility);
      setSearchHistory(bootstrap.searchHistory);
      setRelationships(bootstrap.relationships);
      if (
        requestedStationContentRevision ===
        stationContentMutationRevisionRef.current
      ) {
        setStationContent(bootstrap.stationContent);
      }
      // Only incremental sync includes tombstones. Keep the last sync cursor
      // during authenticated bootstrap refreshes so an offline deletion can catch up.
      if (resetOrdinaryHistory || lastSyncAtRef.current === null) {
        lastSyncAtRef.current = bootstrap.serverTime;
        // Cold restore has an authoritative window, replacing the volatile
        // timeline that may have contained an in-progress catch-up.
        chatSyncCursorRef.current = bootstrap.chatSyncCursor ?? null;
      }
      applyGroupMessagePinCapability(
        bootstrap.chatGroupMessagePinEnabled === true,
      );
      applyGroupAnnouncementCapability(
        bootstrap.chatGroupAnnouncementReadEnabled === true,
      );
      return incomingThreads;
    },
    [
      profileRevisionRef,
      stationContentMutationRevisionRef,
      profileVisibilityRevisionRef,
      groupThreadsSyncRevisionRef,
      tokenRef,
      cacheBootstrap,
      setCapabilities,
      setUser,
      uiPreferencesRef,
      applyProfileUIPreferences,
      historyRecoveryGenerationRef,
      setThreads,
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
      lastSyncAtRef,
      applyGroupMessagePinCapability,
      applyGroupAnnouncementCapability,
      setProfile,
      setLanguage,
      setAppearance,
      deletedMessageIdsRef,
      setDeletedMessageIds,
      setStationContent,
      chatSyncCursorRef,
    ],
  );

  const refreshBootstrapSnapshot = useCallback(
    function refreshSnapshot(
      nextToken = tokenRef.current,
      showError = true,
      resetOrdinaryHistory = false,
    ): Promise<ChatThread[] | undefined> {
      if (!nextToken || nextToken !== tokenRef.current) {
        return Promise.resolve(undefined);
      }

      const sessionVersion = sessionVersionRef.current;
      if (bootstrapPromiseRef.current?.token === nextToken) {
        const pending = bootstrapPromiseRef.current.promise;
        if (!resetOrdinaryHistory) return pending;
        return pending
          .catch(() => undefined)
          .then(() => {
            if (sessionVersionRef.current === sessionVersion)
              return refreshSnapshot(nextToken, showError, true);
          });
      }
      const requestedProfileRevision = profileRevisionRef.current;
      const requestedStationContentRevision =
        stationContentMutationRevisionRef.current;
      const requestedProfileVisibilityRevision =
        profileVisibilityRevisionRef.current;
      const requestedGroupThreadsSyncRevision =
        groupThreadsSyncRevisionRef.current;
      const request = (async () => {
        try {
          const bootstrap = await fetchBootstrap(nextToken);
          if (sessionVersionRef.current === sessionVersion) {
            if (resetOrdinaryHistory && !bootstrap.chatSyncCursor)
              throw new Error('服务未返回新的聊天同步游标，请重试。');
            return applyBootstrap(
              bootstrap,
              requestedProfileRevision,
              requestedStationContentRevision,
              requestedProfileVisibilityRevision,
              requestedGroupThreadsSyncRevision,
              resetOrdinaryHistory,
            );
          }
        } catch (error) {
          if (showError && sessionVersionRef.current === sessionVersion) {
            setErrorMessage(
              error instanceof Error ? error.message : '同步失败。',
            );
          }
          throw error;
        }
      })();

      bootstrapPromiseRef.current = { token: nextToken, promise: request };
      request.then(
        () => {
          if (bootstrapPromiseRef.current?.promise === request) {
            bootstrapPromiseRef.current = null;
          }
        },
        () => {
          if (bootstrapPromiseRef.current?.promise === request) {
            bootstrapPromiseRef.current = null;
          }
        },
      );
      return request;
    },
    [
      applyBootstrap,
      fetchBootstrap,
      groupThreadsSyncRevisionRef,
      profileRevisionRef,
      profileVisibilityRevisionRef,
      sessionVersionRef,
      setErrorMessage,
      stationContentMutationRevisionRef,
      tokenRef,
    ],
  );

  const refreshBootstrap = useCallback(
    async (nextToken?: string, showError?: boolean) => {
      await refreshBootstrapSnapshot(nextToken, showError);
    },
    [refreshBootstrapSnapshot],
  );

  return {
    bootstrapPromiseRef,
    applyBootstrap,
    refreshBootstrapSnapshot,
    refreshBootstrap,
  };
}

export type SessionBootstrap = ReturnType<typeof useSessionBootstrap>;
