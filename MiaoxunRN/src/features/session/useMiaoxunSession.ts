import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { AppState } from 'react-native';
import {
  AgentReadinessDTO,
  AgentDTO,
  AppSyncDTO,
  BootstrapDTO,
  ButlerClientContextPayload,
  ChatMessageTextAvailabilityDTO,
  ModuleDTO,
  NoticeDTO,
  OwnedAgentDTO,
  ProductCatalogProductDTO,
  ProductEntitlementDTO,
  PresenceMode,
  ProfileDTO,
  ProfileVisibilityDTO,
  SearchHistoryDTO,
  StationContentDTO,
  UserDTO,
} from '../../models/api';
import {
  apiClient,
  isAuthSessionError,
  setAuthSessionExpiredHandler,
} from '../../services/apiClient';
import { MiaoxunApiError } from '../../services/api/http';
import type {
  GroupChatDetailsDTO,
  GroupChatLeaveResult,
} from '../../services/api/groupChatApi';
import { avatar3dAttemptStore } from '../../services/avatar3dAttemptStore';
import { tokenStore } from '../../services/tokenStore';
import {
  clearAIContractSession,
  setAIContractSession,
} from '../../services/aiContract';
import { Appearance } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  defaultProfileVisibility,
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from './sessionDefaults';
import {
  applyThreadState,
  buildThreads,
  buildThreadsFromSync,
  isOrdinaryConversation,
  mapMessage,
  mergeThreads,
  removeThreadMessages,
  rememberHistoryCorrections,
  restoreOrdinaryHistory,
  sortThreadsByActivity,
} from './sessionMappers';
import { ChatThread, Language, RestoreStatus } from './sessionTypes';
import { useConversationHistory } from './useConversationHistory';
import { useMessageActions } from './useMessageActions';
import { useNotificationActions } from './useNotificationActions';
import { useProfileActions } from './useProfileActions';
import {
  RealtimeNotificationNotice,
  useRealtimeChannel,
} from './useRealtimeChannel';
import { useSocialActions } from './useSocialActions';
import { useSessionSetter } from './useSessionSetter';
import { useStationActions } from './useStationActions';
import {
  AlbumAIConsentVersion,
  albumAssistantConsent,
} from '../station/albumAssistantAuthorization';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import {
  agentAccessSnapshot,
  resolveAgentRemovalProduct,
  selectAgentProduct,
} from '../agents/agentAccess';
import { assertAgentDirectoryIdentity } from '../messages/agentIdentity';
import { defaultUIPreferences } from '../ui/uiPreferences';
import type { UIPreferences } from '../ui/uiPreferenceTypes';

export type { ChatMessage, ChatThread, Language } from './sessionTypes';

export type AccountDeletionStatus =
  | 'idle'
  | 'submitting'
  | 'pending'
  | 'checking'
  | 'session-active'
  | 'session-expired';

type AccountDeletionAttempt = {
  token: string;
  userId: string;
  phase: 'submitting' | 'pending' | 'checking';
};

