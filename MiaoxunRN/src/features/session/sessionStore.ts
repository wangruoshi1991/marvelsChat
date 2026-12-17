import { useState, type SetStateAction } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { AppSyncDTO, BootstrapDTO, UserDTO } from '../../models/api';
import type { Appearance } from '../../shared/theme';
import type { Language } from '../../models/language';

type SessionCapabilitySource = BootstrapDTO | AppSyncDTO;

function sessionCapabilities(source?: SessionCapabilitySource) {
  return {
    chatMessageText: source?.chatMessageText,
    chatVideoEnabled: source?.chatVideoEnabled === true,
    chatLocationEnabled: source?.chatLocationEnabled === true,
    chatOriginalImageEnabled: source?.chatOriginalImageEnabled === true,
    chatImageAIEnabled: source?.chatImageAIEnabled === true,
    chatBatchDeleteEnabled: source?.chatBatchDeleteEnabled === true,
    chatMergedForwardEnabled: source?.chatMergedForwardEnabled === true,
    chatConversationManagementEnabled:
      source?.chatThreadManagementEnabled === true,
    chatGroupManagementEnabled: source?.chatGroupManagementEnabled === true,
    chatGroupJoinApprovalEnabled: source?.chatGroupJoinApprovalEnabled === true,
    chatGroupJoinTaskApprovalsEnabled:
      source?.chatGroupJoinTaskApprovalsEnabled === true,
    chatGroupJoinTaskResultsEnabled:
      source?.chatGroupJoinTaskResultsEnabled === true,
    chatGroupMentionsEnabled: source?.chatGroupMentionsEnabled === true,
    chatGroupUnreadMentionNavigationEnabled:
      source?.chatGroupUnreadMentionNavigationEnabled === true,
    chatGroupMentionAllEnabled: source?.chatGroupMentionAllEnabled === true,
    chatGroupMemberMuteEnabled: source?.chatGroupMemberMuteEnabled === true,
    chatGroupModeratedRecallEnabled:
      source?.chatGroupModeratedRecallEnabled === true,
    chatTypingEnabled: source?.chatTypingEnabled === true,
    chatHistoryPaginationEnabled: source?.chatHistoryPaginationEnabled === true,
    chatHistoryFiltersEnabled: source?.chatHistoryFiltersEnabled === true,
    chatImageHistoryEnabled: source?.chatImageHistoryEnabled === true,
    chatVoiceCalls: source?.chatVoiceCalls,
    chatMessageReceipts: source?.chatMessageReceipts,
    chatGroupMessageReceipts: source?.chatGroupMessageReceipts,
  };
}

type SessionIdentity = {
  token: string;
  user: UserDTO | null;
  language: Language;
  appearance: Appearance;
  capabilities: ReturnType<typeof sessionCapabilities>;
};

function createSessionStore() {
  const store = createStore<SessionIdentity>(() => ({
    token: '',
    user: null,
    language: 'zh',
    appearance: 'light',
    capabilities: sessionCapabilities(),
  }));

  const actions = {
    setToken: (token: string) => store.setState({ token }),
    setUser: (value: SetStateAction<UserDTO | null>) =>
      store.setState(state => ({
        user: typeof value === 'function' ? value(state.user) : value,
      })),
    setLanguage: (language: Language) => store.setState({ language }),
    setAppearance: (appearance: Appearance) => store.setState({ appearance }),
    setCapabilities: (source?: SessionCapabilitySource) =>
      store.setState({ capabilities: sessionCapabilities(source) }),
  };
  return { store, actions };
}

export function useSessionStore() {
  const [{ store, actions }] = useState(createSessionStore);
  return [useStore(store), actions] as const;
}
