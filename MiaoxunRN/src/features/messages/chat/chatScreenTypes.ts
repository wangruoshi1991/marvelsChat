import type { ChatBatchDeleteResult } from '../../../services/api/messageApi';
import type { GroupChatDetailsDTO } from '../../../services/api/groupChatApi';
import type {
  ChatMessageReceiptAvailability,
  GroupMessageReceiptAvailability,
} from '../../../models/messageReceipts';
import type { AssistMessageSource } from '../../assist';
import type { AIContextReference } from '../../../models/aiTask';
import type React from 'react';

import type {
  AgentDTO,
  AvatarConfigDTO,
  ChatMessageRecallMode,
  ChatMessageTextAvailabilityDTO,
  MessageDTO,
  GroupMentionInput,
  StationAlbumDTO,
  StationMediaAssetDTO,
} from '../../../models/api';
import type {
  ContentPreviewContext,
  ComicPublishDraft,
} from '../../../models/chatContentPreview';
import type { AgentWorkspace } from '../../../models/agentWorkspace';
import type {
  WorkspaceContinuationDraft,
  WorkspaceDiscussionContext,
} from '../../../models/workspaceContext';
import type { ThemeColors } from '../../../shared/theme';
import type { ChatMessage, ChatThread } from '../../session';
import type { Language } from '../../../models/language';
import type { UserAvatarRenderer } from '../messageTypes';
import type { ComposerTool } from '../ChatComposer';
import type { MergedForwardEntry } from '../ChatMergedForward';
import type { GroupAnnouncementState } from '../../../services/api/groupAnnouncementApi';
import type { ThreadSettingsProps } from '../ThreadSettingsSheet';
import type { WorkspaceContribution } from '../WorkspaceContributionCard';
import type { ChatHistoryPage, ChatHistoryRequest } from './useChatHistory';
import type { ReceiptScope } from '../timeline/receiptVisibility';

export type ComposerPreparationResult =
  | AIContextReference
  | { reference?: AIContextReference; draftText?: string }
  | null;
export type ComposerToolTarget = {
  threadId: string;
  kind: ChatThread['kind'];
  agentId?: string;
};

export type ChatDraftSnapshot = {
  text: string;
  groupMentions?: GroupMentionInput[];
  references: AIContextReference[];
  source?: AssistMessageSource;
  replyTarget?: ChatMessage;
  butlerContextReset?: boolean;
  agentContextReset?: boolean;
  workspaceContext?: WorkspaceDiscussionContext;
  contentPreviewContext?: ContentPreviewContext;
};