async function clearLocalSession({ requireTokenClear = false } = {}) {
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

export function useMiaoxunSession() {
  const [token, setToken] = useState('');
  const [user, setUser] = useState<UserDTO | null>(null);
  const [profile, setProfile] = useState<ProfileDTO>(emptyProfile);
  const [threads, setThreadsState] = useState<ChatThread[]>([]);
  const [deletedMessageIds, setDeletedMessageIds] = useState<
    ReadonlyMap<string, ReadonlySet<string>>
  >(() => new Map());
  const [chatMessageText, setChatMessageText] =
    useState<ChatMessageTextAvailabilityDTO>();
  const [chatVideoEnabled, setChatVideoEnabled] = useState(false);
  const [chatLocationEnabled, setChatLocationEnabled] = useState(false);
  const [chatOriginalImageEnabled, setChatOriginalImageEnabled] =
    useState(false);
  const [chatImageAIEnabled, setChatImageAIEnabled] = useState(false);
  const [chatBatchDeleteEnabled, setChatBatchDeleteEnabled] = useState(false);
  const [chatMergedForwardEnabled, setChatMergedForwardEnabled] =
    useState(false);
  const [
    chatConversationManagementEnabled,
    setChatConversationManagementEnabled,
  ] = useState(false);
  const [chatGroupManagementEnabled, setChatGroupManagementEnabled] =
    useState(false);
  const [chatGroupJoinApprovalEnabled, setChatGroupJoinApprovalEnabled] =
    useState(false);
  const [chatGroupMentionsEnabled, setChatGroupMentionsEnabled] =
    useState(false);
  const [
    chatGroupUnreadMentionNavigationEnabled,
    setChatGroupUnreadMentionNavigationEnabled,
  ] = useState(false);
  const [chatGroupMentionAllEnabled, setChatGroupMentionAllEnabled] =
    useState(false);
  const [chatGroupMemberMuteEnabled, setChatGroupMemberMuteEnabled] =
    useState(false);
  const [chatGroupModeratedRecallEnabled, setChatGroupModeratedRecallEnabled] =
    useState(false);
  const [groupMessagePinSync, setGroupMessagePinSync] = useState({
    enabled: false,
    version: 0,
  });
  const [groupAnnouncementSync, setGroupAnnouncementSync] = useState({
    enabled: false,
    version: 0,
  });
  const [chatTypingEnabled, setChatTypingEnabled] = useState(false);
  const [chatHistoryPaginationEnabled, setChatHistoryPaginationEnabled] =
    useState(false);
  const [chatHistoryFiltersEnabled, setChatHistoryFiltersEnabled] =
    useState(false);
  const [chatImageHistoryEnabled, setChatImageHistoryEnabled] = useState(false);
  const [chatSyncFailed, setChatSyncFailed] = useState(false);
  const [chatVoiceCalls, setChatVoiceCalls] =
    useState<BootstrapDTO['chatVoiceCalls']>();
  const [chatMessageReceipts, setChatMessageReceipts] =
    useState<BootstrapDTO['chatMessageReceipts']>();
  const [chatGroupMessageReceipts, setChatGroupMessageReceipts] =
    useState<BootstrapDTO['chatGroupMessageReceipts']>();
  const [modules, setModules] = useState<Record<string, ModuleDTO>>({});
  const [agents, setAgents] = useState<AgentDTO[]>([]);
  const [agentReadiness, setAgentReadiness] = useState<
    Record<string, AgentReadinessDTO>
  >({});
  const [ownedAgents, setOwnedAgents] = useState<OwnedAgentDTO[]>([]);
  // Keep the published product snapshot alongside Agent access. Product
  // entry points and consent screens must consume the server release result
  // instead of reconstructing it from the user_agents projection.
  const [products, setProducts] = useState<ProductCatalogProductDTO[]>([]);
  const [entitlements, setEntitlements] = useState<ProductEntitlementDTO[]>([]);
  const [catalogRevision, setCatalogRevision] = useState<string | null>(null);
  const [notices, setNotices] = useState<NoticeDTO[]>([]);
  const [unreadNoticeCount, setUnreadNoticeCount] = useState(0);
  const [profileVisibility, setProfileVisibility] =
    useState<ProfileVisibilityDTO>(defaultProfileVisibility);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryDTO[]>([]);
  const [relationships, setRelationships] = useState(emptyRelationships);
  const [stationContent, setStationContent] =
    useState<StationContentDTO>(emptyStationContent);
  const [language, setLanguage] = useState<Language>('zh');
  const [appearance, setAppearance] = useState<Appearance>('light');
  const [uiPreferences, setUIPreferences] =
    useState<UIPreferences>(defaultUIPreferences);
  const uiPreferencesRef = useRef<UIPreferences>(uiPreferences);
  const [isBusy, setIsBusy] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);
  const [restoreStatus, setRestoreStatus] = useState<RestoreStatus>('checking');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accountDeletionStatus, setAccountDeletionStatus] =
    useState<AccountDeletionStatus>('idle');
  const [realtimeNotificationNotice, setRealtimeNotificationNotice] =
    useState<RealtimeNotificationNotice | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);
  const tokenRef = useRef('');
  const isCurrentSession = useCurrentScope(token);
  const accountDeletionRef = useRef<AccountDeletionAttempt | null>(null);
  const sessionVersionRef = useRef(0);
  const deletedMessageIdsRef = useRef(deletedMessageIds);
  const agentAccessGenerationRef = useRef(0);
  const agentAccessBlockedRef = useRef(false);
  const agentAccessPendingRef = useRef(new Set<string>());
  const agentAccessAliveRef = useRef(true);
  const agentAccessStateRef = useRef({
    agents,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
  });
  agentAccessStateRef.current = {
    agents,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
  };
  const accessStateSnapshot = agentAccessSnapshot(agents, ownedAgents, {
    products,
    entitlements,
    catalogRevision,
  });
  const accessStateRevisionRef = useRef({
    snapshot: accessStateSnapshot,
    value: 0,
  });
  if (accessStateRevisionRef.current.snapshot !== accessStateSnapshot) {
    accessStateRevisionRef.current = {
      snapshot: accessStateSnapshot,
      value: accessStateRevisionRef.current.value + 1,
    };
  }
  const profileRevisionRef = useRef(0);
  const profileVisibilityRevisionRef = useRef(0);
  // Local station mutations (for example a just-saved post) must win over a
  // bootstrap request that started before the mutation completed. The
  // revision is captured when a bootstrap starts and checked before its
  // station content snapshot is applied.
  const stationContentMutationRevisionRef = useRef(0);
  const groupThreadsSyncRevisionRef = useRef(0);
  const lastSyncAtRef = useRef<string | null>(null);
  const chatSyncCursorRef = useRef<string | null>(null);
  const historyRecoveryGenerationRef = useRef(0);
  const chatSyncRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bootstrapPromiseRef = useRef<{
    token: string;
    promise: Promise<ChatThread[] | undefined>;
  } | null>(null);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const sessionExpiryPromiseRef = useRef<Promise<void> | null>(null);
  const expiredTokenRef = useRef('');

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

  useEffect(() => {
    agentAccessAliveRef.current = true;
    return () => {
      agentAccessAliveRef.current = false;
      accountDeletionRef.current = null;
    };
  }, []);

  const setThreads = useCallback((value: SetStateAction<ChatThread[]>) => {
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
  }, []);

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
    [token],
  );

  const applyDeletedMessages = useCallback(
    (threadId: string, messageIds: string[]) => {
      if (tokenRef.current !== token || !isCurrentSession()) return;
      rememberDeletedMessages({ [threadId]: messageIds });
      setThreads(current => current);
    },
    [isCurrentSession, rememberDeletedMessages, setThreads, token],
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
    [applyDeletedMessages, isCurrentSession, token],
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
    [applyDeletedMessages, chatBatchDeleteEnabled, isCurrentSession, token],
  );

  const setSessionUser = useSessionSetter(token, tokenRef, setUser);
  const setSessionProfile = useSessionSetter(token, tokenRef, setProfile);
  const setSessionThreads = useSessionSetter(token, tokenRef, setThreads);
  const setSessionNotices = useSessionSetter(token, tokenRef, setNotices);
  const setSessionUnreadNoticeCount = useSessionSetter(
    token,
    tokenRef,
    setUnreadNoticeCount,
  );
  const setSessionProfileVisibility = useSessionSetter(
    token,
    tokenRef,
    setProfileVisibility,
  );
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
  const setSessionStationContent = useSessionSetter(
    token,
    tokenRef,
    setStationContent,
  );
  const setSessionOwnedAgents = useSessionSetter(
    token,
    tokenRef,
    setOwnedAgents,
  );
  const setSessionError = useSessionSetter(token, tokenRef, setErrorMessage);
  const setSessionNotificationNotice = useSessionSetter(
    token,
    tokenRef,
    setRealtimeNotificationNotice,
  );

  const applyProfileUIPreferences = useCallback((savedProfile: ProfileDTO) => {
    const incoming =
      savedProfile.stationConfig.uiPreferences || defaultUIPreferences();
    // Profile and appearance responses contain snapshots too. A delayed one
    // must not replace a newer server-confirmed UI preference revision.
    if (incoming.revision < uiPreferencesRef.current.revision) {
      return {
        ...savedProfile,
        stationConfig: {
          ...savedProfile.stationConfig,
          uiPreferences: uiPreferencesRef.current,
        },
      };
    }
    uiPreferencesRef.current = incoming;
    setUIPreferences(incoming);
    return savedProfile;
  }, []);

  const applySavedProfile = useCallback(
    (savedProfile: ProfileDTO) => {
      if (!token || tokenRef.current !== token) return;
      profileRevisionRef.current += 1;
      setSessionProfile(applyProfileUIPreferences(savedProfile));
      setSessionUser(current =>
        current ? { ...current, displayName: savedProfile.nickname } : current,
      );
    },
    [applyProfileUIPreferences, setSessionProfile, setSessionUser, token],
  );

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
      tokenRef.current = nextToken;
      setToken(nextToken);
    },
    [clearChatSyncRetry],
  );

  const resetAuthenticatedState = useCallback(() => {
    setUser(null);
    setProfile(emptyProfile);
    setThreads([]);
    setChatMessageText(undefined);
    setChatVideoEnabled(false);
    setChatLocationEnabled(false);
    setChatOriginalImageEnabled(false);
    setChatImageAIEnabled(false);
    setChatBatchDeleteEnabled(false);
    setChatMergedForwardEnabled(false);
    setChatConversationManagementEnabled(false);
    setChatGroupManagementEnabled(false);
    setChatGroupJoinApprovalEnabled(false);
    setChatGroupMentionsEnabled(false);
    setChatGroupUnreadMentionNavigationEnabled(false);
    setChatGroupMentionAllEnabled(false);
    setChatGroupModeratedRecallEnabled(false);
    setChatGroupMemberMuteEnabled(false);
    applyGroupMessagePinCapability(false);
    applyGroupAnnouncementCapability(false);
    setChatTypingEnabled(false);
    setChatHistoryPaginationEnabled(false);
    setChatHistoryFiltersEnabled(false);
    setChatImageHistoryEnabled(false);
    setChatVoiceCalls(undefined);
    setChatMessageReceipts(undefined);
    setChatGroupMessageReceipts(undefined);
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
    applyGroupAnnouncementCapability,
    applyGroupMessagePinCapability,
    setThreads,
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
    [resetAuthenticatedState, updateToken],
  );

  useEffect(
    () =>
      setAuthSessionExpiredHandler(({ token: expiredToken }) =>
        expireSession(expiredToken),
      ),
    [expireSession],
  );

  const butlerThread = useMemo(
    () => threads.find(thread => thread.agentId === 'miaoxun-butler') || null,
    [threads],
  );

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
      setChatMessageText(bootstrap.chatMessageText);
      setChatVideoEnabled(bootstrap.chatVideoEnabled === true);
      setChatLocationEnabled(bootstrap.chatLocationEnabled === true);
      setChatOriginalImageEnabled(bootstrap.chatOriginalImageEnabled === true);
      setChatImageAIEnabled(bootstrap.chatImageAIEnabled === true);
      setChatBatchDeleteEnabled(bootstrap.chatBatchDeleteEnabled === true);
      setChatMergedForwardEnabled(bootstrap.chatMergedForwardEnabled === true);
      setChatConversationManagementEnabled(
        bootstrap.chatThreadManagementEnabled === true,
      );
      setChatGroupManagementEnabled(
        bootstrap.chatGroupManagementEnabled === true,
      );
      setChatGroupJoinApprovalEnabled(
        bootstrap.chatGroupJoinApprovalEnabled === true,
      );
      setChatGroupMentionsEnabled(bootstrap.chatGroupMentionsEnabled === true);
      setChatGroupUnreadMentionNavigationEnabled(
        bootstrap.chatGroupUnreadMentionNavigationEnabled === true,
      );
      setChatGroupMentionAllEnabled(
        bootstrap.chatGroupMentionAllEnabled === true,
      );
      setChatGroupModeratedRecallEnabled(
        bootstrap.chatGroupModeratedRecallEnabled === true,
      );
      setChatGroupMemberMuteEnabled(
        bootstrap.chatGroupMemberMuteEnabled === true,
      );
      setChatTypingEnabled(bootstrap.chatTypingEnabled === true);
      setChatHistoryPaginationEnabled(
        bootstrap.chatHistoryPaginationEnabled === true,
      );
      setChatHistoryFiltersEnabled(
        bootstrap.chatHistoryFiltersEnabled === true,
      );
      setChatImageHistoryEnabled(bootstrap.chatImageHistoryEnabled === true);
      setChatVoiceCalls(bootstrap.chatVoiceCalls);
      setChatMessageReceipts(bootstrap.chatMessageReceipts);
      setChatGroupMessageReceipts(bootstrap.chatGroupMessageReceipts);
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
      applyGroupAnnouncementCapability,
      applyGroupMessagePinCapability,
      applyProfileUIPreferences,
      setThreads,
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
          const bootstrap = await apiClient.bootstrap(nextToken);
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
    [applyBootstrap],
  );

  const refreshBootstrap = useCallback(
    async (nextToken?: string, showError?: boolean) => {
      await refreshBootstrapSnapshot(nextToken, showError);
    },
    [refreshBootstrapSnapshot],
  );

  const refreshGroupChat = useCallback(
    async (
      groupId: string,
      receipt?: GroupChatDetailsDTO | GroupChatLeaveResult,
    ) => {
      if (!token || tokenRef.current !== token || !isCurrentSession()) return;

      const details = receipt && 'id' in receipt ? receipt : undefined;
      if (details && details.id !== groupId) return;
      const revision =
        details?.revision ??
        (receipt && 'ok' in receipt
          ? receipt.groupManagementRevision
          : undefined);
      if (revision !== undefined) {
        setSessionThreads(current =>
          current.map(thread => {
            if (thread.groupId !== groupId) return thread;
            return applyThreadState(thread, {
              groupManagementRevision: revision,
              groupMembershipStatus: details ? 'active' : 'left',
              groupMutedUntil: details
                ? details.members.find(member => member.id === user?.id)
                    ?.mutedUntil
                : null,
              groupRole: details?.role ?? null,
              ...(details && { title: details.title }),
              ...(details?.announcementVersion !== undefined &&
                typeof details.announcementUnread === 'boolean' && {
                  groupAnnouncementVersion: details.announcementVersion,
                  groupAnnouncementUnread: details.announcementUnread,
                }),
              status: details
                ? `${details.members.length} 人群聊`
                : '已退出群聊',
            });
          }),
        );
      }

      // An earlier refresh can finish after the receipt. Fetch from a new
      // snapshot to confirm membership after an access error or legacy leave.
      const pending = bootstrapPromiseRef.current;
      if (pending?.token === token)
        await pending.promise.catch(() => undefined);
      if (tokenRef.current === token && isCurrentSession())
        await refreshBootstrap(token, false);
    },
    [isCurrentSession, refreshBootstrap, setSessionThreads, token, user?.id],
  );

  const applyGroupAnnouncementState = useCallback(
    (groupId: string, version: number, unread: boolean) => {
      if (tokenRef.current !== token || !isCurrentSession()) return;
      setSessionThreads(current =>
        current.map(thread =>
          thread.groupId === groupId &&
          thread.groupMembershipStatus === 'active' &&
          (thread.groupAnnouncementVersion !== version ||
            thread.groupAnnouncementUnread !== unread)
            ? applyThreadState(thread, {
                groupAnnouncementVersion: version,
                groupAnnouncementUnread: unread,
              })
            : thread,
        ),
      );
    },
    [isCurrentSession, setSessionThreads, token],
  );

  const loadApprovedGroupThread = useCallback(
    async (threadId: string) => {
      const version = sessionVersionRef.current;
      const isCurrent = () =>
        Boolean(token) &&
        tokenRef.current === token &&
        sessionVersionRef.current === version &&
        isCurrentSession();
      if (!chatGroupJoinApprovalEnabled || !isCurrent()) return null;

      // An in-flight bootstrap may have captured a snapshot before approval.
      const pending = bootstrapPromiseRef.current;
      if (pending?.token === token)
        await pending.promise.catch(() => undefined);
      if (!isCurrent()) return null;
      const currentThreads = await refreshBootstrapSnapshot(token, false);
      if (!isCurrent()) return null;
      return (
        currentThreads?.find(
          thread =>
            thread.id === threadId &&
            thread.kind === 'group' &&
            Boolean(thread.groupId) &&
            !thread.agentId &&
            thread.groupMembershipStatus === 'active',
        ) ?? null
      );
    },
    [
      chatGroupJoinApprovalEnabled,
      isCurrentSession,
      refreshBootstrapSnapshot,
      token,
    ],
  );

  const restoreSession = useCallback(async () => {
    try {
      const savedToken = await tokenStore.read();
      if (!savedToken) {
        setRestoreStatus('signedOut');
        return;
      }
      const bootstrap = await apiClient.bootstrap(savedToken);
      updateToken(savedToken);
      applyBootstrap(bootstrap);
      setRestoreStatus('authenticated');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '登录状态恢复失败。',
      );
      if (isAuthSessionError(error)) {
        await clearLocalSession();
        updateToken('');
        setRestoreStatus('signedOut');
      } else {
        setRestoreStatus('networkError');
      }
    } finally {
      setIsRestoring(false);
    }
  }, [applyBootstrap, updateToken]);

  useEffect(() => {
    restoreSession().catch(() => undefined);
  }, [restoreSession]);

  const signIn = useCallback(
    async (identifier: string, password: string) => {
      setIsBusy(true);
      setErrorMessage(null);
      try {
        await sessionExpiryPromiseRef.current;
        const response = await apiClient.login(identifier, password);
        const bootstrap = await apiClient.bootstrap(response.session.token);
        await tokenStore.save(response.session.token);
        updateToken(response.session.token);
        applyBootstrap(bootstrap);
        setRestoreStatus('authenticated');
      } catch (error) {
        if (isAuthSessionError(error)) {
          await clearLocalSession();
          updateToken('');
          setRestoreStatus('signedOut');
        }
        setErrorMessage(error instanceof Error ? error.message : '登录失败。');
      } finally {
        setIsBusy(false);
      }
    },
    [applyBootstrap, updateToken],
  );

  const signUp = useCallback(
    async (
      contactType: 'email' | 'phone',
      contact: string,
      password: string,
      displayName: string,
    ) => {
      setIsBusy(true);
      setErrorMessage(null);
      let registeredToken = '';
      let tokenSaved = false;
      try {
        await sessionExpiryPromiseRef.current;
        const response = await apiClient.register(
          contactType,
          contact,
          password,
          displayName,
        );
        registeredToken = response.session.token;
        await tokenStore.save(registeredToken);
        tokenSaved = true;
        const bootstrap = await apiClient.bootstrap(response.session.token);
        updateToken(registeredToken);
        applyBootstrap(bootstrap);
        setRestoreStatus('authenticated');
        return response.user;
      } catch (error) {
        if (registeredToken) {
          if (isAuthSessionError(error)) {
            await clearLocalSession();
            setRestoreStatus('signedOut');
            setErrorMessage('账号已创建，但登录状态已失效。请切换到登录。');
          } else if (tokenSaved) {
            setRestoreStatus('networkError');
            setErrorMessage('账号已创建，但资料同步失败。请重试加载。');
          } else {
            setRestoreStatus('signedOut');
            setErrorMessage('账号已创建，但无法保存登录状态。请切换到登录。');
          }
        } else {
          setErrorMessage(
            error instanceof Error ? error.message : '注册失败。',
          );
        }
        throw error;
      } finally {
        setIsBusy(false);
      }
    },
    [applyBootstrap, updateToken],
  );

  const applySyncedThreads = useCallback(
    (
      sync: Pick<
        AppSyncDTO,
        | 'threads'
        | 'messagesByThread'
        | 'updatedMessagesByThread'
        | 'deletedMessageIdsByThread'
      >,
      replaceLatestWindow = false,
    ) => {
      rememberDeletedMessages(sync.deletedMessageIdsByThread ?? {});
      if (
        sync.threads.some(
          thread => thread.groupManagementRevision !== undefined,
        )
      )
        groupThreadsSyncRevisionRef.current += 1;
      setThreads(current => {
        const updatedMessages = sync.updatedMessagesByThread ?? {};
        return mergeThreads(
          current,
          buildThreadsFromSync(sync.threads, sync.messagesByThread),
          replaceLatestWindow,
        ).map(thread => {
          const corrections = updatedMessages[thread.id];
          return corrections?.length
            ? rememberHistoryCorrections(thread, corrections.map(mapMessage))
            : thread;
        });
      });
    },
    [rememberDeletedMessages, setThreads],
  );

  const incrementalSync = useCallback(
    function syncSession(
      showError = false,
      syncAfterPending = false,
    ): Promise<void> {
      const currentToken = tokenRef.current;
      if (!currentToken) {
        return Promise.resolve();
      }

      const version = sessionVersionRef.current;
      const isCurrent = () =>
        sessionVersionRef.current === version && isCurrentSession();
      const pending = syncPromiseRef.current;
      if (pending) {
        if (!syncAfterPending) return pending;
        // A thread-change event may commit after the pending sync selected its
        // rows. Read the new cursor once the pending request finishes.
        return pending.then(() => {
          if (isCurrent()) return syncSession(showError);
        });
      }

      clearChatSyncRetry();
      const useChatSync = chatSyncCursorRef.current !== null;
      const request = (async () => {
        try {
          const updatedAfter = lastSyncAtRef.current;
          const sync = await (useChatSync
            ? apiClient.sync(updatedAfter, currentToken, { chatSync: true })
            : apiClient.sync(updatedAfter, currentToken));
          if (!isCurrent()) return;
          applySyncedThreads(
            sync,
            !updatedAfter && sync.chatHistoryPaginationEnabled === true,
          );
          setNotices(sync.notices);
          setUnreadNoticeCount(sync.unreadNoticeCount);
          if (sync.agents) {
            assertAgentDirectoryIdentity(
              sync.agents.registered,
              sync.agents.owned,
            );
            setAgents(sync.agents.registered);
            setOwnedAgents(sync.agents.owned);
          }
          setProducts(sync.products);
          setEntitlements(sync.entitlements);
          setCatalogRevision(sync.catalogRevision);
          setChatMessageText(sync.chatMessageText);
          setChatVideoEnabled(sync.chatVideoEnabled === true);
          setChatLocationEnabled(sync.chatLocationEnabled === true);
          setChatOriginalImageEnabled(sync.chatOriginalImageEnabled === true);
          setChatImageAIEnabled(sync.chatImageAIEnabled === true);
          setChatBatchDeleteEnabled(sync.chatBatchDeleteEnabled === true);
          setChatMergedForwardEnabled(sync.chatMergedForwardEnabled === true);
          setChatConversationManagementEnabled(
            sync.chatThreadManagementEnabled === true,
          );
          setChatGroupManagementEnabled(
            sync.chatGroupManagementEnabled === true,
          );
          setChatGroupJoinApprovalEnabled(
            sync.chatGroupJoinApprovalEnabled === true,
          );
          setChatGroupMentionsEnabled(sync.chatGroupMentionsEnabled === true);
          setChatGroupUnreadMentionNavigationEnabled(
            sync.chatGroupUnreadMentionNavigationEnabled === true,
          );
          setChatGroupMentionAllEnabled(
            sync.chatGroupMentionAllEnabled === true,
          );
          setChatGroupModeratedRecallEnabled(
            sync.chatGroupModeratedRecallEnabled === true,
          );
          setChatGroupMemberMuteEnabled(
            sync.chatGroupMemberMuteEnabled === true,
          );
          setChatTypingEnabled(sync.chatTypingEnabled === true);
          setChatHistoryPaginationEnabled(
            sync.chatHistoryPaginationEnabled === true,
          );
          setChatHistoryFiltersEnabled(sync.chatHistoryFiltersEnabled === true);
          setChatImageHistoryEnabled(sync.chatImageHistoryEnabled === true);
          setChatVoiceCalls(sync.chatVoiceCalls);
          setChatMessageReceipts(sync.chatMessageReceipts);
          setChatGroupMessageReceipts(sync.chatGroupMessageReceipts);
          lastSyncAtRef.current = sync.serverTime;
          applyGroupMessagePinCapability(
            sync.chatGroupMessagePinEnabled === true,
          );
          applyGroupAnnouncementCapability(
            sync.chatGroupAnnouncementReadEnabled === true,
          );

          // The feed cursor only advances after the page enters the same
          // guarded state queue as realtime mutations and legacy sync.
          let resetAttempted = false;
          for (let cursor = chatSyncCursorRef.current; cursor; ) {
            const page = await apiClient
              .chatSyncPage(cursor, currentToken)
              .catch(async error => {
                if (!isCurrent()) return undefined;
                if (
                  resetAttempted ||
                  !(error instanceof MiaoxunApiError) ||
                  error.code !== 'CHAT_SYNC_CURSOR_RESET'
                )
                  throw error;
                resetAttempted = true;
                await refreshBootstrapSnapshot(currentToken, false, true);
                return undefined;
              });
            if (!isCurrent()) return;
            if (!page) {
              cursor = chatSyncCursorRef.current;
              continue;
            }
            applySyncedThreads(page);
            chatSyncCursorRef.current = page.nextCursor;
            cursor = page.nextCursor;
            if (page.hasMore) continue;
            setChatSyncFailed(false);
            if (page.retryAfterMs !== undefined) {
              chatSyncRetryRef.current = setTimeout(() => {
                chatSyncRetryRef.current = null;
                if (isCurrent() && AppState.currentState === 'active')
                  syncSession();
              }, page.retryAfterMs);
            }
            break;
          }
        } catch (error) {
          if (!isCurrent()) return;
          if (isAuthSessionError(error)) {
            await expireSession(currentToken);
            return;
          }
          if (showError) {
            setErrorMessage(
              error instanceof Error ? error.message : '增量同步失败。',
            );
          }
          if (useChatSync) setChatSyncFailed(true);
        }
      })();

      syncPromiseRef.current = request;
      request.then(
        () => {
          if (syncPromiseRef.current === request) {
            syncPromiseRef.current = null;
          }
        },
        () => {
          if (syncPromiseRef.current === request) {
            syncPromiseRef.current = null;
          }
        },
      );
      return request;
    },
    [
      applyGroupAnnouncementCapability,
      applyGroupMessagePinCapability,
      applySyncedThreads,
      clearChatSyncRetry,
      expireSession,
      isCurrentSession,
      refreshBootstrapSnapshot,
    ],
  );

  useEffect(() => {
    if (!chatSyncCursorRef.current) return undefined;
    const subscription = AppState.addEventListener('change', state => {
      if (!chatSyncCursorRef.current) return;
      if (state === 'active') incrementalSync(false, true);
      else clearChatSyncRetry();
    });
    return () => subscription.remove();
  }, [clearChatSyncRetry, incrementalSync]);

  const { refreshNotifications, markNotificationsRead, markNotificationRead } =
    useNotificationActions({
      token,
      setNotices: setSessionNotices,
      setUnreadNoticeCount: setSessionUnreadNoticeCount,
    });

  const setActiveThreadId = useCallback((threadId: string | null) => {
    activeThreadIdRef.current = threadId;
  }, []);

  const setUserPresenceMode = useCallback(
    (presenceMode: PresenceMode) => {
      setSessionUser(current =>
        current ? { ...current, presenceMode } : current,
      );
    },
    [setSessionUser],
  );

  const setStationContentFromMutation = useCallback(
    (value: Parameters<typeof setSessionStationContent>[0]) => {
      stationContentMutationRevisionRef.current += 1;
      setSessionStationContent(value);
    },
    [setSessionStationContent],
  );

  const {
    resolveScanPayload,
    followUser,
    unfollowUser,
    requestFriend,
    acceptFriendRequest,
    rejectFriendRequest,
    cancelFriendRequest,
    refreshRelationships,
    searchUsers,
    saveSearchQuery,
    clearSearchHistory,
    deleteSearchHistoryItem,
    loadPublicProfileByAiId,
  } = useSocialActions({
    token,
    setRelationships: setSessionRelationships,
    setSearchHistory: setSessionSearchHistory,
  });

  const canPublishTyping =
    user?.presenceMode !== 'offline' && user?.presenceMode !== 'hidden';
  const isCurrentRealtimeSession = useCallback(
    () => tokenRef.current === token && isCurrentSession(),
    [isCurrentSession, token],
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
      refreshRelationships,
      incrementalSync,
      invalidateGroupChatDetails,
      applyDeletedMessages,
      setThreads: setSessionThreads,
      setRelationships: setSessionRelationships,
      setUserPresenceMode,
      setRealtimeNotificationNotice: setSessionNotificationNotice,
    });

  const makeButlerContext = useCallback(
    (currentPage: string): ButlerClientContextPayload => ({
      currentPage,
      language,
      appearance,
      profileSnapshot: {
        nickname: profile.nickname,
        followersCount: profile.followersCount,
        followingCount: profile.followingCount,
        collectionsCount: profile.collectionsCount,
        miaoPoints: profile.miaoPoints,
      },
      enabledAgentIds: ownedAgents.map(agent => agent.id),
    }),
    [appearance, language, ownedAgents, profile],
  );

  const syncStationConfig = useCallback(
    async (nextLanguage: Language, nextAppearance: Appearance) => {
      if (!token) {
        return;
      }
      try {
        const updatedProfile = await apiClient.updateStationConfig(token, {
          language: nextLanguage,
          appearance: nextAppearance,
        });
        if (tokenRef.current !== token) return;
        profileRevisionRef.current += 1;
        const updated = applyProfileUIPreferences(updatedProfile);
        setSessionProfile(current => ({
          ...current,
          stationConfig: updated.stationConfig,
        }));
      } catch (error) {
        setSessionError(
          error instanceof Error ? error.message : '设置同步失败。',
        );
      }
    },
    [applyProfileUIPreferences, setSessionError, setSessionProfile, token],
  );

  const setLanguageAndSync = useCallback(
    (nextLanguage: Language) => {
      setLanguage(nextLanguage);
      syncStationConfig(nextLanguage, appearance).catch(() => undefined);
    },
    [appearance, syncStationConfig],
  );

  const setAppearanceAndSync = useCallback(
    (nextAppearance: Appearance) => {
      setAppearance(nextAppearance);
      syncStationConfig(language, nextAppearance).catch(() => undefined);
    },
    [language, syncStationConfig],
  );

  const setAgentEnabled = useCallback(
    async (
      agentId: string,
      enabled: boolean,
      grantedScopes?: string[],
      confirmedAlbumConsent?: AlbumAIConsentVersion,
      confirmedProductVersionId?: string,
    ) => {
      if (!token || tokenRef.current !== token) {
        throw new Error('请先登录。');
      }
      if (agentAccessBlockedRef.current || accountDeletionRef.current)
        throw new Error('账号正在退出或注销，请稍后重试。');
      const agent = agents.find(item => item.key === agentId);
      if (!agent) throw new Error('Agent 已不可用，请刷新后重试。');
      // Capture the scopes shown by this client. Server registry additions must
      // never expand an already confirmed grant while the request is in flight.
      if (enabled && !Array.isArray(grantedScopes))
        throw new Error('请先查看并确认 Agent 的授权范围。');
      const scopes = enabled ? [...grantedScopes!] : [];
      const product = selectAgentProduct(agentId, {
        products,
        entitlements,
        catalogRevision,
      });
      if (
        enabled &&
        (!confirmedProductVersionId ||
          !catalogRevision ||
          product?.status !== 'published' ||
          product.productVersionId !== confirmedProductVersionId)
      )
        throw new Error('请先查看并确认当前产品版本。');
      if (!enabled) {
        const removal = resolveAgentRemovalProduct(agentId, {
          products,
          entitlements,
          catalogRevision,
        });
        if (
          removal.state === 'ambiguous' ||
          removal.state === 'unavailable' ||
          (removal.state === 'selected' &&
            removal.entitlement.productVersionId !==
              confirmedProductVersionId) ||
          (removal.state === 'legacy' && confirmedProductVersionId)
        )
          throw new Error(
            '产品版本已变化或无法确定，请刷新目录后重新确认移除。',
          );
      }
      const confirmedState = agentAccessSnapshot(agents, ownedAgents, {
        products,
        entitlements,
        catalogRevision,
      });
      const confirmedRevision = accessStateRevisionRef.current.value;
      const isAccessCurrent = () =>
        confirmedRevision === accessStateRevisionRef.current.value &&
        confirmedState ===
          agentAccessSnapshot(
            agentAccessStateRef.current.agents,
            agentAccessStateRef.current.ownedAgents,
            {
              products: agentAccessStateRef.current.products,
              entitlements: agentAccessStateRef.current.entitlements,
              catalogRevision: agentAccessStateRef.current.catalogRevision,
            },
          );
      const version = sessionVersionRef.current;
      const generation = agentAccessGenerationRef.current;
      const isCurrent = () =>
        agentAccessAliveRef.current &&
        !agentAccessBlockedRef.current &&
        tokenRef.current === token &&
        sessionVersionRef.current === version &&
        agentAccessGenerationRef.current === generation;
      const assertCurrent = () => {
        if (!isCurrent())
          throw new Error('账号状态已变化，已取消 Agent 授权操作。');
      };
      const key = `${token}:${agentId}`;
      if (agentAccessPendingRef.current.has(key))
        throw new Error('此 Agent 授权正在更新，请稍后查看。');
      agentAccessPendingRef.current.add(key);
      try {
        assertCurrent();
        const consentVersion =
          agentId === 'album-manager' && enabled
            ? await albumAssistantConsent(
                token,
                language,
                () => isCurrent() && isAccessCurrent(),
                confirmedAlbumConsent,
              )
            : undefined;
        assertCurrent();
        if (!isAccessCurrent())
          throw new Error('Agent 信息或授权已更新，请重新查看范围后确认。');
        const updated = await apiClient.setAgentEnabled(
          token,
          agentId,
          enabled,
          consentVersion,
          createIdempotencyKey(),
          scopes,
          confirmedProductVersionId,
        );
        assertCurrent();
        setSessionOwnedAgents(current => {
          const remaining = current.filter(item => item.id !== updated.id);
          return updated.enabled ? [...remaining, updated] : remaining;
        });
        await refreshBootstrap(token, false);
        assertCurrent();
        return updated;
      } finally {
        agentAccessPendingRef.current.delete(key);
      }
    },
    [
      agents,
      ownedAgents,
      products,
      entitlements,
      catalogRevision,
      language,
      refreshBootstrap,
      setSessionOwnedAgents,
      token,
    ],
  );

  const loadConversationHistory = useConversationHistory({
    token,
    enabled: chatHistoryPaginationEnabled,
    threads,
    isCurrentSession: isCurrentRealtimeSession,
    historyRecoveryGenerationRef,
    getDeletedMessageIds,
    setThreads: setSessionThreads,
  });

  const {
    applyGroupMuteRejection,
    sendMessage,
    isMessageSendInFlight,
    applyForwardReceipt,
    refreshThreadMessages,
    recallMessage,
    markThreadRead,
    setThreadMuted,
    setConversationPreferences,
    markConversationRead,
    hideConversation,
    clearConversationHistory,
    openFriendThread,
  } = useMessageActions({
    token,
    threads,
    chatConversationManagementEnabled,
    chatGroupMentionsEnabled,
    chatHistoryPaginationEnabled,
    loadConversationHistory,
    currentUserName: user?.displayName,
    makeButlerContext,
    setThreads: setSessionThreads,
    setErrorMessage: setSessionError,
  });

  const signOut = useCallback(async () => {
    agentAccessGenerationRef.current += 1;
    agentAccessBlockedRef.current = true;
    const currentToken = token;
    try {
      if (currentToken) {
        await apiClient.logout(currentToken).catch(() => undefined);
      }
      await clearLocalSession({ requireTokenClear: true });
      updateToken('');
      resetAuthenticatedState();
      setErrorMessage(null);
      setRestoreStatus('signedOut');
    } finally {
      agentAccessBlockedRef.current = false;
    }
  }, [resetAuthenticatedState, token, updateToken]);

  const recheckAccountDeletion = useCallback(async () => {
    const attempt = accountDeletionRef.current;
    if (!attempt || attempt.phase !== 'pending') return;

    attempt.phase = 'checking';
    setAccountDeletionStatus('checking');
    try {
      const response = await apiClient.accountSession(attempt.token);
      if (accountDeletionRef.current !== attempt) return;
      if (response?.user?.id === attempt.userId) {
        accountDeletionRef.current = null;
        setAccountDeletionStatus('session-active');
        return;
      }
    } catch (error) {
      if (accountDeletionRef.current !== attempt) return;
      if (isAuthSessionError(error)) {
        await expireSession(attempt.token);
        return;
      }
    }
    attempt.phase = 'pending';
    setAccountDeletionStatus('pending');
  }, [expireSession]);

  const deleteAccount = useCallback(
    async (password: string): Promise<boolean> => {
      if (!token || tokenRef.current !== token || !user?.id) {
        throw new Error('请先登录。');
      }
      if (accountDeletionRef.current) return false;

      const attempt: AccountDeletionAttempt = {
        token,
        userId: user.id,
        phase: 'submitting',
      };
      const version = sessionVersionRef.current;
      accountDeletionRef.current = attempt;
      agentAccessGenerationRef.current += 1;
      setAccountDeletionStatus('submitting');
      setErrorMessage(null);
      try {
        const receipt = await apiClient.deleteAccount(attempt.token, password);
        if (accountDeletionRef.current !== attempt) return false;
        if (
          receipt?.deleted === true &&
          (receipt.cleanupStatus === 'pending' ||
            receipt.cleanupStatus === 'completed')
        ) {
          await expireSession(attempt.token, true);
          return sessionVersionRef.current === version + 1;
        }
      } catch (error) {
        if (accountDeletionRef.current !== attempt) return false;
        if (
          error instanceof MiaoxunApiError &&
          (error.status === 400 || error.status === 403 || error.status === 429)
        ) {
          accountDeletionRef.current = null;
          setAccountDeletionStatus('idle');
          setErrorMessage(error.message);
          throw error;
        }
      }
      attempt.phase = 'pending';
      setAccountDeletionStatus('pending');
      await recheckAccountDeletion();
      return false;
    },
    [expireSession, recheckAccountDeletion, token, user?.id],
  );

  const retryRestoreSession = useCallback(async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const savedToken = await tokenStore.read();
      if (!savedToken) {
        setRestoreStatus('signedOut');
        return;
      }
      const bootstrap = await apiClient.bootstrap(savedToken);
      updateToken(savedToken);
      applyBootstrap(bootstrap);
      setRestoreStatus('authenticated');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '登录状态恢复失败。',
      );
      if (isAuthSessionError(error)) {
        await clearLocalSession();
        updateToken('');
        setRestoreStatus('signedOut');
      } else {
        setRestoreStatus('networkError');
      }
    } finally {
      setIsBusy(false);
    }
  }, [applyBootstrap, updateToken]);

  const applyProfileVisibility = useCallback(
    (value: ProfileVisibilityDTO) => {
      profileVisibilityRevisionRef.current += 1;
      setSessionProfileVisibility(value);
    },
    [setSessionProfileVisibility],
  );
  const { updatePresence, updateProfileVisibility, updateProfile } =
    useProfileActions({
      token,
      applySavedProfile,
      setProfileVisibility: applyProfileVisibility,
      setUser: setSessionUser,
    });

  const applyConfirmedUIPreferences = useCallback(
    (saved: UIPreferences) => {
      // An older bootstrap in flight must not undo a successful mutation.
      // Conversely, a newer bootstrap can beat this mutation's HTTP receipt.
      if (saved.revision < uiPreferencesRef.current.revision) return;
      profileRevisionRef.current += 1;
      uiPreferencesRef.current = saved;
      setUIPreferences(saved);
      setSessionProfile(current => ({
        ...current,
        stationConfig: {
          ...current.stationConfig,
          uiPreferences: saved,
        },
      }));
    },
    [setSessionProfile],
  );

  const previewUIPreferences = useCallback(
    (instruction: string, surface?: 'messages' | 'miao' | 'secondFloor') =>
      apiClient.previewUIPreferences(token, instruction, surface),
    [token],
  );
  const confirmUIPreferences = useCallback(
    async (previewId: string, baseRevision: number) => {
      const result = await apiClient.confirmUIPreferences(
        token,
        previewId,
        baseRevision,
      );
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token],
  );
  const resetUIPreferences = useCallback(
    async (baseRevision: number) => {
      const result = await apiClient.resetUIPreferences(token, baseRevision);
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token],
  );
  const undoUIPreferences = useCallback(
    async (baseRevision: number) => {
      const result = await apiClient.undoUIPreferences(token, baseRevision);
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token],
  );

  const {
    refreshStationContent,
    listMiaoPointLedger,
    createStationPost,
    getStationPostSubmission,
    resolveStationPostSubmission,
    deleteStationPost,
    setStationPostInteraction,
    createStationDiary,
    updateStationDiary,
    deleteStationDiary,
    createStationAlbum,
    updateStationAlbum,
    deleteStationAlbum,
    createStationMediaAsset,
    updateStationMediaAsset,
    deleteStationMediaAsset,
    createStationOutfit,
    createStationSiteDraft,
    createStationFileAsset,
    uploadStationFileAsset,
    stationFileAsset,
    deleteStationFileAsset,
    createStationComicDiary,
    deleteStationComicDiary,
    resolveLocation,
  } = useStationActions({
    token,
    avatarConfig: profile.avatarConfig,
    setStationContent: setStationContentFromMutation,
  });

  return {
    token,
    user,
    profile,
    threads,
    chatMessageText,
    chatVideoEnabled,
    chatLocationEnabled,
    chatOriginalImageEnabled,
    chatImageAIEnabled,
    chatBatchDeleteEnabled,
    chatMergedForwardEnabled,
    chatConversationManagementEnabled,
    chatGroupManagementEnabled,
    chatGroupJoinApprovalEnabled,
    chatGroupMentionsEnabled,
    chatGroupMentionAllEnabled,
    chatGroupModeratedRecallEnabled,
    chatGroupMemberMuteEnabled,
    chatGroupMessagePinEnabled: groupMessagePinSync.enabled,
    chatGroupAnnouncementReadEnabled: groupAnnouncementSync.enabled,
    groupAnnouncementSyncVersion: groupAnnouncementSync.version,
    applyGroupAnnouncementState,
    chatGroupUnreadMentionNavigationEnabled,
    groupMessagePinSyncVersion: groupMessagePinSync.version,
    chatHistoryPaginationEnabled,
    chatHistoryFiltersEnabled,
    chatImageHistoryEnabled,
    chatSyncFailed,
    chatTypingEnabled,
    canPublishTyping,
    chatVoiceCalls,
    chatMessageReceipts,
    chatGroupMessageReceipts,
    modules,
    agents,
    agentReadiness,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
    notices,
    unreadNoticeCount,
    profileVisibility,
    searchHistory,
    relationships,
    stationContent,
    language,
    appearance,
    uiPreferences,
    previewUIPreferences,
    confirmUIPreferences,
    resetUIPreferences,
    undoUIPreferences,
    isBusy,
    isRestoring,
    restoreStatus,
    errorMessage,
    accountDeletionStatus,
    realtimeStatus,
    typingSnapshot,
    setTypingThread,
    reportTyping,
    realtimeNotificationNotice,
    butlerThread,
    signIn,
    signUp,
    signOut,
    deleteAccount,
    recheckAccountDeletion,
    retryRestoreSession,
    refreshBootstrap,
    refreshGroupChat,
    loadApprovedGroupThread,
    incrementalSync,
    applyGroupMuteRejection,
    sendMessage,
    isMessageSendInFlight,
    applyForwardReceipt,
    refreshThreadMessages,
    loadConversationHistory,
    getDeletedMessageIds,
    deleteMessage,
    batchDeleteMessages,
    recallMessage,
    markThreadRead,
    setThreadMuted,
    setConversationPreferences,
    markConversationRead,
    hideConversation,
    clearConversationHistory,
    setActiveThreadId,
    setLanguage: setLanguageAndSync,
    setAppearance: setAppearanceAndSync,
    setAgentEnabled,
    clearError: () => setErrorMessage(null),
    resolveScanPayload,
    followUser,
    unfollowUser,
    requestFriend,
    acceptFriendRequest,
    rejectFriendRequest,
    cancelFriendRequest,
    openFriendThread,
    markNotificationsRead,
    markNotificationRead,
    refreshNotifications,
    refreshRelationships,
    searchUsers,
    saveSearchQuery,
    clearSearchHistory,
    deleteSearchHistoryItem,
    loadPublicProfileByAiId,
    updateProfile,
    refreshStationContent,
    listMiaoPointLedger,
    createStationPost,
    getStationPostSubmission,
    resolveStationPostSubmission,
    deleteStationPost,
    setStationPostInteraction,
    createStationDiary,
    updateStationDiary,
    deleteStationDiary,
    createStationAlbum,
    updateStationAlbum,
    deleteStationAlbum,
    createStationMediaAsset,
    updateStationMediaAsset,
    deleteStationMediaAsset,
    createStationOutfit,
    createStationSiteDraft,
    createStationFileAsset,
    uploadStationFileAsset,
    stationFileAsset,
    deleteStationFileAsset,
    createStationComicDiary,
    deleteStationComicDiary,
    resolveLocation,
    updateProfileVisibility,
    updatePresence,
  };
}
