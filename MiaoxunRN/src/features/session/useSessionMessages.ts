import { useCallback } from 'react';
import { ButlerClientContextPayload } from '../../models/api';
import { useConversationHistory } from './useConversationHistory';
import { useMessageActions } from './useMessageActions';
import type { SessionScope } from './useSessionScope';
import type { SessionThreads } from './useSessionThreads';
import type { SessionAgents } from './useSessionAgents';
import type { SessionProfile } from './useSessionProfile';
import type { SessionRealtime } from './useSessionRealtime';

export function useSessionMessages(
  scope: SessionScope,
  chat: SessionThreads,
  directory: SessionAgents,
  identity: SessionProfile,
  realtime: SessionRealtime,
) {
  const {
    token,
    user,
    language,
    appearance,
    chatConversationManagementEnabled,
    chatGroupMentionsEnabled,
    chatHistoryPaginationEnabled,
    threads,
    setSessionError,
  } = scope;
  const {
    historyRecoveryGenerationRef,
    getDeletedMessageIds,
    setSessionThreads,
  } = chat;
  const { ownedAgents } = directory;
  const { profile } = identity;
  const { isCurrentRealtimeSession } = realtime;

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

  const loadConversationHistory = useConversationHistory({
    token,
    enabled: chatHistoryPaginationEnabled,
    threads,
    isCurrentSession: isCurrentRealtimeSession,
    historyRecoveryGenerationRef,
    getDeletedMessageIds,
    setThreads: setSessionThreads,
  });

  const actions = useMessageActions({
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

  return { loadConversationHistory, ...actions };
}