export type ChatScreenProps = {
  token?: string;
  chatMessageText?: ChatMessageTextAvailabilityDTO;
  chatVideoEnabled?: boolean;
  chatLocationEnabled?: boolean;
  chatOriginalImageEnabled?: boolean;
  chatImageAIEnabled?: boolean;
  onStartVoiceCall?: () => void;
  showVoiceCallEntry?: boolean;
  voiceCallUnavailableReason?: string;
  voiceCallOpen?: boolean;
  chatMessageReceipts?: ChatMessageReceiptAvailability;
  chatGroupMessageReceipts?: GroupMessageReceiptAvailability;
  chatHistoryFiltersEnabled?: boolean;
  chatImageHistoryEnabled?: boolean;
  chatGroupManagementEnabled?: boolean;
  groupJoinApprovalEnabled?: boolean;
  groupMentionsEnabled?: boolean;
  groupMentionAllEnabled?: boolean;
  groupModeratedRecallEnabled?: boolean;
  groupMemberMuteEnabled?: boolean;
  onGroupMuteRejection?: (threadId: string, issue: unknown) => void;
  groupMessagePinEnabled?: boolean;
  groupMessagePinSyncVersion?: number;
  groupAnnouncementReadEnabled?: boolean;
  groupAnnouncementSyncVersion?: number;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onGroupAnnouncementChanged?: (state: GroupAnnouncementState) => void;
  openUnreadMention?: boolean;
  onUnreadMentionRead?: (readThrough: number) => Promise<void>;
  onUnreadMentionReturnToLatest?: () => void;
  receiptActive?: boolean;
  receiptObscured?: boolean;
  receiptScope?: ReceiptScope;
  onTimelineReadable?: (canReadNow: () => boolean) => void;
  onReadVisibleMessages?: (readThrough: number) => void;
  typingActive?: boolean;
  typingParticipants?: readonly { userId: string; displayName: string }[];
  onTypingChange?: (active: boolean) => void;
  onAuthorizeAlbumAI?: () => Promise<unknown>;
  palette: ThemeColors;
  language: Language;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatarConfig?: AvatarConfigDTO;
  thread: ChatThread;
  agents: AgentDTO[];
  renderUserAvatar: UserAvatarRenderer;
  onBack: () => void;
  routeFocused?: boolean;
  renderBackGuard?: (onBack: () => void) => React.ReactNode;
  mergedForwardEntry?: MergedForwardEntry;
  onOpenMergedForward?: (entry: MergedForwardEntry) => void;
  onInvalidateMergedForward?: () => void;
  onSend: (
    content: string,
    retryMessageId?: string,
    replyToMessageId?: string | null,
    contextRefs?: AIContextReference[],
    assistSource?: AssistMessageSource,
    butlerContextReset?: boolean,
    workspaceContext?: WorkspaceDiscussionContext,
    agentContextReset?: boolean,
    contentPreviewContext?: ContentPreviewContext,
    attachmentIds?: string[],
    stickerId?: string,
    mentions?: GroupMentionInput[],
  ) => void | Promise<void | boolean>;
  onDeleteMessage: (messageId: string) => void | Promise<void>;
  onBatchDeleteMessages?: (
    messageIds: string[],
  ) => Promise<ChatBatchDeleteResult[]>;
  getDeletedMessageIds?: (threadId: string) => ReadonlySet<string> | undefined;
  onRecallMessage: (
    messageId: string,
    mode?: ChatMessageRecallMode,
  ) => void | Promise<void>;
  onSetMuted: (muted: boolean) => Promise<void>;
  onClearHistory?: () => Promise<void>;
  onGroupLeft?: (revision?: number) => void | Promise<void>;
  onGroupChanged?: (details?: GroupChatDetailsDTO) => void | Promise<void>;
  onActionError: (message: string) => void;
  onOpenPeerProfile?: () => void;
  threadSettingsOpen?: boolean;
  onOpenThreadSettings?: () => void;
  onCloseThreadSettings?: () => void;
  renderThreadSettings?: (props: ThreadSettingsProps) => React.ReactNode;
  initialDraft?: string;
  initialGroupMentions?: GroupMentionInput[];
  initialContextRefs?: AIContextReference[];
  initialAssistSource?: AssistMessageSource;
  initialReplyToMessageId?: string;
  initialReplyTarget?: ChatMessage;
  initialButlerContextReset?: boolean;
  initialAgentContextReset?: boolean;
  initialWorkspaceContext?: WorkspaceDiscussionContext;
  initialContentPreviewContext?: ContentPreviewContext;
  agentGrantedScopes?: string[];
  onOpenAgentAccess?: () => void;
  onPublishComic?: (draft: ComicPublishDraft) => void;
  albums?: StationAlbumDTO[];
  mediaAssets?: StationMediaAssetDTO[];
  onOpenWorkspace?: (
    workspace: AgentWorkspace,
    draft?: WorkspaceContinuationDraft,
  ) => void;
  onPreserveDraftForAccess?: (draft: ChatDraftSnapshot) => void;
  onRefreshThread?: (signal?: AbortSignal) => Promise<void>;
  onAlbumChangeApplied?: () => void;
  onLoadHistory?: (request?: ChatHistoryRequest) => Promise<ChatHistoryPage>;
  forwardTargets?: ChatThread[];
  chatMergedForwardEnabled?: boolean;
  onForwardComplete?: (destination: ChatThread, messages: MessageDTO[]) => void;
  onForwardSuccess?: () => void;
  onInitialDraftConsumed?: () => void;
  /** Runs a real picker/upload and returns a server-backed context reference. */
  onPrepareComposerTool?: (
    tool: ComposerTool,
    target: ComposerToolTarget,
  ) => Promise<ComposerPreparationResult>;
  workspaceContribution?: WorkspaceContribution;
  onConfirmUIPreferences?: (
    id: string,
    baseRevision: number,
  ) => Promise<unknown>;
};
