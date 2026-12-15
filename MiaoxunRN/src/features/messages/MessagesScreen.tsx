import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../shared/query/useMobilePolling';
import { ChatDeleteSheet } from './ChatDeleteSheet';
import { ReportReasonSheet } from '../profile';
import { reportApi } from '../../services/api/reportApi';
import { getCurrentLocation } from '../../services/location';
import { isChatLocation } from '../../services/chatLocation';
import { ChatPageVisibility } from './ChatPageSurface';
import {
  ChatSelectionBar,
  SelectableChatMessage,
} from './ChatSelectionControls';
import {
  canSelectDeleteMessage,
  canSelectForwardMessage,
  forwardMessageLabel,
  maxForwardSelection,
  selectableChatMessages,
  selectableForwardTargets,
  selectedForwardMessages,
} from './chatMessageSelection';
import type { ChatBatchDeleteResult } from '../../services/api/messageApi';
import type { GroupChatDetailsDTO } from '../../services/api/groupChatApi';
import { useDirectMessageReceipts } from './useDirectMessageReceipts';
import { useGroupMessageReceipts } from './useGroupMessageReceipts';
import type {
  ChatMessageReceiptAvailability,
  GroupMessageReceiptAvailability,
} from '../../models/messageReceipts';
import { useChatTyping } from './useChatTyping';
import { groupMuteNotice, useActiveGroupMute } from './groupMemberMute';
import {
  type AssistMessageSource,
  useAIAssist,
  type AIAssistObjectReference,
  type AIAssistPoint,
} from '../assist';
import {
  isContextReference,
  type AIContextReference,
} from '../../models/aiTask';
import { AITaskCard, Artifact, useAITasks, missingContextScopes } from '../ai';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  Share,
  Text,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { confirm } from '../../shared/dialog';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AgentDTO,
  AvatarConfigDTO,
  ChatAttachmentDTO,
  MessageDTO,
  GroupMentionInput,
  StationAlbumDTO,
  StationMediaAssetDTO,
} from '../../models/api';
import {
  ContentPreview,
  ContentPreviewContext,
  ComicPublishDraft,
  contentPreviewReference,
} from '../../models/chatContentPreview';
import { useChatContentPreviews } from './useChatContentPreviews';
import { AlbumChangeMessageCard } from './AlbumChangeMessageCard';
import { AlbumScopePickerSheet } from './AlbumScopePickerSheet';
import { AlbumPhotoPickerSheet } from './AlbumPhotoPickerSheet';
import { ChatFullScreenSheet } from './ChatFullScreenSheet';
import {
  albumChangePreviewReference,
  albumChangeReferenceTitle,
} from '../../models/albumChangePreview';
import {
  supportsAlbumChangeAdmission,
  supportsAlbumChanges,
} from '../../services/aiContract';
import { ContentPreviewMessageCard, Action } from './ContentPreviewMessageCard';
import { ComicDetailScreen } from './ComicDetailScreen';
import { MyComicsScreen } from './MyComicsScreen';
import { ComicSourcePickerSheet } from './ComicSourcePickerSheet';
import { AgentWorkspace } from '../../models/agentWorkspace';
import {
  WorkspaceContinuationDraft,
  WorkspaceDiscussionContext,
} from '../../models/workspaceContext';
import { WorkspaceContextCard } from './WorkspaceContextCard';
import { useChatSpeech } from './useChatSpeech';
import { useChatVoice } from './useChatVoice';
import { appErrorText } from '../../shared/i18n';
import { voiceCallConflictCopy } from '../../services/voiceCall/voiceCallResources';
import { chatVoiceMessageContent } from '../../services/chatVoiceAudio';
import { displayText, publicPresenceText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { isLightPalette, ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import {
  groupMembershipForThread,
  isDisbandedGroupThread,
  type ChatMessage,
  type ChatThread,
} from '../session';
import type { Language } from '../../models/language';
import { ThreadListScreen } from './ThreadListScreen';
import { MessageTab, UserAvatarRenderer } from './messageTypes';
import {
  ChatComposer,
  type ChatComposerHandle,
  type ComposerTool,
} from './ChatComposer';
import { ChatCallOptionsSheet } from './ChatCallOptionsSheet';
import { groupMentionsForSend, rebaseGroupMentions } from './groupMentions';
import { ChatMessageItem } from './ChatMessageItem';
import {
  mergedForwardItemCount,
  type MergedForwardEntry,
} from './ChatMergedForward';
import { ChatConversationImageViewer } from './ChatConversationImageViewer';
import { ChatImagePreviewRegistration } from './ChatImagePreview';
import { ChatMessageMenu } from './ChatMessageMenu';
import { ChatGroupPinBanner, ChatGroupPinSheet } from './ChatGroupMessagePin';
import type { GroupAnnouncementState } from '../../services/api/groupAnnouncementApi';
import { ChevronRight, Megaphone } from 'lucide-react-native';
import { useGroupMessagePin } from './useGroupMessagePin';
import { useGroupModeratedRecall } from './useGroupModeratedRecall';
import { ChatForwardRegistration } from './ChatForwardRegistration';
import { useChatMessageText } from './useChatMessageText';
import { ChatMessageTextResult } from './ChatMessageTextResult';
import { ChatAttachmentReviewRegistration } from './ChatAttachmentReviewRegistration';
import { ChatPhotoAlbum } from './ChatPhotoAlbum';
import { ChatPhotoAlbumRegistration } from './ChatPhotoAlbumRegistration';
import type { ChatPhotoExport } from '../../services/chatPhotoLibrary';
import type { ChatMessageAttachmentAction } from './ChatMessageAttachments';
import { resolveMessagePalette } from './messagePalette';
import type { ThreadSettingsProps } from './ThreadSettingsSheet';
import { isThreadOnline } from './messageUtils';
import {
  messageMenuGeometry,
  type MeasureMessageMenuSource,
  type MessageMenuFrame,
} from './messageMenuGeometry';
import { AlbumAssistantStatus } from './AlbumAssistantStatus';
import { StationMediaPreviewScreen } from '../station';
import { useChatKeyboard } from './useChatKeyboard';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useRequestCloseSheet } from '../../shared/overlay/OverlayHost';
import { iosBackEdge } from '../../shared/gestures/useIOSBackGesture';
import { useChatBackGesture } from './useChatBackGesture';
import { saveComicImageToLibrary } from '../../services/comicMediaLibrary';
import { stationContentApi } from '../../services/api/stationContentApi';
import { customStickerApi } from '../../services/api/customStickerApi';
import { messageApi } from '../../services/api/messageApi';
import { MiaoxunApiError } from '../../services/api/http';
import type {
  ChatMessageRecallMode,
  ChatMessageTextAvailabilityDTO,
  CustomStickerDTO,
} from '../../models/api';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import { agentScopeListLabel } from '../agents';
import { agentReplyPresentation } from './agentReplyPresentation';
import { pendingConversationClarification } from './butlerClarification';
import { usesAgentDispatch } from '../../models/agentDispatch';
import { WorkspaceContributionCard } from './WorkspaceContributionCard';
import { useWorkspaceContributions } from './useWorkspaceContributions';
import type { WorkspaceContribution } from './WorkspaceContributionCard';
import { buildChatTimeline, ChatTimelineItem } from './chatTimeline';
import { useContributionFocus } from './useContributionFocus';
import { useChatFollow } from './useChatFollow';
import {
  useChatHistory,
  type ChatHistoryPage,
  type ChatHistoryRequest,
} from './useChatHistory';
import { ChatHistoryHeader, ChatHistoryReturn } from './ChatHistoryControls';
import { ChatUnreadMentionStatus } from './ChatUnreadMentionStatus';
import {
  createReceiptScope,
  type ReceiptScope,
  useReceiptVisibility,
} from './timeline/receiptVisibility';
import { useUnreadMentionNavigation } from './useUnreadMentionNavigation';
import {
  ChatHistoryCell,
  ChatHistoryLayout,
  useChatHistoryAnchor,
} from './useChatHistoryAnchor';
import { WorkspaceContributionNotice } from './WorkspaceContributionNotice';
import { useChatAttachments } from './useChatAttachments';
import { failedAttachmentSendBlockReason } from './chatAttachmentSendState';
import {
  pickStationPhotoFromLibrary,
  releaseChatCameraPhoto,
  takeChatPhoto,
} from '../../services/stationMediaPicker';
import {
  pickChatVideo,
  pickStationFile,
  releaseStationFile,
} from '../../services/stationFilePicker';

export type { MessageTab, UserAvatarRenderer };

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

const recallWindowMs = 60 * 1000;
const chatVisiblePosition = { minIndexForVisible: 1 };

function messageWithAttachments(
  messages: ChatMessage[],
  attachmentIds: string[],
) {
  if (!attachmentIds.length) return undefined;
  return messages.find(message =>
    attachmentIds.every(
      id =>
        message.metadata?.attachmentIds?.includes(id) ||
        message.metadata?.attachments?.some(item => item.id === id),
    ),
  );
}

export function MessagesScreen(
  props: React.ComponentProps<typeof ThreadListScreen>,
) {
  return <ThreadListScreen {...props} />;
}

type ComicPanel = { scope: string; restoreFocus?: () => void } & (
  | { kind: 'history' | 'sources' }
  | {
      kind: 'detail';
      comicId?: string;
      preview?: ContentPreview;
      fromHistory?: boolean;
    }
);

type ReferencePreview = {
  scope: string;
  asset: Pick<StationMediaAssetDTO, 'id' | 'kind' | 'status'>;
  restoreFocus?: () => void;
};

export function ChatScreen({
  token,
  chatMessageText,
  chatVideoEnabled = false,
  chatLocationEnabled = false,
  chatOriginalImageEnabled = false,
  chatImageAIEnabled = false,
  onStartVoiceCall,
  showVoiceCallEntry = false,
  voiceCallUnavailableReason,
  voiceCallOpen = false,
  chatMessageReceipts,
  chatGroupMessageReceipts,
  chatHistoryFiltersEnabled = false,
  chatImageHistoryEnabled = false,
  chatGroupManagementEnabled = false,
  groupJoinApprovalEnabled = false,
  groupMentionsEnabled = false,
  groupMentionAllEnabled = false,
  groupModeratedRecallEnabled = false,
  groupMemberMuteEnabled = false,
  onGroupMuteRejection,
  groupMessagePinEnabled = false,
  groupMessagePinSyncVersion,
  groupAnnouncementReadEnabled = false,
  groupAnnouncementSyncVersion,
  onOpenGroupAnnouncement,
  onGroupAnnouncementChanged,
  openUnreadMention = false,
  onUnreadMentionRead,
  onUnreadMentionReturnToLatest,
  receiptActive = true,
  receiptObscured = false,
  receiptScope,
  onTimelineReadable,
  onReadVisibleMessages,
  typingActive = true,
  typingParticipants = [],
  onTypingChange,
  onAuthorizeAlbumAI,
  palette,
  language,
  currentUserId,
  currentUserName,
  currentUserAvatarConfig,
  thread,
  agents,
  renderUserAvatar,
  onBack,
  routeFocused = true,
  renderBackGuard,
  mergedForwardEntry,
  onOpenMergedForward,
  onInvalidateMergedForward,
  onSend,
  onDeleteMessage,
  onBatchDeleteMessages,
  getDeletedMessageIds,
  onRecallMessage,
  onSetMuted,
  onClearHistory,
  onGroupLeft,
  onGroupChanged,
  onActionError,
  onOpenPeerProfile,
  threadSettingsOpen: isThreadSettingsOpen = false,
  onOpenThreadSettings,
  onCloseThreadSettings = () => {},
  renderThreadSettings,
  initialDraft,
  initialGroupMentions,
  initialContextRefs,
  initialAssistSource,
  initialReplyToMessageId,
  initialReplyTarget,
  initialButlerContextReset,
  initialAgentContextReset,
  initialWorkspaceContext,
  agentGrantedScopes,
  onOpenAgentAccess,
  onPublishComic,
  albums = [],
  mediaAssets = [],
  initialContentPreviewContext,
  onOpenWorkspace,
  onPreserveDraftForAccess,
  onRefreshThread,
  onAlbumChangeApplied,
  onLoadHistory,
  forwardTargets = [],
  chatMergedForwardEnabled = false,
  onForwardComplete,
  onForwardSuccess,
  onInitialDraftConsumed,
  onPrepareComposerTool,
  workspaceContribution,
  onConfirmUIPreferences,
}: {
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
}) {
  const assist = useAIAssist();
  const professional = usesAgentDispatch(thread.agentId);
  const isComic = thread.agentId === 'comic-diary' && thread.kind !== 'group';
  const isAlbumAssistant =
    thread.kind === 'agent' && thread.agentId === 'album-manager';
  const canReadAlbumChanges =
    isAlbumAssistant && supportsAlbumChanges(token || '');
  const canRequestAlbumChanges =
    isAlbumAssistant && supportsAlbumChangeAdmission(token || '');
  const [requestedComicPanel, setRequestedComicPanel] = useState<ComicPanel>();
  const [locallyLeftGroupScope, setLocallyLeftGroupScope] = useState<
    string | null
  >(null);
  const [contentContext, setContentContext] = useState<ContentPreviewContext>();
  const [contentContextTitle, setContentContextTitle] = useState<string>();
  const [customStickers, setCustomStickers] = useState<CustomStickerDTO[]>([]);
  const [customStickerState, setCustomStickerState] = useState<
    'idle' | 'loading' | 'uploading' | 'error'
  >('idle');
  const [customStickerDeletingIds, setCustomStickerDeletingIds] = useState<
    string[]
  >([]);
  const [customStickerReload, setCustomStickerReload] = useState(0);
  const customStickerErrorReporter = useRef(onActionError);
  customStickerErrorReporter.current = onActionError;
  const [visibleMessages, setVisibleMessages] = useState<string[]>(() =>
    thread.messages.slice(-12).map(message => message.id),
  );
  const chatScope = `${token || ''}:${currentUserId}:${thread.id}`;
  const chatScopeRef = useRef(chatScope);
  chatScopeRef.current = chatScope;
  const comicPanel =
    routeFocused && isComic && token && requestedComicPanel?.scope === chatScope
      ? requestedComicPanel
      : undefined;
  const comicPanelRef = useRef(comicPanel);
  comicPanelRef.current = comicPanel;
  const comicTitle = useRef<Text>(null);
  const myComicsButton = useRef<View>(null);
  const setComicPanel = (next?: ComicPanel) => {
    comicPanelRef.current = next;
    setRequestedComicPanel(next);
  };
  const openComicPanel = (next: ComicPanel) => {
    if (
      !routeFocused ||
      !isComic ||
      !token ||
      chatScopeRef.current !== next.scope
    )
      return;
    Keyboard.dismiss();
    setComicPanel(next);
  };
  const closeComicPanel = () => {
    if (!comicPanel || comicPanelRef.current !== comicPanel) return;
    setComicPanel(
      comicPanel.kind === 'detail' && comicPanel.fromHistory
        ? {
            scope: comicPanel.scope,
            kind: 'history',
            restoreFocus: comicPanel.restoreFocus,
          }
        : undefined,
    );
  };
  useLayoutEffect(() => {
    if (requestedComicPanel && !comicPanel) setRequestedComicPanel(undefined);
  }, [comicPanel, requestedComicPanel]);
  useEffect(() => {
    if (!comicPanel || !receiptActive) return;
    const frame = requestAnimationFrame(() => {
      if (comicPanelRef.current === comicPanel && comicTitle.current)
        AccessibilityInfo.sendAccessibilityEvent(comicTitle.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, [comicPanel, receiptActive]);
  const [albumPicker, setAlbumPicker] = useState<{
    scope: string;
    kind: 'station-album' | 'station-photo';
  }>();
  const albumPickerOpen =
    routeFocused && canRequestAlbumChanges && albumPicker?.scope === chatScope;
  const albumPickerRef = useRef(albumPicker);
  const albumPickerTitle = useRef<Text>(null);
  albumPickerRef.current = albumPicker;
  const closeAlbumOperationPicker = () => {
    albumPickerRef.current = undefined;
    setAlbumPicker(undefined);
  };
  const closeCurrentAlbumPicker = () => {
    if (albumPickerRef.current === albumPicker) closeAlbumOperationPicker();
  };
  useLayoutEffect(() => {
    if (albumPickerOpen || !albumPickerRef.current) return;
    albumPickerRef.current = undefined;
    setAlbumPicker(undefined);
  }, [albumPicker, albumPickerOpen]);
  const historyRevision = thread.historyRevision ?? 0;
  const historyRevisionRef = useRef(historyRevision);
  historyRevisionRef.current = historyRevision;
  const historyScope = `${chatScope}:${historyRevision}:${
    thread.historyRecoveryGeneration ?? 0
  }`;
  const history = useChatHistory(
    historyScope,
    thread,
    onLoadHistory,
    getDeletedMessageIds,
  );
  const {
    cursor: historyCursor,
    searchWindow,
    status: historyRequest,
    initialize: initializeHistory,
  } = history;
  const historyError =
    historyRequest?.kind === 'error'
      ? (historyRequest.error instanceof MiaoxunApiError &&
          historyRequest.error.status === 404) ||
        (historyRequest.error instanceof Error &&
          historyRequest.error.message === 'CHAT_HISTORY_TARGET_UNAVAILABLE')
        ? textFor(
            language,
            '这条消息已不可用。',
            'This message is no longer available.',
          )
        : textFor(
            language,
            '聊天记录加载失败。',
            'Could not load chat history.',
          )
      : undefined;
  const historyInitialization = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      !onLoadHistory ||
      historyCursor !== undefined ||
      historyInitialization.current === historyScope
    )
      return;
    historyInitialization.current = historyScope;
    initializeHistory();
  }, [initializeHistory, historyCursor, historyScope, onLoadHistory]);
  const pickerEpoch = useRef(0);
  const chatScopeActive = useRef(true);
  useEffect(() => {
    chatScopeActive.current = true;
    setCustomStickerDeletingIds([]);
    return () => {
      chatScopeActive.current = false;
      pickerEpoch.current += 1;
    };
  }, [chatScope]);
  const previews = useChatContentPreviews({
    token: token || '',
    userId: currentUserId,
    threadId: thread.id,
    agentId: thread.agentId,
    messages: thread.messages,
    visibleMessageIds: visibleMessages,
    active: isComic && !comicPanel,
  });
  const contributionAgentId =
    thread.kind !== 'group' &&
    (professional || thread.agentId === 'miaoxun-butler')
      ? thread.agentId || undefined
      : undefined;
  const contributions = useWorkspaceContributions(
    token,
    contributionAgentId,
    contributionAgentId && workspaceContribution
      ? {
          id: workspaceContribution.workspace.id,
          nodeId: workspaceContribution.step.id,
        }
      : undefined,
  );
  const butlerTimelineLoading =
    contributionAgentId === 'miaoxun-butler' &&
    !workspaceContribution &&
    contributions.initialLoading;
  const timeline = useMemo(
    () =>
      butlerTimelineLoading
        ? []
        : buildChatTimeline(
            history.visibleMessages,
            contributions.contributions,
          ),
    [
      butlerTimelineLoading,
      history.visibleMessages,
      contributions.contributions,
    ],
  );
  const initialContextReset = professional
    ? initialAgentContextReset
    : initialButlerContextReset;
  const [composerDraft, setComposerDraft] = useState<{
    text: string;
    mentions: GroupMentionInput[];
  }>({ text: '', mentions: [] });
  const { text: draft, mentions: draftMentions } = composerDraft;
  const setDraft = useCallback(
    (update: string | ((value: string) => string)) => {
      setComposerDraft(current => {
        const text =
          typeof update === 'function' ? update(current.text) : update;
        if (text === current.text) return current;
        return {
          text,
          mentions: rebaseGroupMentions(current.text, text, current.mentions),
        };
      });
    },
    [],
  );
  const [contextRefs, setContextRefs] = useState<AIContextReference[]>([]);
  const ordinaryAttachmentTarget =
    !thread.agentId && (thread.kind === 'direct' || thread.kind === 'group');
  const groupMembership =
    thread.kind === 'group' &&
    !thread.groupMembershipStatus &&
    locallyLeftGroupScope === chatScope
      ? 'left'
      : groupMembershipForThread(thread);
  const hasLeftGroup =
    groupMembership === 'left' || groupMembership === 'removed';
  const groupDisbanded = hasLeftGroup && isDisbandedGroupThread(thread);
  const mutedUntil = useActiveGroupMute(
    groupMembership === 'active' ? thread.groupMutedUntil : undefined,
  );
  const groupMuteBlockReason = mutedUntil
    ? groupMuteNotice(language, mutedUntil)
    : undefined;
  const reportGroupMuteRejection = (error: unknown) =>
    onGroupMuteRejection?.(thread.id, error);
  const announcementGroupId =
    groupAnnouncementReadEnabled &&
    groupMembership === 'active' &&
    Boolean(token) &&
    !thread.agentId
      ? thread.groupId
      : undefined;
  const groupDepartureLabel = groupDisbanded
    ? textFor(language, '群聊已解散', 'This group was disbanded')
    : groupMembership === 'removed'
    ? textFor(language, '你已被移出群聊', 'You were removed from this group')
    : textFor(language, '你已退出群聊', 'You left this group');
  const groupCannotSend = textFor(
    language,
    `${groupDepartureLabel}，不能发送新消息。`,
    `${groupDepartureLabel} and cannot send new messages.`,
  );
  const mentionContext =
    groupMentionsEnabled &&
    token &&
    !thread.agentId &&
    thread.kind === 'group' &&
    thread.groupId &&
    !hasLeftGroup &&
    !mutedUntil
      ? {
          groupId: thread.groupId,
          currentUserId,
          revision: thread.groupManagementRevision,
          allEnabled: groupMentionAllEnabled,
        }
      : undefined;
  const canUseOrdinaryAttachments =
    ordinaryAttachmentTarget && !hasLeftGroup && Boolean(token);
  const ordinaryAttachmentsEnabled = canUseOrdinaryAttachments && !mutedUntil;
  const { editTyping, stopTyping } = useChatTyping(
    chatScope,
    typingActive && ordinaryAttachmentsEnabled && !thread.agentId
      ? onTypingChange
      : undefined,
  );
  const ordinaryAttachmentsEnabledRef = useRef(ordinaryAttachmentsEnabled);
  ordinaryAttachmentsEnabledRef.current = ordinaryAttachmentsEnabled;
  const chatAttachments = useChatAttachments({
    userId: currentUserId,
    threadId: thread.id,
    token: token || '',
    enabled: canUseOrdinaryAttachments,
    onCleanupError: onActionError,
    onUploadError: reportGroupMuteRejection,
  });
  const attachmentMessage = messageWithAttachments(
    thread.messages,
    chatAttachments.attachmentIds.length === chatAttachments.items.length
      ? chatAttachments.attachmentIds
      : [],
  );
  useEffect(() => {
    if (!token || !ordinaryAttachmentTarget || hasLeftGroup) {
      setCustomStickers([]);
      setCustomStickerState('idle');
      return;
    }
    let active = true;
    setCustomStickers([]);
    setCustomStickerState('loading');
    customStickerApi
      .list(token)
      .then(items => {
        if (active) {
          setCustomStickers(items);
          setCustomStickerState('idle');
        }
      })
      .catch(error => {
        if (active) {
          setCustomStickerState('error');
          customStickerErrorReporter.current(
            error instanceof Error
              ? error.message
              : '自定义表情读取失败，请重试。',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [
    chatScope,
    currentUserId,
    customStickerReload,
    hasLeftGroup,
    ordinaryAttachmentTarget,
    token,
  ]);
  const failedAttachmentBlockReason = failedAttachmentSendBlockReason(
    chatAttachments.attachmentIds,
    thread.messages,
  );
  const attachmentSendBlockReason = chatAttachments.items.some(
    item => item.status === 'uploading',
  )
    ? chatAttachments.sendBlockReason
    : failedAttachmentBlockReason;
  const [attachmentReviewScope, setAttachmentReviewScope] = useState<string>();
  const attachmentReviewScopeRef = useRef(attachmentReviewScope);
  attachmentReviewScopeRef.current = attachmentReviewScope;
  const [attachmentSendError, setAttachmentSendError] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoReplyId, setPhotoReplyId] = useState<string>();
  const mediaDraft = useRef<{
    scope: string;
    text: string;
    replyId: string | null;
  } | null>(null);
  const [mediaPickerScope, setMediaPickerScope] = useState<string>();
  const mediaPicker = useRef<{ scope: string; epoch: number } | null>(null);
  const [photoAlbum, setPhotoAlbum] = useState<{
    scope: string;
    epoch: number;
    limit: number;
    close: () => void;
    send: (photos: ChatPhotoExport[]) => boolean;
  }>();
  const embeddedAlbumBack = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (
      photoAlbum &&
      (photoAlbum.scope !== chatScope || !ordinaryAttachmentsEnabled)
    )
      photoAlbum.close();
  }, [chatScope, ordinaryAttachmentsEnabled, photoAlbum]);
  const [imageSource, setImageSource] = useState<'相册' | '拍摄'>();
  const previewAttachments = chatAttachments.items;
  const removeAttachments = chatAttachments.removeMany;
  const photoSelection =
    previewAttachments.length > 0 &&
    previewAttachments.every(item => item.kind === 'image');
  const locationSelection = previewAttachments[0]?.kind === 'location';
  const contextRefsRef = useRef(contextRefs);
  contextRefsRef.current = contextRefs;
  const [assistSource, setAssistSource] = useState<AssistMessageSource>();
  const [workspaceContext, setWorkspaceContext] =
    useState<WorkspaceDiscussionContext>();
  const [contextResetNotice, setContextResetNotice] = useState(false);
  const submitting = useRef(false);
  const sendAttempt = useRef(0);
  const directPhotoSending = useRef<string | undefined>(undefined);
  const clarification = useMemo(
    () =>
      pendingConversationClarification(
        thread,
        agents.find(agent => agent.key === thread.agentId)?.version,
      ),
    [thread, agents],
  );
  const handledClarification = useRef<string | null>(null);
  const draftEdited = useRef(false);
  const continuingClarification = useRef(false);
  const contextReset = useRef(false);
  const contextGeneration = useRef(0);
  const contextWarning = (references: AIContextReference[]) => {
    const missingScopes = agentGrantedScopes
      ? missingContextScopes(references, agentGrantedScopes)
      : [];
    return missingScopes.length
      ? textFor(
          language,
          `读取所选内容需要${agentScopeListLabel(missingScopes, language)}授权`,
          `Selected content requires access: ${agentScopeListLabel(
            missingScopes,
            language,
          )}`,
        )
      : undefined;
  };
  const contextAccessWarning = contextWarning(contextRefs);
  const tasks = useAITasks({
    token: token || '',
    active: Boolean(thread.agentId),
    kind: 'agent_message',
    threadId: thread.id,
    onTaskReady: onRefreshThread ? () => onRefreshThread() : undefined,
  });
  const [isSending, setIsSending] = useState(false);
  const chatVoice = useChatVoice({
    scope: `${chatScope}:${canUseOrdinaryAttachments}`,
    threadId: thread.id,
    token,
    blocked: Boolean(mutedUntil),
    onError: onActionError,
    onUploadError: reportGroupMuteRejection,
  });
  const discardChatVoice = chatVoice.discard;
  const {
    isRecognizing: isRecognizingSpeech,
    capture: speechCapture,
    start: startChatSpeech,
    finish: finishLongSpeech,
    cancel: cancelChatSpeech,
  } = useChatSpeech({
    threadId: thread.id,
    token,
    language,
    onText: (text, prefix, mode) => {
      draftEdited.current = true;
      setDraft(current => {
        const before = mode === 'tap' ? current.trimEnd() : prefix;
        return before ? `${before} ${text}` : text;
      });
    },
    onError: error =>
      onActionError(
        error instanceof Error
          ? error.message
          : textFor(language, '语音识别失败', 'Speech recognition failed'),
      ),
  });
  const currentVoiceStatus = chatVoice.status;
  const voiceRecordingId = useRef(chatVoice.recordingId);
  voiceRecordingId.current = chatVoice.recordingId;
  useEffect(() => {
    if (voiceCallOpen) cancelChatSpeech();
    if (
      voiceCallOpen &&
      ['preparing', 'recording', 'finishing'].includes(currentVoiceStatus)
    )
      discardChatVoice();
  }, [voiceCallOpen, currentVoiceStatus, discardChatVoice, cancelChatSpeech]);
  const chatScreenRef = useRef<View>(null);
  const reduceMotion = useReduceMotion();
  const safeAreaInsets = useSafeAreaInsets();
  const [selectedMessage, setSelectedMessage] = useState<ChatMessage | null>(
    null,
  );
  const [menuAttachmentId, setMenuAttachmentId] = useState<string>();
  const [reportTarget, setReportTarget] = useState<{
    scope: string;
    id: string;
  }>();
  const activeReportTarget =
    routeFocused && reportTarget?.scope === historyScope
      ? reportTarget
      : undefined;
  const isCurrentReport = useCurrentScope(activeReportTarget);
  const messageText = useChatMessageText({
    scope: chatScope,
    thread,
    token,
    language,
    availability: chatMessageText,
  });
  const [attachmentAction, setAttachmentAction] = useState<{
    messageId: string;
    action: ChatMessageAttachmentAction;
  } | null>(null);
  const referencePreviewScope = routeFocused && token ? chatScope : undefined;
  const isCurrentReferenceScope = useCurrentScope(referencePreviewScope);
  const [requestedReferencePreview, setRequestedReferencePreview] =
    useState<ReferencePreview>();
  const referencePreview =
    requestedReferencePreview?.scope === referencePreviewScope
      ? requestedReferencePreview
      : undefined;
  const referencePreviewRef = useRef(referencePreview);
  referencePreviewRef.current = referencePreview;
  const referencePreviewTitle = useRef<Text>(null);
  const referencePreviewRequest = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      referencePreviewRequest.current = null;
    },
    [referencePreviewScope],
  );
  useLayoutEffect(() => {
    if (requestedReferencePreview && !referencePreview)
      setRequestedReferencePreview(undefined);
  }, [referencePreview, requestedReferencePreview]);
  const hasCurrentReferencePreview = () =>
    Boolean(referencePreview) &&
    referencePreviewRef.current === referencePreview &&
    isCurrentReferenceScope();
  const closeReferencePreview = () => {
    if (!hasCurrentReferencePreview()) return false;
    referencePreviewRef.current = undefined;
    setRequestedReferencePreview(undefined);
    return true;
  };
  const consumeAttachmentAction = useCallback(
    (consumed: ChatMessageAttachmentAction) => {
      setAttachmentAction(current =>
        current?.action === consumed ? null : current,
      );
    },
    [],
  );
  const openContextReference = useCallback(
    async (reference: AIContextReference, restoreFocus?: () => void) => {
      if (
        reference.kind !== 'station-photo' ||
        !token ||
        !referencePreviewScope ||
        !isCurrentReferenceScope() ||
        referencePreviewRequest.current ||
        referencePreviewRef.current
      )
        return;
      const request = Symbol();
      referencePreviewRequest.current = request;
      const isCurrentRequest = () =>
        referencePreviewRequest.current === request &&
        isCurrentReferenceScope();
      try {
        const asset = await stationContentApi.stationMediaAsset(
          token,
          reference.id,
        );
        if (!isCurrentRequest()) return;
        if (asset.kind !== 'image' || asset.status !== 'uploaded') {
          throw new Error(
            textFor(
              language,
              '这张素材已不可用，请重新选择。',
              'This media is unavailable. Choose it again.',
            ),
          );
        }
        const preview = {
          scope: referencePreviewScope,
          asset: { id: asset.id, kind: asset.kind, status: asset.status },
          restoreFocus,
        };
        Keyboard.dismiss();
        referencePreviewRef.current = preview;
        setRequestedReferencePreview(preview);
      } catch (error) {
        if (!isCurrentRequest()) return;
        onActionError(
          error instanceof Error
            ? error.message
            : textFor(
                language,
                '素材读取失败，请重试。',
                'Unable to read this media. Try again.',
              ),
        );
      } finally {
        if (referencePreviewRequest.current === request)
          referencePreviewRequest.current = null;
      }
    },
    [
      isCurrentReferenceScope,
      language,
      onActionError,
      referencePreviewScope,
      token,
    ],
  );
  const [messageMenuPosition, setMessageMenuPosition] = useState<ReturnType<
    typeof messageMenuGeometry
  > | null>(null);
  const menuAnchor = useRef<{
    scope: string;
    point: AIAssistPoint;
    frame: MessageMenuFrame;
    measureSource?: MeasureMessageMenuSource;
    isMine: boolean;
    item: ChatMessage;
    attachmentId?: string;
  } | null>(null);
  const menuMeasurement = useRef(0);
  const menuFrameTask = useRef<number | null>(null);
  const [selectedReply, setReplyTarget] = useState<ChatMessage | null>(null);
  const recalledHistoryMessageIds = useMemo(() => {
    const recalled = new Set<string>();
    for (const message of history.visibleMessages) {
      if (message.recalledAt) recalled.add(message.id);
    }
    for (const message of thread.messages) {
      if (message.recalledAt) recalled.add(message.id);
    }
    thread.historyCorrections?.forEach(message => {
      if (message.recalledAt) recalled.add(message.id);
    });
    return recalled;
  }, [history.visibleMessages, thread.historyCorrections, thread.messages]);
  const recalledHistoryMessageIdsRef = useRef(recalledHistoryMessageIds);
  recalledHistoryMessageIdsRef.current = recalledHistoryMessageIds;
  const isReplyRecalled = useCallback(
    (messageId: string) => recalledHistoryMessageIdsRef.current.has(messageId),
    [],
  );
  const consumeMediaDraft = useCallback(() => {
    const submitted = mediaDraft.current;
    if (submitted?.scope !== chatScope) return;
    mediaDraft.current = null;
    setDraft(current => (current === submitted.text ? '' : current));
    setReplyTarget(current =>
      current?.id === submitted.replyId ? null : current,
    );
  }, [chatScope, setDraft]);
  useEffect(() => {
    if (!attachmentMessage || attachmentMessage.localStatus === 'sending')
      return;
    // The original message retains the exact payload for any later retry.
    consumeMediaDraft();
    setAttachmentReviewScope(undefined);
    removeAttachments(previewAttachments.map(item => item.clientKey)).catch(
      () => undefined,
    );
  }, [
    attachmentMessage,
    consumeMediaDraft,
    previewAttachments,
    removeAttachments,
  ]);
  const isReplyDeleted = useCallback(
    (messageId: string, messageHistoryRevision = 0) => {
      const deletedIds = getDeletedMessageIds?.(thread.id);
      return (
        messageHistoryRevision < historyRevisionRef.current ||
        deletedIds?.has(messageId) === true ||
        deletedIds?.has(messageId.toLowerCase()) === true
      );
    },
    [getDeletedMessageIds, thread.id],
  );
  const isPinTargetUnavailable = (id: string) =>
    isReplyDeleted(id, historyRevision) || isReplyRecalled(id);
  useEffect(() => {
    if (!mergedForwardEntry) return;
    const { threadId, messageId, count } = mergedForwardEntry;
    const message = history.visibleMessages.find(item => item.id === messageId);
    if (
      threadId !== thread.id ||
      !message ||
      mergedForwardItemCount(message) !== count ||
      isReplyDeleted(messageId, message.historyRevision ?? historyRevision) ||
      isReplyRecalled(messageId)
    ) {
      onInvalidateMergedForward?.();
    }
  }, [
    history.visibleMessages,
    historyRevision,
    isReplyDeleted,
    isReplyRecalled,
    mergedForwardEntry,
    onInvalidateMergedForward,
    thread.id,
  ]);
  const groupPin = useGroupMessagePin({
    historyScope,
    threadId: thread.id,
    token:
      groupMessagePinEnabled &&
      receiptActive &&
      routeFocused &&
      groupMembership === 'active' &&
      thread.groupId &&
      !thread.agentId
        ? token
        : undefined,
    role: thread.groupRole,
    syncVersion: groupMessagePinSyncVersion,
    language,
    isUnavailable: isPinTargetUnavailable,
    onError: onActionError,
  });
  const pinClearButton = useRef<View>(null);
  const unavailableReplyId =
    selectedReply &&
    (isReplyDeleted(selectedReply.id, selectedReply.historyRevision) ||
      recalledHistoryMessageIds.has(selectedReply.id))
      ? selectedReply.id
      : null;
  const replyTarget = unavailableReplyId ? null : selectedReply;
  useEffect(() => {
    if (attachmentReviewScope !== chatScope) {
      setPhotoCaption('');
      setPhotoReplyId(undefined);
    }
  }, [attachmentReviewScope, chatScope]);
  useEffect(() => {
    if (unavailableReplyId)
      setReplyTarget(current =>
        current?.id === unavailableReplyId ? null : current,
      );
  }, [unavailableReplyId]);

  const broadcastConfirmation = useRef<object | null>(null);
  const broadcastState = useRef({
    historyScope,
    composerDraft,
    replyTarget,
    attachmentReviewScope,
    previewAttachments,
    available: groupMentionAllEnabled && !hasLeftGroup && !mutedUntil,
  });
  broadcastState.current = {
    historyScope,
    composerDraft,
    replyTarget,
    attachmentReviewScope,
    previewAttachments,
    available: groupMentionAllEnabled && !hasLeftGroup && !mutedUntil,
  };
  const confirmMentionEveryone = (action: () => void) => {
    if (broadcastConfirmation.current) return;
    const snapshot = broadcastState.current;
    if (!snapshot.available) {
      onActionError(
        textFor(
          language,
          '当前无法 @ 全体成员，请调整后再发送。',
          'Mentioning everyone is unavailable. Adjust the message and try again.',
        ),
      );
      return;
    }
    broadcastConfirmation.current = snapshot;
    const cancel = () => {
      if (broadcastConfirmation.current === snapshot)
        broadcastConfirmation.current = null;
    };
    confirm({
      title: textFor(language, '@ 全体成员', 'Mention everyone'),
      message: textFor(
        language,
        '发送后会在妙讯内提醒当前所有其他群成员。',
        'This message will alert all other current members in Miaoxun.',
      ),
      cancel: {
        text: textFor(language, '取消', 'Cancel'),
        onPress: cancel,
      },
      accept: {
        text: textFor(language, '确认发送', 'Send message'),
        onPress: () => {
          if (broadcastConfirmation.current !== snapshot) return;
          cancel();
          const current = broadcastState.current;
          if (
            !chatScopeActive.current ||
            current.historyScope !== snapshot.historyScope
          )
            return;
          if (
            !current.available ||
            current.composerDraft !== snapshot.composerDraft ||
            current.replyTarget !== snapshot.replyTarget ||
            current.attachmentReviewScope !== snapshot.attachmentReviewScope ||
            (snapshot.attachmentReviewScope &&
              current.previewAttachments !== snapshot.previewAttachments)
          ) {
            onActionError(
              textFor(
                language,
                '草稿或群状态已变化，请重新确认发送。',
                'The draft or group changed. Confirm the message again.',
              ),
            );
            return;
          }
          action();
        },
      },
      options: { cancelable: true, onDismiss: cancel },
    });
  };

  const initialReplyId = initialReplyTarget?.id ?? initialReplyToMessageId;
  const preserveDraftForAccess = useCallback(
    () =>
      onPreserveDraftForAccess?.({
        ...(contentContext
          ? { contentPreviewContext: { ...contentContext } }
          : {}),
        text: draft,
        ...(draftMentions.length ? { groupMentions: draftMentions } : {}),
        references: contextRefs.map(reference => ({ ...reference })),
        ...(assistSource ? { source: { ...assistSource } } : {}),
        ...(replyTarget &&
        !isReplyDeleted(replyTarget.id, replyTarget.historyRevision)
          ? { replyTarget: { ...replyTarget } }
          : {}),
        ...(contextReset.current
          ? professional
            ? { agentContextReset: true }
            : { butlerContextReset: true }
          : {}),
        ...(workspaceContext
          ? { workspaceContext: { ...workspaceContext } }
          : {}),
      }),
    [
      assistSource,
      contextRefs,
      draft,
      draftMentions,
      isReplyDeleted,
      onPreserveDraftForAccess,
      replyTarget,
      workspaceContext,
      professional,
      contentContext,
    ],
  );
  const closeChat = useCallback(() => {
    pickerEpoch.current += 1;
    mediaPicker.current = null;
    setMediaPickerScope(undefined);
    setPhotoAlbum(undefined);
    stopTyping();
    Keyboard.dismiss();
    cancelChatSpeech();
    discardChatVoice();
    if (
      workspaceContext ||
      contextReset.current ||
      (ordinaryAttachmentTarget && !hasLeftGroup && (draft || replyTarget)) ||
      (thread.kind === 'agent' &&
        !workspaceContribution &&
        (draft || replyTarget || contextRefs.length || contentContext))
    )
      preserveDraftForAccess();
    onBack();
  }, [
    onBack,
    preserveDraftForAccess,
    cancelChatSpeech,
    discardChatVoice,
    contentContext,
    contextRefs.length,
    draft,
    hasLeftGroup,
    ordinaryAttachmentTarget,
    replyTarget,
    stopTyping,
    thread.kind,
    workspaceContribution,
    workspaceContext,
  ]);
  const requestCloseChat = () => {
    if (directPhotoSending.current === chatScope) {
      onActionError(
        textFor(
          language,
          '正在发送照片，请稍候。',
          'Sending photos. Please wait.',
        ),
      );
      return;
    }
    if (currentVoiceStatus === 'uploading') {
      onActionError(
        textFor(
          language,
          '正在发送语音，请稍候。',
          'Sending voice message. Please wait.',
        ),
      );
      return;
    }
    if (currentVoiceStatus !== 'ready' && currentVoiceStatus !== 'failed') {
      closeChat();
      return;
    }
    const target = chatVoice.recordingId;
    confirm({
      title: textFor(
        language,
        '丢弃未发语音？',
        'Discard unsent voice message?',
      ),
      message: textFor(
        language,
        '返回会话列表会丢弃这段录音。',
        'Leaving this chat will discard the recording.',
      ),
      destructive: true,
      cancel: {
        text: textFor(language, '继续编辑', 'Keep editing'),
      },
      accept: {
        text: textFor(language, '丢弃并返回', 'Discard and leave'),
        onPress: () => {
          if (
            chatScopeActive.current &&
            chatScopeRef.current === chatScope &&
            voiceRecordingId.current === target
          )
            closeChat();
        },
      },
    });
  };
  const openAgentAccess = onOpenAgentAccess
    ? () => {
        cancelChatSpeech();
        discardChatVoice();
        preserveDraftForAccess();
        onOpenAgentAccess();
      }
    : undefined;
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  useEffect(() => {
    if (mutedUntil) {
      setComposerFocusRequest(0);
      Keyboard.dismiss();
      cancelChatSpeech();
    }
  }, [cancelChatSpeech, mutedUntil]);
  const [historyFocus, setHistoryFocus] = useState<{
    scope: string;
    messageId: string;
    revision: number;
    windowRevision?: number;
    origin?: 'pin' | 'quote';
  }>();
  const historyFocusRequest = useRef(0);
  const historyTarget =
    historyFocus?.scope === historyScope &&
    historyFocus.windowRevision === searchWindow?.revision
      ? historyFocus
      : searchWindow;
  const historyIndex = historyTarget
    ? timeline.findIndex(
        item =>
          item.kind === 'message' &&
          item.message.id === historyTarget.messageId &&
          !item.message.deletedAt &&
          !item.message.recalledAt,
      )
    : -1;
  const [messageSelection, setMessageSelection] = useState<{
    scope: string;
    ids: Set<string>;
  }>();
  const [requestedForwardSelection, setForwardSelection] = useState<{
    scope: string;
    messages: ChatMessage[];
    fromSelection: boolean;
  }>();
  const canSearchHistory =
    Boolean(token) && ordinaryAttachmentTarget && !thread.agentId;
  const forwardSelection =
    requestedForwardSelection?.scope === historyScope &&
    canSearchHistory &&
    onForwardComplete
      ? requestedForwardSelection
      : undefined;
  const isCurrentForwardHistory = useCurrentScope(forwardSelection?.scope);
  useLayoutEffect(() => {
    if (requestedForwardSelection && !forwardSelection)
      setForwardSelection(undefined);
  }, [forwardSelection, requestedForwardSelection]);
  const batchDelete = canSearchHistory ? onBatchDeleteMessages : undefined;
  const [requestedDeleteSelection, setDeleteSelection] = useState<{
    scope: string;
    messages: ChatMessage[];
    batch: boolean;
  }>();
  const deleteScope = routeFocused ? historyScope : undefined;
  const isCurrentDeleteScope = useCurrentScope(deleteScope);
  const deleteSelection =
    requestedDeleteSelection?.scope === deleteScope &&
    (!requestedDeleteSelection?.batch || batchDelete)
      ? requestedDeleteSelection
      : undefined;
  useLayoutEffect(() => {
    if (requestedDeleteSelection && !deleteSelection)
      setDeleteSelection(undefined);
  }, [deleteSelection, requestedDeleteSelection]);
  const deleteButton = useRef<View>(null);
  const chatBackButton = useRef<View>(null);
  const requestCloseSheet = useRequestCloseSheet();
  const selection =
    messageSelection?.scope === historyScope ? messageSelection : undefined;
  const closeSelection = useCallback(() => setMessageSelection(undefined), []);
  const forwardKeys = useRef(new Map<string, string>());
  const isChatInteractionBlocked =
    assist.isActive || Boolean(selectedMessage) || Boolean(selection);
  const interactionBlockedRef = useRef(isChatInteractionBlocked);
  interactionBlockedRef.current = isChatInteractionBlocked;
  const listRef = useRef<FlatList<ChatTimelineItem>>(null);
  const listScope = `${historyScope}:${searchWindow?.revision ?? 'live'}`;
  const latestPlacement = useMemo(() => ({ listScope }), [listScope]);
  const [placedLatest, setPlacedLatest] = useState<typeof latestPlacement>();
  const lastTimelineKey = useRef(timeline.at(-1)?.key);
  lastTimelineKey.current = timeline.at(-1)?.key;
  const measuredLatest = useRef<{
    placement: typeof latestPlacement;
    key: string;
    bottom: number;
  } | null>(null);
  const trackInitialLatest =
    contributionAgentId === 'miaoxun-butler' ||
    (!thread.agentId && (thread.kind === 'direct' || thread.kind === 'group'));
  const awaitingInitialContent =
    trackInitialLatest &&
    placedLatest !== latestPlacement &&
    !searchWindow &&
    !historyTarget &&
    !workspaceContribution &&
    !openUnreadMention;
  const hideInitialTimeline = awaitingInitialContent && timeline.length > 0;
  const showButlerTimelineLoading =
    butlerTimelineLoading ||
    (contributionAgentId === 'miaoxun-butler' && hideInitialTimeline);
  const initialTimelineHidden = useRef(hideInitialTimeline);
  initialTimelineHidden.current = hideInitialTimeline;
  const isCurrentLatestPlacement = useCurrentScope(latestPlacement);
  const menuScope = routeFocused ? listScope : undefined;
  const isCurrentMenuScope = useCurrentScope(menuScope);
  const historyAnchor = useChatHistoryAnchor(listScope, listRef);
  const [mentionViewport, setMentionViewport] = useState<{
    scope: string;
    ids: string[];
  }>();
  const visibleMentionWindow = searchWindow?.origin === 'mention';
  const mentionMessageKey = visibleMentionWindow
    ? `message:${searchWindow.messageId}`
    : undefined;
  const positionedMention = useRef<string | undefined>(undefined);
  const {
    record: recordHistoryCell,
    showMeasuredCell,
    isRestoring: isRestoringHistoryAnchor,
  } = historyAnchor;
  const focusMeasuredMention = useCallback(() => {
    if (!mentionMessageKey || positionedMention.current === listScope) return;
    if (showMeasuredCell(mentionMessageKey))
      positionedMention.current = listScope;
  }, [listScope, mentionMessageKey, showMeasuredCell]);
  const [callOptionsScope, setCallOptionsScope] = useState<string>();
  const [openChatPages, setOpenChatPages] = useState(0);
  const reportChatPageVisibility = useCallback((change: 1 | -1) => {
    setOpenChatPages(current => current + change);
  }, []);
  const activeReceiptScope = useMemo(
    () => receiptScope ?? createReceiptScope(),
    [receiptScope],
  );
  const [observedPlacement, setObservedPlacement] =
    useState<typeof latestPlacement>();
  const receiptInteractive =
    !receiptObscured &&
    !isThreadSettingsOpen &&
    !hasLeftGroup &&
    openChatPages === 0 &&
    !groupPin.intent &&
    !isChatInteractionBlocked &&
    !referencePreview &&
    !attachmentReviewScope &&
    !forwardSelection &&
    !deleteSelection &&
    !attachmentMessage &&
    !photoAlbum &&
    !albumPickerOpen &&
    mediaPickerScope !== chatScope &&
    callOptionsScope !== chatScope &&
    comicPanel?.kind !== 'history' &&
    comicPanel?.kind !== 'sources' &&
    !(comicPanel?.kind === 'detail' && comicPanel.fromHistory);
  const {
    foreground: readForeground,
    canRead,
    canReadNow,
  } = useReceiptVisibility({
    scope: activeReceiptScope,
    token,
    currentUserId,
    threadId: thread.id,
    routeFocused: routeFocused && receiptActive,
    interactive: receiptInteractive,
    positioned:
      !hideInitialTimeline &&
      !showButlerTimelineLoading &&
      (placedLatest === latestPlacement ||
        observedPlacement === latestPlacement),
  });
  const readLiveChat =
    canRead &&
    !searchWindow &&
    historyFocus?.scope !== historyScope &&
    !historyRequest?.request.around &&
    !workspaceContribution &&
    !openUnreadMention;
  useEffect(() => {
    if (readLiveChat && canReadNow()) onTimelineReadable?.(canReadNow);
  }, [canReadNow, onTimelineReadable, readLiveChat]);
  const groupViewportScope = useMemo(() => ({ listScope }), [listScope]);
  const reportGroupViewport = useRef<(ids: string[], scope: object) => void>(
    () => undefined,
  );
  const reportUnreadViewport = useRef<
    (info: { viewableItems: Array<{ item: ChatTimelineItem }> }) => void
  >(() => undefined);
  const viewability = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ item: ChatTimelineItem }>;
    }) => {
      if (initialTimelineHidden.current || !isCurrentLatestPlacement()) return;
      if (viewableItems.length) setObservedPlacement(latestPlacement);
      const ids = viewableItems.flatMap(({ item }) =>
        item.kind === 'message' ? [item.message.id] : [],
      );
      if (isComic || canReadAlbumChanges) setVisibleMessages(ids);
      visibleRead.current = {
        scope: listScope,
        sequence: viewableItems.reduce(
          (latest, { item }) =>
            item.kind === 'message' && !item.message.deletedAt
              ? Math.max(latest, item.message.unreadSequence ?? 0)
              : latest,
          0,
        ),
      };
      reportVisibleRead.current();
      if (visibleMentionWindow) setMentionViewport({ scope: listScope, ids });
    },
    [
      canReadAlbumChanges,
      isComic,
      listScope,
      visibleMentionWindow,
      latestPlacement,
      isCurrentLatestPlacement,
    ],
  );
  reportUnreadViewport.current = viewability;
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const captureHistoryAnchor = () =>
    historyAnchor.capture(timelineRef.current.map(item => item.key));
  const liveScrollIntent = useRef<string | null>(null);
  const {
    onScroll: onChatScroll,
    onScrollBeginDrag: onChatScrollBeginDrag,
    onScrollEndDrag: onChatScrollEndDrag,
    prepareLayoutChange,
    followLayout,
    measureContent,
    bottomOffset,
    shouldFollow,
    follow,
    pauseFollowing,
  } = useChatFollow(
    `${historyScope}:${workspaceContribution?.step.id || ''}:${
      searchWindow?.revision || ''
    }`,
    Boolean(workspaceContribution || searchWindow),
  );
  const unreadMention = useUnreadMentionNavigation({
    historyScope,
    historyRevision,
    threadId: thread.id,
    token: openUnreadMention ? token : undefined,
    canLocate: Boolean(onLoadHistory),
    isActive: canRead,
    canReadNow,
    targetIsVisible: id =>
      visibleMentionWindow &&
      searchWindow.messageId === id &&
      mentionViewport?.scope === listScope &&
      mentionViewport.ids.includes(id),
    isUnavailable: isPinTargetUnavailable,
    openTarget: (id, isAvailable) => {
      liveScrollIntent.current = null;
      historyAnchor.cancel();
      setHistoryFocus(undefined);
      pauseFollowing();
      return history.openAround(id, {
        origin: 'mention',
        isAvailable,
        limit: 17,
      });
    },
    markRead: onUnreadMentionRead,
  });
  const [nearLatest, setNearLatest] = useState(true);
  const visibleRead = useRef<{ scope: string; sequence: number } | undefined>(
    undefined,
  );
  const reportVisibleRead = useRef<() => void>(() => undefined);
  const visibleReadConfig = useRef({
    minimumViewTime: 120,
    itemVisiblePercentThreshold: 1,
    waitForInteraction: true,
  }).current;
  const groupViewability = useMemo(
    () => [
      {
        viewabilityConfig: visibleReadConfig,
        onViewableItemsChanged: (info: {
          viewableItems: Array<{ item: ChatTimelineItem }>;
        }) => reportUnreadViewport.current(info),
      },
      {
        // Report entries and exits immediately. The receipt hook times dwell
        // after consent. Entire short messages and half-viewport tall ones qualify.
        viewabilityConfig: {
          viewAreaCoveragePercentThreshold: 50,
          waitForInteraction: true,
        },
        onViewableItemsChanged: ({
          viewableItems,
        }: {
          viewableItems: Array<{ item: ChatTimelineItem }>;
        }) => {
          if (initialTimelineHidden.current) return;
          reportGroupViewport.current(
            viewableItems.flatMap(({ item }) =>
              item.kind === 'message' ? [item.message.id] : [],
            ),
            groupViewportScope,
          );
        },
      },
    ],
    [groupViewportScope, visibleReadConfig],
  );
  const pendingAlbumReply =
    isAlbumAssistant &&
    thread.messages.some(
      message =>
        message.senderType === 'agent' &&
        !message.recalledAt &&
        !message.deletedAt &&
        message.metadata?.albumAssistant?.outcome === 'pending',
    );
  const canRefreshAlbumThread = Boolean(onRefreshThread);
  const refreshAlbumThread = useRef(onRefreshThread);
  refreshAlbumThread.current = onRefreshThread;
  const albumPollingScope = useMemo(createMobileQueryScope, [chatScope]);
  useMobilePolling({
    queryKey: ['workspace-chat', thread.id, albumPollingScope],
    enabled:
      pendingAlbumReply &&
      receiptActive &&
      readForeground &&
      canRefreshAlbumThread,
    initialDelayMs: 3000,
    intervalMs: 3000,
    run: async signal => {
      await refreshAlbumThread.current?.(signal).catch(() => undefined);
    },
  });
  reportVisibleRead.current = () => {
    const visible = visibleRead.current;
    if (
      readLiveChat &&
      canReadNow() &&
      visible?.scope === listScope &&
      visible.sequence > (thread.readSequence ?? 0)
    )
      onReadVisibleMessages?.(visible.sequence);
  };
  useEffect(() => {
    if (readLiveChat) reportVisibleRead.current();
  }, [readLiveChat, listScope]);
  const groupReceipts = useGroupMessageReceipts({
    thread,
    messages: history.visibleMessages,
    token,
    currentUserId,
    availability: chatGroupMessageReceipts,
    active: receiptActive || isThreadSettingsOpen,
    timelineActive: readLiveChat,
    canReadNow,
    viewportScope: groupViewportScope,
    activeMembership: groupMembership === 'active',
  });
  reportGroupViewport.current = groupReceipts.reportVisible;
  useEffect(() => {
    if (!awaitingInitialContent) listRef.current?.recordInteraction();
  }, [awaitingInitialContent, groupReceipts.supported, listScope]);
  const userPulledForHistory = useRef(false);
  const requestOlderHistory = () => {
    if (
      !userPulledForHistory.current ||
      isChatInteractionBlocked ||
      historyRequest ||
      typeof historyCursor !== 'string'
    )
      return;
    userPulledForHistory.current = false;
    pauseFollowing();
    history.loadOlder(captureHistoryAnchor);
  };
  const { focus: focusContribution, onScrollToIndexFailed } =
    useContributionFocus({
      scope: `${token}:${currentUserId}:${thread.id}:${
        workspaceContribution?.workspace.id || ''
      }:${workspaceContribution?.step.id || ''}:${
        historyTarget?.revision || ''
      }:${searchWindow ? 'search' : 'live'}`,
      index: historyTarget
        ? historyIndex
        : workspaceContribution
        ? timeline.findIndex(
            item =>
              item.kind === 'contribution' &&
              item.contribution.step.id === workspaceContribution.step.id,
          )
        : -1,
      listRef,
      animated: !historyTarget,
      blocked:
        isChatInteractionBlocked ||
        isThreadSettingsOpen ||
        visibleMentionWindow,
    });
  const messageAreaRef = useRef<View>(null);
  const windowSize = useWindowDimensions();
  const messagePalette = useMemo(
    () => resolveMessagePalette(palette),
    [palette],
  );
  const isDarkPalette = !isLightPalette(messagePalette);
  const canConfigureThread =
    Boolean(thread.peerUserId) || thread.kind === 'group';
  const canBrowseConversationImages =
    chatImageHistoryEnabled &&
    canSearchHistory &&
    Boolean(thread.peerUserId || thread.groupId);
  const [conversationImages, setConversationImages] = useState<
    React.ComponentProps<typeof ChatConversationImageViewer>['origin'] & {
      scope: string;
      attachment: ChatAttachmentDTO;
    }
  >();
  useEffect(() => {
    if (
      conversationImages &&
      (!canBrowseConversationImages ||
        conversationImages.scope !== historyScope)
    )
      setConversationImages(undefined);
  }, [canBrowseConversationImages, conversationImages, historyScope]);
  const sourceCanForward = (source: ChatMessage) =>
    canSearchHistory &&
    source.threadId === thread.id &&
    canSelectForwardMessage(source);
  const forwardingAvailable = canSearchHistory && Boolean(onForwardComplete);
  const canSelectMessage = batchDelete
    ? canSelectDeleteMessage
    : canSelectForwardMessage;
  const selectableMessages = selection
    ? selectableChatMessages(
        history.visibleMessages,
        thread.id,
        canSelectMessage,
      )
    : [];
  const selectableIds = new Set(selectableMessages.map(message => message.id));
  const selectedMessages = selection
    ? selectedForwardMessages(selectableMessages, selection.ids)
    : [];
  const selectedIds = new Set(selectedMessages.map(message => message.id));
  const toggleSelection = (id: string) => {
    if (!selection || !selectableIds.has(id)) return;
    if (!selectedIds.has(id) && selectedIds.size >= maxForwardSelection) {
      onActionError(
        textFor(
          language,
          `最多选择 ${maxForwardSelection} 条消息。`,
          `Select up to ${maxForwardSelection} messages.`,
        ),
      );
      return;
    }
    setMessageSelection(current => {
      if (current?.scope !== historyScope) return current;
      const ids = new Set(
        [...current.ids].filter(key => selectableIds.has(key)),
      );
      if (ids.has(id)) ids.delete(id);
      else if (ids.size < maxForwardSelection) ids.add(id);
      return { scope: historyScope, ids };
    });
  };
  const startSelection = (source: ChatMessage) => {
    stopTyping();
    Keyboard.dismiss();
    pauseFollowing();
    if (isReplyDeleted(source.id, source.historyRevision)) return;
    setMessageSelection({ scope: historyScope, ids: new Set([source.id]) });
  };
  const deliveryReceipts = useDirectMessageReceipts({
    thread,
    token,
    currentUserId,
    availability: chatMessageReceipts,
    active: receiptActive,
  });
  const openHistoryMessage = async (
    result: Pick<
      MessageDTO,
      'id' | 'deletedAt' | 'recalledAt' | 'historyRevision'
    >,
    origin?: 'pin' | 'quote',
  ) => {
    const revision = ++historyFocusRequest.current;
    history.cancelAround();
    if (
      result.deletedAt ||
      result.recalledAt ||
      (result.historyRevision !== undefined &&
        result.historyRevision !== historyRevision) ||
      getDeletedMessageIds?.(thread.id)?.has(result.id) ||
      recalledHistoryMessageIds.has(result.id)
    ) {
      onActionError(
        textFor(
          language,
          '这条消息已不可用。',
          'This message is no longer available.',
        ),
      );
      return;
    }
    liveScrollIntent.current = null;
    historyAnchor.cancel();
    pauseFollowing();
    if (
      !history.visibleMessages.some(
        item => item.id === result.id && !item.recalledAt,
      )
    ) {
      if (onLoadHistory) {
        await history.openAround(
          result.id,
          origin
            ? {
                origin,
                isAvailable: () =>
                  historyRevisionRef.current === historyRevision &&
                  !isPinTargetUnavailable(result.id),
              }
            : undefined,
        );
        return;
      }
      try {
        await onRefreshThread?.();
      } catch {
        if (
          chatScopeActive.current &&
          chatScopeRef.current === chatScope &&
          historyFocusRequest.current === revision
        )
          onActionError(
            textFor(
              language,
              '无法读取原消息，请重试。',
              'Could not load the original message. Try again.',
            ),
          );
        return;
      }
    }
    if (
      chatScopeActive.current &&
      chatScopeRef.current === chatScope &&
      historyFocusRequest.current === revision
    )
      setHistoryFocus({
        scope: historyScope,
        messageId: result.id,
        revision,
        windowRevision: searchWindow?.revision,
        origin,
      });
  };
  const threadAgent = thread.agentId
    ? agents.find(agent => agent.key === thread.agentId) || null
    : null;
  const threadOnline = isThreadOnline(thread, threadAgent);
  const presenceSubtitle = thread.agentId
    ? textFor(
        language,
        threadOnline ? '在线' : '离线',
        threadOnline ? 'Online' : 'Offline',
      )
    : thread.peerUserId
    ? publicPresenceText(language, thread.peerPresenceStatus)
    : '';
  let typingSubtitle: string | undefined;
  if (
    typingActive &&
    canUseOrdinaryAttachments &&
    !thread.agentId &&
    typingParticipants.length
  ) {
    const [first] = typingParticipants;
    if (thread.kind === 'direct')
      typingSubtitle = textFor(language, '对方正在输入…', 'Typing…');
    else if (typingParticipants.length === 1 && first.displayName)
      typingSubtitle = textFor(
        language,
        `${first.displayName} 正在输入…`,
        `${first.displayName} is typing…`,
      );
    else
      typingSubtitle = textFor(
        language,
        `${typingParticipants.length} 位成员正在输入…`,
        `${typingParticipants.length} group members typing…`,
      );
  }
  const isSelectedMessageMine = Boolean(messageMenuPosition?.isMine);
  const bottomScrollFrame = useRef<number | null>(null);
  const initialRevealFrame = useRef<number | null>(null);
  const animateBottomScroll = useRef(false);
  const hasMeasuredLatest = useCallback(() => {
    const cell = measuredLatest.current;
    return (
      cell?.placement === latestPlacement &&
      cell.key === lastTimelineKey.current &&
      bottomOffset(cell.bottom) !== null
    );
  }, [bottomOffset, latestPlacement]);
  const revealInitialTimeline = useCallback(() => {
    if (
      !isCurrentLatestPlacement() ||
      !initialTimelineHidden.current ||
      !hasMeasuredLatest()
    )
      return;
    if (initialRevealFrame.current !== null)
      cancelAnimationFrame(initialRevealFrame.current);
    initialRevealFrame.current = null;
    setPlacedLatest(latestPlacement);
  }, [hasMeasuredLatest, isCurrentLatestPlacement, latestPlacement]);
  useLayoutEffect(
    () => () => {
      if (bottomScrollFrame.current !== null)
        cancelAnimationFrame(bottomScrollFrame.current);
      if (initialRevealFrame.current !== null)
        cancelAnimationFrame(initialRevealFrame.current);
      bottomScrollFrame.current = null;
      initialRevealFrame.current = null;
      animateBottomScroll.current = false;
    },
    [listScope],
  );
  const scrollToBottom = useCallback(
    (animated: boolean) => {
      animateBottomScroll.current ||= animated;
      if (bottomScrollFrame.current !== null) return;
      const frame = requestAnimationFrame(() => {
        if (bottomScrollFrame.current !== frame || !isCurrentLatestPlacement())
          return;
        const shouldAnimate = animateBottomScroll.current;
        bottomScrollFrame.current = null;
        animateBottomScroll.current = false;
        const positioning = initialTimelineHidden.current;
        if (
          isRestoringHistoryAnchor() ||
          (!positioning &&
            (interactionBlockedRef.current ||
              (!shouldFollow() && liveScrollIntent.current !== listScope)))
        ) {
          return;
        }
        const offset = bottomOffset();
        const list = listRef.current;
        if (offset === null || !list) return;
        list.scrollToOffset({
          animated: !positioning && shouldAnimate,
          offset,
        });
        if (!positioning || !hasMeasuredLatest()) return;
        if (offset <= 1) {
          revealInitialTimeline();
        } else {
          // An unchanged offset need not emit onScroll. Allow the native
          // command to apply before revealing at the measured position.
          if (initialRevealFrame.current !== null)
            cancelAnimationFrame(initialRevealFrame.current);
          initialRevealFrame.current = requestAnimationFrame(() => {
            if (!isCurrentLatestPlacement()) return;
            initialRevealFrame.current = requestAnimationFrame(() => {
              initialRevealFrame.current = null;
              if (bottomOffset() === offset) revealInitialTimeline();
            });
          });
        }
      });
      bottomScrollFrame.current = frame;
    },
    [
      bottomOffset,
      hasMeasuredLatest,
      isCurrentLatestPlacement,
      isRestoringHistoryAnchor,
      listScope,
      revealInitialTimeline,
      shouldFollow,
    ],
  );
  const recordVisibleHistoryCell = useCallback<typeof recordHistoryCell>(
    (key, event) => {
      if (!isCurrentLatestPlacement()) return;
      recordHistoryCell(key, event);
      if (key === mentionMessageKey) focusMeasuredMention();
      if (initialTimelineHidden.current && key === lastTimelineKey.current) {
        // FlatList reports a temporary content end while the last cell is
        // outside its virtualized render window.
        const { y, height } = event.nativeEvent.layout;
        measuredLatest.current = {
          placement: latestPlacement,
          key,
          bottom: y + height,
        };
        scrollToBottom(false);
      }
    },
    [
      focusMeasuredMention,
      isCurrentLatestPlacement,
      latestPlacement,
      mentionMessageKey,
      recordHistoryCell,
      scrollToBottom,
    ],
  );
  const closeMessageMenu = useCallback(() => {
    menuAnchor.current = null;
    menuMeasurement.current += 1;
    if (menuFrameTask.current !== null) {
      cancelAnimationFrame(menuFrameTask.current);
      menuFrameTask.current = null;
    }
    setMenuAttachmentId(undefined);
    setSelectedMessage(null);
    setMessageMenuPosition(null);
  }, []);
  useLayoutEffect(() => {
    closeMessageMenu();
    return () => {
      menuAnchor.current = null;
      menuMeasurement.current += 1;
      if (menuFrameTask.current !== null)
        cancelAnimationFrame(menuFrameTask.current);
      menuFrameTask.current = null;
    };
  }, [closeMessageMenu, menuScope]);
  useEffect(() => {
    if (
      selectedMessage &&
      (isReplyDeleted(selectedMessage.id, selectedMessage.historyRevision) ||
        recalledHistoryMessageIds.has(selectedMessage.id))
    ) {
      closeMessageMenu();
    }
  }, [
    closeMessageMenu,
    isReplyDeleted,
    recalledHistoryMessageIds,
    selectedMessage,
  ]);
  const returnToLive = history.returnToLive;
  const returnToLatest = useCallback(() => {
    historyFocusRequest.current += 1;
    historyAnchor.cancel();
    setHistoryFocus(undefined);
    returnToLive();
    setNearLatest(true);
    follow();
    scrollToBottom(false);
  }, [follow, historyAnchor, returnToLive, scrollToBottom]);
  const openLatest = () => {
    returnToLatest();
    if (openUnreadMention) onUnreadMentionReturnToLatest?.();
  };
  useEffect(() => {
    if (!historyTarget || historyIndex >= 0) return;
    onActionError(
      textFor(
        language,
        '这条消息已不可用。',
        'This message is no longer available.',
      ),
    );
    if (searchWindow) returnToLatest();
    else setHistoryFocus(undefined);
  }, [
    historyIndex,
    historyTarget,
    language,
    onActionError,
    returnToLatest,
    searchWindow,
  ]);
  const closeChatRef = useRef(closeChat);
  closeChatRef.current =
    (searchWindow || historyFocus?.scope === historyScope) && !openUnreadMention
      ? returnToLatest
      : requestCloseChat;
  const {
    gesture: backGesture,
    style: chatSwipeStyle,
    reset: resetChatSwipe,
  } = useChatBackGesture({
    enabled:
      routeFocused &&
      !albumPickerOpen &&
      !comicPanel &&
      !referencePreview &&
      !deleteSelection &&
      !groupPin.intent &&
      openChatPages === 0 &&
      !isChatInteractionBlocked,
    reduceMotion,
    scope: chatScope,
    width: windowSize.width,
    returnsInPlace: () =>
      Boolean(searchWindow) ||
      historyFocus?.scope === historyScope ||
      directPhotoSending.current === chatScope ||
      currentVoiceStatus === 'ready' ||
      currentVoiceStatus === 'failed' ||
      currentVoiceStatus === 'uploading',
    onBack: () => closeChatRef.current(),
  });
  const composerHandle = useRef<ChatComposerHandle>(null);
  const canOpenCallOptions =
    routeFocused &&
    showVoiceCallEntry &&
    !voiceCallOpen &&
    thread.kind === 'direct' &&
    Boolean(thread.peerUserId) &&
    !thread.agentId &&
    !thread.groupId;
  useEffect(() => {
    if (!canOpenCallOptions || callOptionsScope !== chatScope)
      setCallOptionsScope(undefined);
  }, [canOpenCallOptions, callOptionsScope, chatScope]);

  const closeMessageActionLayer = useCallback(() => {
    if (selection) closeSelection();
    else if (selectedMessage) closeMessageMenu();
    else return false;
    return true;
  }, [closeMessageMenu, closeSelection, selectedMessage, selection]);
  const backFromChat = () => {
    if (requestCloseSheet?.() || deleteSelection) return;
    if (referencePreview) closeReferencePreview();
    else if (comicPanel) closeComicPanel();
    else if (!closeMessageActionLayer()) closeChatRef.current();
  };
  useEffect(() => {
    if (
      Platform.OS !== 'android' ||
      !routeFocused ||
      albumPickerOpen ||
      comicPanel ||
      referencePreview
    )
      return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (requestCloseSheet?.()) return true;
        if (assist.isActive) return false;
        if (
          !closeMessageActionLayer() &&
          !composerHandle.current?.dismissPanel()
        )
          closeChatRef.current();
        return true;
      },
    );
    return () => subscription.remove();
  }, [
    albumPickerOpen,
    assist.isActive,
    closeMessageActionLayer,
    comicPanel,
    referencePreview,
    requestCloseSheet,
    routeFocused,
  ]);
  const positionMessageMenu = () => {
    const anchor = menuAnchor.current;
    const area = messageAreaRef.current;
    if (!anchor || !area || anchor.scope !== menuScope) return;
    const revision = ++menuMeasurement.current;
    const current = () =>
      menuAnchor.current === anchor &&
      menuMeasurement.current === revision &&
      messageAreaRef.current === area &&
      isCurrentMenuScope() &&
      chatScopeActive.current &&
      chatScopeRef.current === chatScope;
    const position = (message: MessageMenuFrame | null) => {
      if (!current()) return;
      if (!message) {
        closeMessageMenu();
        return;
      }
      area.measureInWindow((x, y, width, height) => {
        if (!current() || width <= 0 || height <= 0) return;
        if (message.y + message.height <= y || message.y >= y + height) {
          closeMessageMenu();
          return;
        }
        const point = {
          x: message.x + anchor.point.x * message.width,
          y: message.y + anchor.point.y * message.height,
        };
        setMessageMenuPosition(
          messageMenuGeometry(
            point,
            anchor.isMine,
            message,
            { x, y, width, height },
            windowSize.fontScale,
          ),
        );
        setMenuAttachmentId(anchor.attachmentId);
        setSelectedMessage(anchor.item);
      });
    };
    if (anchor.measureSource) anchor.measureSource(position);
    else position(anchor.frame);
  };
  const positionMenuRef = useRef(positionMessageMenu);
  positionMenuRef.current = positionMessageMenu;
  const repositionMessageMenu = useCallback(() => {
    if (!menuAnchor.current || menuFrameTask.current !== null) return;
    menuFrameTask.current = requestAnimationFrame(() => {
      menuFrameTask.current = null;
      positionMenuRef.current();
    });
  }, []);
  useEffect(repositionMessageMenu, [
    repositionMessageMenu,
    windowSize.fontScale,
  ]);
  const openMessageMenu = (
    item: ChatMessage,
    isMine: boolean,
    point: AIAssistPoint,
    messageFrame: MessageMenuFrame,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
  ) => {
    if (
      !menuScope ||
      !isCurrentMenuScope() ||
      messageFrame.width <= 0 ||
      messageFrame.height <= 0
    )
      return;
    const fraction = (value: number) => Math.max(0, Math.min(1, value));
    menuAnchor.current = {
      scope: menuScope,
      point: {
        x: fraction((point.x - messageFrame.x) / messageFrame.width),
        y: fraction((point.y - messageFrame.y) / messageFrame.height),
      },
      frame: messageFrame,
      item,
      attachmentId,
      measureSource,
      isMine,
    };
    positionMessageMenu();
  };
  const showAnnouncementBanner = Boolean(
    announcementGroupId &&
      onOpenGroupAnnouncement &&
      thread.groupAnnouncementUnread &&
      !selection &&
      !openUnreadMention,
  );
  const showPinBanner =
    !selection &&
    !openUnreadMention &&
    Boolean(
      groupPin.pin || groupPin.hiddenClearAvailable || groupPin.readFailed,
    );
  const pairGroupBanners = showAnnouncementBanner && showPinBanner;
  const selectedTextAction = selectedMessage
    ? messageText.availableAction(selectedMessage)
    : undefined;
  const selectedPinAction = selectedMessage
    ? groupPin.messageAction(selectedMessage)
    : undefined;
  const selectedTextOutput = selectedMessage
    ? messageText.outputFor(selectedMessage)
    : undefined;
  const canRecallSelectedMessage = (() => {
    if (
      !selectedMessage ||
      !isSelectedMessageMine ||
      selectedMessage.id.startsWith('local-') ||
      !selectedMessage.createdAt
    ) {
      return false;
    }
    const createdAt = Date.parse(selectedMessage.createdAt);
    return !Number.isNaN(createdAt) && Date.now() - createdAt <= recallWindowMs;
  })();
  const visibleMessageMenu =
    menuScope &&
    selectedMessage &&
    !isReplyDeleted(selectedMessage.id, selectedMessage.historyRevision) &&
    !recalledHistoryMessageIds.has(selectedMessage.id)
      ? messageMenuPosition
      : null;
  const moderatedRecall = useGroupModeratedRecall({
    scope: historyScope,
    groupId:
      groupModeratedRecallEnabled &&
      receiptActive &&
      !thread.agentId &&
      thread.kind === 'group' &&
      !hasLeftGroup
        ? thread.groupId ?? undefined
        : undefined,
    token,
    revision: thread.groupManagementRevision,
    actorRole: thread.groupRole,
    currentUserId,
    language,
    getCurrentMessage: id => {
      const message = history.visibleMessages.find(item => item.id === id);
      return message &&
        !isReplyDeleted(id, message.historyRevision) &&
        !isReplyRecalled(id)
        ? message
        : undefined;
    },
    onRecall: onRecallMessage,
    onError: onActionError,
  });
  const restoreWorkspaceContext = (context: WorkspaceDiscussionContext) => {
    if (contextRefs.length || replyTarget) {
      onActionError(
        textFor(
          language,
          '请先移除其他素材或取消回复，再讨论原任务。',
          'Remove other references or the reply before discussing this task.',
        ),
      );
      return;
    }
    draftEdited.current = true;
    continuingClarification.current = false;
    contextReset.current = false;
    contextGeneration.current += 1;
    setContextResetNotice(false);
    setWorkspaceContext(context);
  };
  const canSelectAlbumOperationSource = () => {
    if (
      !canRequestAlbumChanges ||
      !receiptActive ||
      !chatScopeActive.current ||
      chatScopeRef.current !== chatScope ||
      submitting.current ||
      mediaPicker.current?.scope === chatScope ||
      isChatInteractionBlocked
    )
      return false;
    if (
      workspaceContext ||
      contextRefsRef.current.some(
        ref => ref.kind !== 'station-album' && ref.kind !== 'station-photo',
      )
    ) {
      onActionError(
        textFor(
          language,
          '请先移除其他引用，再选择小站相册或照片。',
          'Remove other references before choosing a Station album or photo.',
        ),
      );
      return false;
    }
    return true;
  };
  const selectAlbumOperationSource = (reference: AIContextReference) => {
    if (!canSelectAlbumOperationSource()) return;
    const previous = contextRefsRef.current;
    const matching = previous.find(
      item => item.kind === reference.kind && item.id === reference.id,
    );
    const remaining = previous.filter(item => item.kind !== reference.kind);
    if (
      continuingClarification.current &&
      previous.some(item => item.kind === reference.kind) &&
      !matching
    ) {
      continuingClarification.current = false;
      contextReset.current = true;
      contextGeneration.current += 1;
      handledClarification.current = clarification?.messageId || null;
      setAssistSource(undefined);
      setContextResetNotice(true);
    }
    draftEdited.current = true;
    contextRefsRef.current = [
      ...remaining,
      {
        ...reference,
        ...(reference.title
          ? { title: albumChangeReferenceTitle(reference.title) }
          : {}),
        ...(matching?.version ? { version: matching.version } : {}),
      },
    ];
    prepareLayoutChange();
    setContextRefs(contextRefsRef.current);
    closeAlbumOperationPicker();
  };
  const openAlbumOperationPicker = (
    kind: 'station-album' | 'station-photo',
  ) => {
    if (!routeFocused || !canSelectAlbumOperationSource()) return;
    Keyboard.dismiss();
    setAlbumPicker({ scope: chatScope, kind });
  };
  const renderMessage = ({
    item,
    index,
  }: {
    item: ChatTimelineItem;
    index: number;
  }) => {
    if (item.kind === 'contribution')
      return (
        <WorkspaceContributionCard
          contribution={item.contribution}
          agents={agents}
          token={token}
          palette={messagePalette}
          language={language}
          agentId={thread.agentId || undefined}
          onDiscuss={restoreWorkspaceContext}
          onOpenWorkspace={onOpenWorkspace}
        />
      );
    const timelineMessage = item.message;
    const previous = timeline[index - 1];
    const albumChange = canReadAlbumChanges
      ? albumChangePreviewReference(timelineMessage, thread.id)
      : null;
    const albumChangeCard =
      albumChange && token ? (
        <AlbumChangeMessageCard
          key={`${chatScope}:${timelineMessage.id}:${albumChange.id}`}
          token={token}
          threadId={thread.id}
          messageId={timelineMessage.id}
          previewId={albumChange.id}
          active={
            receiptActive &&
            !albumPickerOpen &&
            readForeground &&
            visibleMessages.includes(timelineMessage.id)
          }
          blocked={isSending || isChatInteractionBlocked}
          palette={messagePalette}
          language={language}
          onApplied={onAlbumChangeApplied}
        />
      ) : null;
    const reference = isComic
      ? contentPreviewReference(timelineMessage, thread.id, thread.agentId)
      : null;
    const entry = reference ? previews.entries[reference.id] : undefined;
    const contentPreviewCard =
      reference && token ? (
        <ContentPreviewMessageCard
          key={`${chatScope}:${timelineMessage.id}:${reference.id}`}
          token={token}
          palette={messagePalette}
          language={language}
          viewerActive={routeFocused}
          {...entry}
          busy={Boolean(entry?.busy) || isSending}
          loading={!entry || entry.loading}
          onConfirm={() => {
            if (submitting.current) return;
            previews.confirm(reference.id).catch(onActionError);
          }}
          onReject={() => {
            if (submitting.current) return;
            previews.reject(reference.id).catch(onActionError);
          }}
          onRefresh={() => {
            previews.refresh(reference.id).catch(onActionError);
          }}
          onOpen={restoreFocus => {
            if (entry?.preview)
              openComicPanel({
                scope: chatScope,
                kind: 'detail',
                restoreFocus,
                preview: entry.preview,
                ...(entry.preview.kind === 'comic' && entry.preview.result
                  ? { comicId: entry.preview.result.comicDiaryId }
                  : {}),
              });
          }}
          onOpenSource={(mediaAssetId, restoreFocus) => {
            openContextReference(
              {
                kind: 'station-photo',
                id: mediaAssetId,
                title: textFor(language, '参考图片', 'Reference image'),
              },
              restoreFocus,
            ).catch(() => undefined);
          }}
          onSelectContext={() => {
            if (submitting.current || !entry?.preview) return;
            if (!['pending', 'confirmed'].includes(entry.preview.status))
              return;
            draftEdited.current = true;
            contextGeneration.current += 1;
            setContentContext({
              id: entry.preview.id,
              revision: entry.preview.revision,
            });
            setContentContextTitle(entry.preview.snapshot.title);
            setReplyTarget(null);
            setWorkspaceContext(undefined);
            contextReset.current = false;
            setContextResetNotice(false);
            setContextRefs(
              entry.preview.sources.flatMap(source =>
                source.type === 'station-photo' ||
                source.type === 'station-diary' ||
                source.type === 'chat-message'
                  ? [
                      {
                        kind: source.type,
                        id: source.id,
                        title: source.title,
                      } as AIContextReference,
                    ]
                  : [],
              ),
            );
          }}
          onSaveImage={async (_frameIndex, mediaAssetId) => {
            await saveComicImageToLibrary({ token, mediaAssetId });
          }}
        />
      ) : undefined;
    const textAction = messageText.availableAction(timelineMessage);
    const textOutput = messageText.outputFor(timelineMessage);
    const bubble = (
      <ChatMessageItem
        chatImageAIEnabled={chatImageAIEnabled}
        token={token}
        reduceMotion={reduceMotion}
        item={timelineMessage}
        focused={historyTarget?.messageId === timelineMessage.id}
        messageEnhancement={
          textAction && textOutput ? (
            <ChatMessageTextResult
              action={textAction}
              output={textOutput}
              translation={messageText.translationFor(timelineMessage)}
              language={language}
              palette={messagePalette}
              onRetry={() => {
                messageText.toggle(timelineMessage);
              }}
              onTranslateTranscript={
                messageText.canTranslateTranscript(timelineMessage)
                  ? () => {
                      messageText.translateTranscript(timelineMessage);
                    }
                  : undefined
              }
              onTranscribeAgain={() => {
                messageText.retranscribe(timelineMessage);
              }}
            />
          ) : undefined
        }
        deliveryStatus={deliveryReceipts.statuses[timelineMessage.id]}
        groupReceipt={groupReceipts.receipts[timelineMessage.id]}
        previousMessage={previous?.kind === 'message' ? previous.message : null}
        palette={messagePalette}
        language={language}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        currentUserAvatarConfig={currentUserAvatarConfig}
        thread={thread}
        agents={agents}
        isDarkPalette={isDarkPalette}
        renderUserAvatar={renderUserAvatar}
        onOpenMessageMenu={openMessageMenu}
        onOpenMergedForward={onOpenMergedForward}
        onOpenReplyMessage={
          canSearchHistory && !openUnreadMention
            ? id => {
                Keyboard.dismiss();
                openHistoryMessage({ id, historyRevision }, 'quote');
              }
            : undefined
        }
        isReplySourceDeleted={isPinTargetUnavailable}
        attachmentAction={
          attachmentAction?.messageId === timelineMessage.id
            ? attachmentAction.action
            : undefined
        }
        onOpenConversationImage={
          canBrowseConversationImages &&
          !selection &&
          timelineMessage.senderType !== 'agent'
            ? (photo, images) => {
                Keyboard.dismiss();
                setConversationImages({
                  scope: historyScope,
                  messageId: timelineMessage.id,
                  attachmentId: photo.id,
                  attachment: photo,
                  images,
                });
              }
            : undefined
        }
        onAttachmentActionConsumed={consumeAttachmentAction}
        onActionMessage={onActionError}
        onOpenContextReference={openContextReference}
        albumResultPreviewActive={routeFocused}
        onConfirmUIPreferences={onConfirmUIPreferences}
        contentPreviewCard={contentPreviewCard || albumChangeCard}
        onSelectAlbumResultPhoto={
          canRequestAlbumChanges && receiptActive && !isChatInteractionBlocked
            ? resultPhoto => selectAlbumOperationSource(resultPhoto)
            : undefined
        }
        onOpenAgentAccess={openAgentAccess}
        onOpenWorkspace={onOpenWorkspace}
        onRestoreWorkspaceContext={restoreWorkspaceContext}
        onEditWorkspaceDiscussion={message => {
          const context = message.metadata?.workspaceContext;
          if (!context || draft.trim() || contextRefs.length || replyTarget) {
            onActionError(
              textFor(
                language,
                '请先处理当前输入，再重新编辑这条讨论。',
                'Finish the current draft before editing this discussion.',
              ),
            );
            return;
          }
          draftEdited.current = true;
          continuingClarification.current = false;
          contextReset.current = false;
          contextGeneration.current += 1;
          setContextResetNotice(false);
          setWorkspaceContext(context);
          setDraft(message.content);
        }}
        onEditAgentMessage={message => {
          if (
            draft.trim() ||
            contextRefs.length ||
            replyTarget ||
            workspaceContext ||
            contentContext
          ) {
            onActionError(
              textFor(
                language,
                '请先处理当前输入，再编辑这条消息。',
                'Finish the current draft before editing this message.',
              ),
            );
            return;
          }
          draftEdited.current = true;
          continuingClarification.current = false;
          contextReset.current = true;
          contextGeneration.current += 1;
          setContextResetNotice(true);
          setAssistSource(undefined);
          setDraft(message.content);
        }}
        onEditFailedMention={
          mentionContext
            ? message => {
                if (draft.length || replyTarget || submitting.current) {
                  onActionError(
                    textFor(
                      language,
                      '请先处理当前草稿，再编辑失败消息。',
                      'Finish the current draft before editing the failed message.',
                    ),
                  );
                  return;
                }
                draftEdited.current = true;
                setComposerDraft({ text: message.content, mentions: [] });
              }
            : undefined
        }
        onRetrySend={message => {
          if (hasLeftGroup || groupMuteBlockReason) {
            onActionError(groupMuteBlockReason ?? groupCannotSend);
            return;
          }
          if (
            message.localStatus !== 'failed' ||
            isReplyDeleted(message.id, message.historyRevision) ||
            submitting.current ||
            mediaPicker.current?.scope === chatScope ||
            chatVoice.isBusy()
          ) {
            return;
          }
          const warning = contextWarning(message.metadata?.contextRefs || []);
          if (warning) {
            onActionError(warning);
            openAgentAccess?.();
            return;
          }
          const replyToMessageId = message.metadata?.replyTo;
          const replyId =
            replyToMessageId &&
            typeof replyToMessageId === 'object' &&
            'messageId' in replyToMessageId &&
            typeof replyToMessageId.messageId === 'string'
              ? replyToMessageId.messageId
              : null;
          const retryScope = chatScopeRef.current;
          const attempt = ++sendAttempt.current;
          submitting.current = true;
          setIsSending(true);
          Promise.resolve()
            .then(() =>
              onSend(
                message.content,
                message.id,
                replyId,
                message.metadata?.contextRefs || [],
                message.metadata?.assistSource,
                message.metadata?.butlerContextReset === true
                  ? true
                  : undefined,
                message.metadata?.workspaceContext,
                message.metadata?.agentContextReset === true ? true : undefined,
                message.metadata?.contentPreviewContext,
                message.metadata?.attachmentIds,
                message.metadata?.sticker?.id,
                ...(message.metadata?.groupMentions?.length
                  ? [message.metadata.groupMentions]
                  : []),
              ),
            )
            .then(result => {
              if (chatScopeRef.current !== retryScope) return;
              if (result === true)
                chatAttachments
                  .removeMany(
                    chatAttachments.items
                      .filter(attachmentItem =>
                        message.metadata?.attachmentIds?.includes(
                          attachmentItem.id || '',
                        ),
                      )
                      .map(attachmentItem => attachmentItem.clientKey),
                  )
                  .catch(() => undefined);
            })
            .catch(() => undefined)
            .finally(() => {
              if (
                chatScopeRef.current !== retryScope ||
                sendAttempt.current !== attempt
              )
                return;
              submitting.current = false;
              setIsSending(false);
            });
        }}
      />
    );
    if (!selection) return bubble;
    return (
      <SelectableChatMessage
        checked={selectedIds.has(timelineMessage.id)}
        disabled={!selectableIds.has(timelineMessage.id)}
        id={timelineMessage.id}
        label={`${timelineMessage.senderName}：${forwardMessageLabel(
          timelineMessage,
          language,
        )}`}
        onPress={() => toggleSelection(timelineMessage.id)}
        palette={messagePalette}
      >
        {bubble}
      </SelectableChatMessage>
    );
  };

  useEffect(() => {
    if (assist.isActive) {
      closeMessageMenu();
      resetChatSwipe();
    }
  }, [assist.isActive, closeMessageMenu, resetChatSwipe]);

  useEffect(() => {
    focusContribution();
  }, [focusContribution]);

  const previousScroll = useRef({
    scope: '',
    messages: 0,
    lastKey: '',
    waitingForInitialButlerTimeline: false,
  });
  useEffect(() => {
    const scope = listScope;
    const initial = previousScroll.current.scope !== scope;
    const lastKey = timeline.at(-1)?.key || '';
    const newMessages =
      !initial &&
      thread.messages.length > previousScroll.current.messages &&
      (!onLoadHistory || lastKey !== previousScroll.current.lastKey);
    const newTail =
      !initial &&
      lastKey !== previousScroll.current.lastKey &&
      Boolean(lastKey) &&
      (!previousScroll.current.lastKey ||
        timeline.some(item => item.key === previousScroll.current.lastKey));
    const waitingForInitialButlerTimeline = initial
      ? butlerTimelineLoading
      : previousScroll.current.waitingForInitialButlerTimeline;
    const initialButlerTimelineReady =
      waitingForInitialButlerTimeline &&
      !butlerTimelineLoading &&
      Boolean(lastKey);
    previousScroll.current = {
      scope,
      messages: thread.messages.length,
      lastKey,
      waitingForInitialButlerTimeline:
        waitingForInitialButlerTimeline && !initialButlerTimelineReady,
    };
    if (
      butlerTimelineLoading ||
      searchWindow ||
      (workspaceContribution && initial)
    )
      return;
    if (initialButlerTimelineReady && listRef.current && !historyTarget) {
      // Keep following through the first measurement of the populated list.
      liveScrollIntent.current = scope;
      scrollToBottom(false);
      return;
    }
    if (initial && onLoadHistory) liveScrollIntent.current = scope;
    if (!initial && ((!newMessages && !newTail) || !shouldFollow())) return;
    scrollToBottom(false);
    if (
      contributionAgentId === 'miaoxun-butler' ||
      (initial && trackInitialLatest)
    )
      return;
    const afterPaint = setTimeout(() => {
      scrollToBottom(false);
    }, 80);
    return () => clearTimeout(afterPaint);
  }, [
    scrollToBottom,
    butlerTimelineLoading,
    contributionAgentId,
    historyTarget,
    listScope,
    onLoadHistory,
    searchWindow,
    thread.messages.length,
    timeline,
    workspaceContribution,
    contributions.historyLoaded,
    shouldFollow,
    trackInitialLatest,
  ]);

  useEffect(() => {
    sendAttempt.current += 1;
    submitting.current = false;
    directPhotoSending.current = undefined;
    mediaDraft.current = null;
    setIsSending(false);
    setComposerDraft({ text: '', mentions: [] });
    setContextRefs([]);
    setAssistSource(undefined);
    setWorkspaceContext(undefined);
    setContentContext(undefined);
    setContentContextTitle(undefined);
    setRequestedComicPanel(undefined);
    setReplyTarget(null);
    setMessageSelection(undefined);
    setForwardSelection(undefined);
    setDeleteSelection(undefined);
    contextReset.current = false;
    contextGeneration.current += 1;
    setContextResetNotice(false);
  }, [token, currentUserId, thread.id]);

  useEffect(() => {
    setVisibleMessages(thread.messages.slice(-12).map(message => message.id));
  }, [token, currentUserId, thread.id, thread.messages]);

  useEffect(() => {
    if (
      !initialDraft &&
      !initialContextRefs?.length &&
      !initialAssistSource &&
      !initialReplyId &&
      !initialContextReset &&
      !initialWorkspaceContext &&
      !initialContentPreviewContext
    ) {
      return;
    }
    const restoredReply =
      (initialReplyId &&
        thread.messages.find(message => message.id === initialReplyId)) ||
      (initialReplyTarget?.threadId === thread.id ? initialReplyTarget : null);
    const availableReply =
      restoredReply &&
      !initialWorkspaceContext &&
      !isReplyDeleted(restoredReply.id, restoredReply.historyRevision) &&
      !restoredReply.recalledAt &&
      !isReplyRecalled(restoredReply.id)
        ? restoredReply
        : null;
    draftEdited.current = Boolean(
      initialDraft?.trim() ||
        initialContextRefs?.length ||
        availableReply ||
        initialContextReset ||
        initialWorkspaceContext,
    );
    contextReset.current =
      !initialWorkspaceContext && initialContextReset === true;
    contextGeneration.current += 1;
    if (contextReset.current)
      handledClarification.current = clarification?.messageId || null;
    setContextResetNotice(
      !initialWorkspaceContext && initialContextReset === true,
    );
    continuingClarification.current = Boolean(
      !initialWorkspaceContext &&
        clarification &&
        initialContextRefs?.length === clarification.references.length &&
        initialContextRefs.every((reference, index) => {
          const original = clarification.references[index];
          return (
            reference.kind === original.kind &&
            reference.id === original.id &&
            reference.version === original.version
          );
        }),
    );
    setComposerDraft({
      text: initialDraft || '',
      mentions: initialGroupMentions || [],
    });
    setContextRefs(initialWorkspaceContext ? [] : initialContextRefs || []);
    setWorkspaceContext(initialWorkspaceContext);
    setContentContext(initialContentPreviewContext);
    setAssistSource(initialAssistSource);
    setReplyTarget(
      availableReply
        ? {
            ...availableReply,
            content: displayText(
              language,
              agentReplyPresentation(availableReply, thread.agentId, language),
            ),
          }
        : null,
    );
    onInitialDraftConsumed?.();
  }, [
    clarification,
    initialContextRefs,
    initialDraft,
    initialGroupMentions,
    initialAssistSource,
    initialReplyId,
    initialReplyTarget,
    initialContextReset,
    initialWorkspaceContext,
    initialContentPreviewContext,
    onInitialDraftConsumed,
    isReplyDeleted,
    isReplyRecalled,
    thread.messages,
    thread.id,
    thread.agentId,
    language,
  ]);

  useEffect(() => {
    if (workspaceContext || initialWorkspaceContext || contextReset.current)
      return;
    if (!clarification) {
      if (continuingClarification.current && !draftEdited.current) {
        setContextRefs([]);
        setAssistSource(undefined);
        continuingClarification.current = false;
        contextReset.current = false;
      }
      return;
    }
    if (handledClarification.current === clarification.messageId) return;
    handledClarification.current = clarification.messageId;
    if (draftEdited.current) return;
    setContextRefs(clarification.references);
    setAssistSource(clarification.source);
    continuingClarification.current = true;
    contextReset.current = false;
    setContextResetNotice(false);
  }, [
    clarification,
    contextResetNotice,
    initialWorkspaceContext,
    workspaceContext,
  ]);

  const { surfaceStyle: keyboardSurfaceStyle } = useChatKeyboard({
    safeAreaBottom: safeAreaInsets.bottom,
    reduceMotion,
    onWillResize: prepareLayoutChange,
  });

  const send = (
    stickerId?: string,
    submittedText = draft,
    confirmedBroadcast = false,
  ) => {
    if (
      !chatScopeActive.current ||
      chatScopeRef.current !== chatScope ||
      mediaPicker.current?.scope === chatScope ||
      attachmentReviewScopeRef.current === chatScope ||
      selection
    ) {
      return;
    }
    if (hasLeftGroup || groupMuteBlockReason) {
      onActionError(groupMuteBlockReason ?? groupCannotSend);
      return;
    }
    if (
      replyTarget &&
      (isReplyDeleted(replyTarget.id, replyTarget.historyRevision) ||
        isReplyRecalled(replyTarget.id))
    ) {
      // A native Send event can reach the previous render before the composer
      // re-renders. Preserve what the user intended to submit.
      setReplyTarget(null);
      setDraft(submittedText);
      onActionError(
        isReplyRecalled(replyTarget.id)
          ? textFor(
              language,
              '引用的消息已撤回，已保留输入内容。',
              'The quoted message was recalled. Your draft was kept.',
            )
          : textFor(
              language,
              '引用的消息已删除，已保留输入内容。',
              'The quoted message was deleted. Your draft was kept.',
            ),
      );
      return;
    }
    const content = submittedText.trim();
    const mentions =
      thread.kind === 'group' && !stickerId
        ? groupMentionsForSend(draft, submittedText, draftMentions)
        : undefined;
    if (
      !confirmedBroadcast &&
      mentions?.some(mention => mention.userId === 'all')
    ) {
      confirmMentionEveryone(() => send(stickerId, submittedText, true));
      return;
    }
    if (stickerId) {
      if (!ordinaryAttachmentTarget || thread.agentId || hasLeftGroup) {
        onActionError(
          textFor(
            language,
            '当前会话不能发送自定义表情。',
            'Custom stickers are unavailable in this conversation.',
          ),
        );
        return;
      }
      if (
        content ||
        contextRefs.length ||
        assistSource ||
        contextReset.current ||
        replyTarget ||
        workspaceContext ||
        contentContext
      ) {
        onActionError(
          textFor(
            language,
            '自定义表情不能与文字、附件或其他上下文混用。',
            'Custom stickers cannot be combined with text, attachments, or context.',
          ),
        );
        return;
      }
    }
    if (
      (!stickerId && !content) ||
      submitting.current ||
      chatVoice.isBusy() ||
      contextAccessWarning
    ) {
      return;
    }
    stopTyping();
    submitting.current = true;
    Keyboard.dismiss();
    const attempt = ++sendAttempt.current;
    historyAnchor.cancel();
    follow();
    scrollToBottom(true);
    setDraft('');
    const selectedReferences = contextRefsRef.current;
    const selectedSource = assistSource;
    const selectedWorkspace = workspaceContext;
    const selectedPreview = contentContext;
    const submittedReset = contextReset.current;
    const submittedGeneration = contextGeneration.current;
    const submittedScope = chatScopeRef.current;
    draftEdited.current = false;
    continuingClarification.current = false;
    contextRefsRef.current = [];
    setContextRefs(contextRefsRef.current);
    setAssistSource(undefined);
    setIsSending(true);
    const targetId = replyTarget?.id || null;
    setReplyTarget(null);
    const submittedButlerReset =
      !selectedPreview && !selectedWorkspace && submittedReset && !professional
        ? true
        : undefined;
    const submittedAgentReset =
      !selectedPreview && !selectedWorkspace && submittedReset && professional
        ? true
        : undefined;
    const submittedWorkspaceContext =
      !selectedPreview && !submittedReset ? selectedWorkspace : undefined;
    Promise.resolve(
      onSend(
        content,
        undefined,
        targetId,
        selectedReferences,
        selectedSource,
        submittedButlerReset,
        submittedWorkspaceContext,
        submittedAgentReset,
        selectedPreview,
        undefined,
        stickerId,
        ...(mentions ? [mentions] : []),
      ),
    )
      .then(result => {
        if (chatScopeRef.current !== submittedScope) return;
        if (
          result === true &&
          selectedPreview &&
          contextGeneration.current === submittedGeneration
        ) {
          setContentContext(undefined);
          setContentContextTitle(undefined);
        }
        if (
          result === true &&
          submittedReset &&
          contextGeneration.current === submittedGeneration
        ) {
          contextReset.current = false;
          setContextResetNotice(false);
        }
        if (result === true)
          Object.keys(previews.entries).forEach(id => {
            previews.refresh(id).catch(onActionError);
          });
        return tasks.refresh();
      })
      .catch(error => {
        if (
          chatScopeRef.current === submittedScope &&
          sendAttempt.current === attempt
        )
          onActionError(
            error instanceof Error ? error.message : '消息发送失败',
          );
      })
      .finally(() => {
        if (
          chatScopeRef.current !== submittedScope ||
          sendAttempt.current !== attempt
        )
          return;
        submitting.current = false;
        setIsSending(false);
      });
  };

  const uploadCustomSticker = useCallback(async () => {
    if (!token || !ordinaryAttachmentTarget || hasLeftGroup) return;
    const origin = chatScope;
    const epoch = ++pickerEpoch.current;
    const scopeIsCurrent = () =>
      chatScopeActive.current &&
      ordinaryAttachmentsEnabledRef.current &&
      chatScopeRef.current === origin;
    try {
      const picked = await pickStationPhotoFromLibrary();
      if (!scopeIsCurrent() || pickerEpoch.current !== epoch) return;
      if (!picked) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(picked.mimeType))
        throw new Error('仅支持 JPEG、PNG 或 WebP 图片。');
      setCustomStickerState('uploading');
      const sticker = await customStickerApi.upload({
        token,
        uri: picked.uri,
        mimeType: picked.mimeType,
        idempotencyKey: createIdempotencyKey(),
      });
      if (!scopeIsCurrent()) return;
      setCustomStickers(current => [
        sticker,
        ...current.filter(item => item.id !== sticker.id),
      ]);
      setCustomStickerState('idle');
    } catch (error) {
      if (!scopeIsCurrent()) return;
      setCustomStickerState('error');
      onActionError(
        error instanceof Error ? error.message : '自定义表情上传失败，请重试。',
      );
    }
  }, [chatScope, hasLeftGroup, onActionError, ordinaryAttachmentTarget, token]);

  const deleteCustomSticker = useCallback(
    async (stickerId: string) => {
      if (!token) return;
      const origin = chatScope;
      const scopeIsCurrent = () =>
        chatScopeActive.current &&
        ordinaryAttachmentsEnabledRef.current &&
        chatScopeRef.current === origin;
      if (!scopeIsCurrent()) return;
      setCustomStickerDeletingIds(current =>
        current.includes(stickerId) ? current : [...current, stickerId],
      );
      try {
        await customStickerApi.delete(stickerId, token);
        if (!scopeIsCurrent()) return;
        setCustomStickers(current =>
          current.filter(item => item.id !== stickerId),
        );
      } catch (error) {
        if (!scopeIsCurrent()) return;
        onActionError(
          error instanceof Error
            ? error.message
            : '自定义表情删除失败，请重试。',
        );
      } finally {
        if (scopeIsCurrent())
          setCustomStickerDeletingIds(ids =>
            ids.filter(item => item !== stickerId),
          );
      }
    },
    [chatScope, onActionError, token],
  );

  const reportCallMicrophone = useCallback(() => {
    onActionError(textFor(language, ...voiceCallConflictCopy.microphone));
  }, [language, onActionError]);

  const startVoiceMessage = (mode: 'hold' | 'accessible') => {
    if (voiceCallOpen) {
      reportCallMicrophone();
      return;
    }
    if (
      submitting.current ||
      mediaPicker.current?.scope === chatScope ||
      !ordinaryAttachmentsEnabled
    )
      return;
    closeMessageMenu();
    Keyboard.dismiss();
    const voiceScope = chatScopeRef.current;
    const voiceReply = replyTarget;
    chatVoice
      .start(mode, async attachmentId => {
        if (
          chatScopeRef.current !== voiceScope ||
          !ordinaryAttachmentsEnabledRef.current
        )
          return;
        const attempt = ++sendAttempt.current;
        submitting.current = true;
        setIsSending(true);
        setReplyTarget(current =>
          current?.id === voiceReply?.id ? null : current,
        );
        historyAnchor.cancel();
        follow();
        scrollToBottom(true);
        try {
          await onSend(
            chatVoiceMessageContent,
            undefined,
            voiceReply &&
              !isReplyDeleted(voiceReply.id, voiceReply.historyRevision) &&
              !isReplyRecalled(voiceReply.id)
              ? voiceReply.id
              : null,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            [attachmentId],
          );
        } finally {
          if (
            chatScopeRef.current === voiceScope &&
            sendAttempt.current === attempt
          ) {
            submitting.current = false;
            setIsSending(false);
          }
        }
      })
      .catch(() => undefined);
  };

  const startLongSpeech = useCallback(() => {
    if (voiceCallOpen) {
      reportCallMicrophone();
      return;
    }
    Keyboard.dismiss();
    closeMessageMenu();
    startChatSpeech('hold', draft);
  }, [
    closeMessageMenu,
    draft,
    reportCallMicrophone,
    startChatSpeech,
    voiceCallOpen,
  ]);

  const openConversationAssistant = useCallback(() => {
    // This is a local snapshot of the current conversation entry point. A
    // thread id is metadata only; it must not be sent as a chat-message
    // reference because the server reference contract requires a message id.
    const object: AIAssistObjectReference = {
      kind: 'chat-draft',
      id: null,
      title: textFor(language, '当前对话', 'Current conversation'),
      metadata: {
        threadId: thread.id,
        threadTitle: displayText(language, thread.title),
      },
    };
    assist.askButler(object);
  }, [assist, language, thread.id, thread.title]);

  const submitAttachments = async (
    confirmedBroadcast = false,
    directPhotoKeys?: string[],
  ) => {
    if (
      !chatScopeActive.current ||
      chatScopeRef.current !== chatScope ||
      (directPhotoKeys
        ? !directPhotoKeys.length
        : !previewAttachments.length ||
          attachmentReviewScopeRef.current !== chatScope) ||
      attachmentMessage ||
      attachmentSendBlockReason ||
      (!directPhotoKeys &&
        !photoSelection &&
        !locationSelection &&
        contextAccessWarning) ||
      submitting.current ||
      mediaPicker.current?.scope === chatScope ||
      chatVoice.isBusy() ||
      !ordinaryAttachmentsEnabledRef.current
    )
      return;

    const submittedText = locationSelection
      ? textFor(language, '[位置]', '[Location]')
      : directPhotoKeys
      ? ''
      : photoSelection
      ? photoCaption.trim()
      : draft.trim();
    const replyId =
      directPhotoKeys || locationSelection
        ? null
        : photoSelection
        ? photoReplyId ?? null
        : replyTarget?.id ?? null;
    const mentions =
      thread.kind === 'group' &&
      !directPhotoKeys &&
      !photoSelection &&
      !locationSelection
        ? groupMentionsForSend(draft, draft, draftMentions)
        : undefined;
    if (
      !confirmedBroadcast &&
      mentions?.some(mention => mention.userId === 'all')
    ) {
      confirmMentionEveryone(() => submitAttachments(true));
      return;
    }
    const validateReply = () => {
      if (!replyId) return true;
      const recalled = isReplyRecalled(replyId);
      if (
        !recalled &&
        !isReplyDeleted(
          replyId,
          selectedReply?.historyRevision ?? historyRevision,
        )
      )
        return true;
      if (photoSelection) setPhotoReplyId(undefined);
      else
        setReplyTarget(current => (current?.id === replyId ? null : current));
      setAttachmentSendError(
        recalled
          ? textFor(
              language,
              '引用的消息已撤回，已保留输入内容。请重新确认发送。',
              'The quoted message was recalled. Your draft was kept. Confirm again to send.',
            )
          : textFor(
              language,
              '引用的消息已删除，已保留输入内容。请重新确认发送。',
              'The quoted message was deleted. Your draft was kept. Confirm again to send.',
            ),
      );
      return false;
    };
    if (!validateReply()) return;

    const keys =
      directPhotoKeys ?? previewAttachments.map(item => item.clientKey);
    const attempt = ++sendAttempt.current;
    const isCurrent = () =>
      chatScopeActive.current &&
      chatScopeRef.current === chatScope &&
      sendAttempt.current === attempt;
    stopTyping();
    setAttachmentSendError('');
    submitting.current = true;
    if (directPhotoKeys) directPhotoSending.current = chatScope;
    setIsSending(true);
    const sendFailure = textFor(
      language,
      '附件消息未确认发送，请重试。',
      'The attachment message was not confirmed. Try again.',
    );
    const reportFailure = (message: string) => {
      setAttachmentSendError(message);
      if (directPhotoKeys) {
        attachmentReviewScopeRef.current = chatScope;
        setAttachmentReviewScope(chatScope);
      }
    };
    try {
      const uploads = await chatAttachments.uploadSelectedAttachments(keys);
      if (!isCurrent()) return;
      if (!ordinaryAttachmentsEnabledRef.current) {
        if (directPhotoKeys) setAttachmentReviewScope(chatScope);
        return;
      }
      const ids = uploads.flatMap(item =>
        item.status === 'ready' && item.id ? [item.id] : [],
      );
      if (ids.length !== keys.length) {
        reportFailure(
          textFor(
            language,
            '部分附件未能上传，请重试或移除。',
            'Some attachments did not upload. Retry or remove them.',
          ),
        );
        return;
      }
      if (!validateReply()) return;

      mediaDraft.current =
        directPhotoKeys || photoSelection || locationSelection
          ? null
          : { scope: chatScope, text: draft, replyId };
      historyAnchor.cancel();
      follow();
      scrollToBottom(true);
      const args: Parameters<typeof onSend> = [
        submittedText,
        undefined,
        replyId,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        ids,
      ];
      if (mentions) args.push(undefined, mentions);
      const sent = await onSend(...args);
      if (!isCurrent()) return;
      if (sent === true) {
        consumeMediaDraft();
        setAttachmentReviewScope(undefined);
        await removeAttachments(keys);
      } else {
        reportFailure(sendFailure);
      }
    } catch (error) {
      if (isCurrent())
        reportFailure(appErrorText(language, error, sendFailure, sendFailure));
    } finally {
      if (
        chatScopeActive.current &&
        chatScopeRef.current === chatScope &&
        sendAttempt.current === attempt
      ) {
        submitting.current = false;
        if (directPhotoKeys) directPhotoSending.current = undefined;
        setIsSending(false);
      }
    }
  };
  const submitAttachmentsRef = useRef(submitAttachments);
  submitAttachmentsRef.current = submitAttachments;

  const pickChatAttachment = useCallback(
    (
      tool: '相册' | '拍摄' | '文件' | '视频' | '位置',
      replacingKey?: string,
    ) => {
      if (
        !chatScopeActive.current ||
        chatScopeRef.current !== chatScope ||
        !ordinaryAttachmentsEnabledRef.current ||
        submitting.current ||
        mediaPicker.current?.scope === chatScope ||
        (!chatAttachments.remainingSlots && !replacingKey)
      )
        return;
      const request = { scope: chatScope, epoch: ++pickerEpoch.current };
      mediaPicker.current = request;
      setMediaPickerScope(chatScope);
      const valid = () =>
        chatScopeActive.current &&
        ordinaryAttachmentsEnabledRef.current &&
        chatScopeRef.current === request.scope &&
        mediaPicker.current === request &&
        pickerEpoch.current === request.epoch;
      const finishPicking = () => {
        if (mediaPicker.current !== request) return;
        mediaPicker.current = null;
        if (chatScopeActive.current && chatScopeRef.current === request.scope)
          setMediaPickerScope(undefined);
      };
      const sendDirectly =
        !replacingKey && attachmentReviewScopeRef.current !== chatScope;
      const stagePhotos = (
        picked: Parameters<typeof chatAttachments.stageImages>[0],
        source: '相册' | '拍摄',
      ) => {
        if (
          !valid() ||
          picked.length > (replacingKey ? 1 : chatAttachments.remainingSlots)
        )
          return false;
        const staged = chatAttachments.stageImages(
          picked,
          source,
          replacingKey,
        );
        if (!staged.length) return false;
        setAttachmentSendError('');
        setImageSource(source);
        if (sendDirectly) {
          finishPicking();
          submitAttachmentsRef
            .current(
              false,
              staged.map(item => item.clientKey),
            )
            .catch(() => undefined);
        } else {
          setAttachmentReviewScope(request.scope);
        }
        return true;
      };
      if (tool === '相册') {
        const close = () => {
          setPhotoAlbum(current =>
            current?.epoch === request.epoch ? undefined : current,
          );
          finishPicking();
        };
        setPhotoAlbum({
          scope: request.scope,
          epoch: request.epoch,
          limit: chatAttachments.remainingSlots,
          close,
          send: picked => {
            if (!stagePhotos(picked, '相册')) return false;
            close();
            return true;
          },
        });
        return;
      }
      const select = async () => {
        if (tool === '位置') {
          const location = await getCurrentLocation();
          if (!valid()) return;
          if (!isChatLocation(location))
            throw new Error('位置数据无效，请重新定位。');
          if (chatAttachments.stageLocation(location)) {
            setAttachmentSendError('');
            setImageSource(undefined);
            setAttachmentReviewScope(request.scope);
          }
          return;
        }
        if (tool === '拍摄') {
          const photo = await takeChatPhoto(language, sendDirectly);
          if (!photo) return;
          let staged = false;
          try {
            staged = stagePhotos([photo], '拍摄');
          } finally {
            const cameraKey = photo.chatCameraKey;
            if (!staged && cameraKey)
              await releaseChatCameraPhoto(cameraKey).catch(error => {
                if (valid()) onActionError(error.message);
              });
          }
          return;
        }
        const picked =
          tool === '视频' ? await pickChatVideo() : await pickStationFile();
        if (!picked) return;
        if (!valid()) {
          await releaseStationFile(picked);
          return;
        }
        const staged =
          tool === '视频'
            ? await chatAttachments.stageVideo(picked)
            : await chatAttachments.stageFile(picked);
        if (valid() && staged) {
          setAttachmentSendError('');
          setImageSource(undefined);
          setAttachmentReviewScope(request.scope);
        }
      };
      select()
        .catch(error => {
          if (!valid()) return;
          const message = appErrorText(
            language,
            error,
            '附件处理失败，请重试。',
            'Could not process the attachment. Try again.',
          );
          if (attachmentReviewScope === request.scope)
            setAttachmentSendError(message);
          else onActionError(message);
        })
        .finally(finishPicking);
    },
    [
      attachmentReviewScope,
      chatAttachments,
      chatScope,
      language,
      onActionError,
    ],
  );

  const handleComposerTool = useCallback(
    (tool: ComposerTool) => {
      if (
        !chatScopeActive.current ||
        chatScopeRef.current !== chatScope ||
        submitting.current ||
        mediaPicker.current?.scope === chatScope
      )
        return;
      if (tool === '妙猜猜') {
        openConversationAssistant();
        return;
      }
      const target: ComposerToolTarget = {
        threadId: thread.id,
        kind: thread.kind,
        agentId:
          thread.kind === 'agent' ? thread.agentId || undefined : undefined,
      };
      if (
        ordinaryAttachmentTarget &&
        (tool === '相册' ||
          tool === '拍摄' ||
          tool === '文件' ||
          tool === '视频' ||
          (tool === '位置' && chatLocationEnabled))
      ) {
        if (previewAttachments.length) setAttachmentReviewScope(chatScope);
        else pickChatAttachment(tool);
        return;
      }
      if (
        isAlbumAssistant &&
        tool !== '位置' &&
        contextRefsRef.current.some(ref => ref.kind === 'station-album')
      ) {
        onActionError(
          textFor(
            language,
            '已限定检索相册，请先移除相册引用再添加其他素材。',
            'An album is selected for search. Remove its reference before adding other material.',
          ),
        );
        return;
      }
      if (!onPrepareComposerTool) {
        onActionError(
          textFor(
            language,
            `“${tool}”功能暂未接通，请使用已提供的入口。`,
            `“${tool}” is not connected yet. Please use an available entry point.`,
          ),
        );
        return;
      }
      if (tool !== '位置' && contextRefsRef.current.length >= 6) {
        onActionError(
          textFor(
            language,
            '最多选择6份素材，请先移除一份。',
            'Select at most six sources. Remove one first.',
          ),
        );
        return;
      }
      const request = { scope: chatScope, epoch: ++pickerEpoch.current };
      const isCurrent = () =>
        chatScopeActive.current &&
        chatScopeRef.current === request.scope &&
        mediaPicker.current === request &&
        pickerEpoch.current === request.epoch;
      mediaPicker.current = request;
      setMediaPickerScope(chatScope);
      const prepare = async () => {
        try {
          const result = await onPrepareComposerTool(tool, target);
          if (!isCurrent() || !result) return;
          const reference = 'kind' in result ? result : result.reference;
          if (reference && !isContextReference(reference)) {
            throw new Error('附件引用无效，请重试。');
          }
          if ('draftText' in result && result.draftText?.trim()) {
            draftEdited.current = true;
            const addition = result.draftText.trim();
            setDraft(current =>
              current.trim() ? `${current.trim()}\n${addition}` : addition,
            );
          }
          if (!reference) return;
          draftEdited.current = true;
          const current = contextRefsRef.current;
          if (
            current.some(
              item => item.kind === reference.kind && item.id === reference.id,
            )
          )
            return;
          if (current.length >= 6) {
            onActionError(
              textFor(
                language,
                '最多选择6份素材，请先移除一份。',
                'Select at most six sources. Remove one first.',
              ),
            );
            return;
          }
          contextRefsRef.current = [...current, { ...reference }];
          setContextRefs(contextRefsRef.current);
        } catch (error) {
          if (!isCurrent()) return;
          onActionError(
            error instanceof Error
              ? error.message
              : textFor(
                  language,
                  '附件处理失败，请重试。',
                  'Attachment failed. Try again.',
                ),
          );
        } finally {
          if (mediaPicker.current === request) {
            mediaPicker.current = null;
            if (
              chatScopeActive.current &&
              chatScopeRef.current === request.scope
            )
              setMediaPickerScope(undefined);
          }
        }
      };
      prepare();
    },
    [
      language,
      onActionError,
      onPrepareComposerTool,
      openConversationAssistant,
      thread.id,
      thread.kind,
      thread.agentId,
      isAlbumAssistant,
      ordinaryAttachmentTarget,
      chatScope,
      chatLocationEnabled,
      pickChatAttachment,
      previewAttachments.length,
      setDraft,
    ],
  );

  const activePhotoAlbum =
    photoAlbum?.scope === chatScope && ordinaryAttachmentsEnabled
      ? photoAlbum
      : undefined;
  const attachmentReviewOpen =
    canUseOrdinaryAttachments &&
    attachmentReviewScope === chatScope &&
    !attachmentMessage &&
    previewAttachments.length > 0;
  const photoAlbumProps = activePhotoAlbum && {
    palette: messagePalette,
    language,
    limit: activePhotoAlbum.limit,
    originalEnabled: chatOriginalImageEnabled,
    onClose: activePhotoAlbum.close,
    onSend: activePhotoAlbum.send,
  };
  const photoAlbumElement =
    activePhotoAlbum && photoAlbumProps ? (
      attachmentReviewOpen ? (
        <ChatPhotoAlbum
          {...photoAlbumProps}
          key={activePhotoAlbum.epoch}
          embeddedBack={embeddedAlbumBack}
        />
      ) : (
        <ChatPhotoAlbumRegistration
          {...photoAlbumProps}
          key={activePhotoAlbum.epoch}
          active={routeFocused}
        />
      )
    ) : null;
  return (
    <ChatPageVisibility.Provider value={reportChatPageVisibility}>
      <View
        ref={chatScreenRef}
        collapsable={false}
        style={styles.chatScreen}
        onAccessibilityEscape={backFromChat}
      >
        <Reanimated.View
          testID="chat-swipe-surface"
          style={[
            styles.chatSwipeSurface,
            {
              backgroundColor: messagePalette.background,
              paddingTop: safeAreaInsets.top,
            },
            chatSwipeStyle,
          ]}
        >
          <Reanimated.View
            testID="chat-keyboard-surface"
            style={[styles.chatSwipeSurface, keyboardSurfaceStyle]}
          >
            <View style={styles.chatSwipeSurface}>
              <ChatHeader
                palette={messagePalette}
                language={language}
                title={
                  selection
                    ? textFor(
                        language,
                        `已选择 ${selectedMessages.length} 条`,
                        `${selectedMessages.length} selected`,
                      )
                    : displayText(language, thread.title)
                }
                subtitle={selection ? undefined : presenceSubtitle}
                typingSubtitle={selection ? undefined : typingSubtitle}
                subtitleStatus={
                  presenceSubtitle
                    ? threadOnline
                      ? 'online'
                      : 'offline'
                    : undefined
                }
                onBack={backFromChat}
                backRef={chatBackButton}
                onOpenSettings={
                  !selection &&
                  !openUnreadMention &&
                  canConfigureThread &&
                  onOpenThreadSettings
                    ? () => {
                        stopTyping();
                        Keyboard.dismiss();
                        cancelChatSpeech();
                        if (
                          ['preparing', 'recording'].includes(chatVoice.status)
                        )
                          chatVoice.finish(true);
                        onOpenThreadSettings();
                      }
                    : undefined
                }
              />
              {showAnnouncementBanner || showPinBanner ? (
                <View
                  style={
                    pairGroupBanners
                      ? [
                          taskStyles.pairedGroupBanners,
                          {
                            backgroundColor: messagePalette.surface,
                            borderColor: messagePalette.border,
                          },
                        ]
                      : undefined
                  }
                >
                  {showAnnouncementBanner ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={textFor(
                        language,
                        '群公告更新',
                        'New announcement',
                      )}
                      accessibilityHint={textFor(
                        language,
                        '查看并确认群公告',
                        'View and confirm the group announcement',
                      )}
                      testID="chat-group-announcement-banner"
                      onPress={() => onOpenGroupAnnouncement?.(thread)}
                      style={({ pressed }) => [
                        taskStyles.announcementBanner,
                        pairGroupBanners && taskStyles.pairedAnnouncement,
                        {
                          backgroundColor: pressed
                            ? messagePalette.soft
                            : messagePalette.surface,
                          borderColor: messagePalette.border,
                        },
                      ]}
                    >
                      <Megaphone size={16} color={messagePalette.text} />
                      <Text
                        numberOfLines={pairGroupBanners ? 2 : 1}
                        style={[
                          taskStyles.announcementLabel,
                          { color: messagePalette.text },
                        ]}
                      >
                        {textFor(language, '群公告更新', 'New announcement')}
                      </Text>
                      {!pairGroupBanners ? (
                        <ChevronRight
                          size={16}
                          color={messagePalette.secondaryText}
                        />
                      ) : null}
                    </Pressable>
                  ) : null}
                  {showPinBanner ? (
                    <ChatGroupPinBanner
                      palette={messagePalette}
                      language={language}
                      pin={groupPin.pin}
                      readFailed={groupPin.readFailed}
                      busy={groupPin.busy}
                      compact={pairGroupBanners}
                      clearButtonRef={pinClearButton}
                      onOpen={() => {
                        if (!groupPin.pin) return;
                        Keyboard.dismiss();
                        openHistoryMessage(
                          { id: groupPin.pin.messageId, historyRevision },
                          'pin',
                        );
                      }}
                      onClear={
                        groupPin.canClear
                          ? () => {
                              Keyboard.dismiss();
                              groupPin.confirmClear();
                            }
                          : undefined
                      }
                      onRetry={groupPin.refresh}
                    />
                  ) : null}
                </View>
              ) : null}
              {thread.agentId === 'album-manager' &&
              token &&
              onAuthorizeAlbumAI ? (
                <AlbumAssistantStatus
                  token={token}
                  palette={messagePalette}
                  language={language}
                  onAuthorize={async () => {
                    preserveDraftForAccess();
                    return onAuthorizeAlbumAI();
                  }}
                  onError={onActionError}
                />
              ) : null}
              {openUnreadMention && !selection ? (
                <ChatUnreadMentionStatus
                  palette={messagePalette}
                  language={language}
                  status={unreadMention.status}
                  hasMore={(thread.unreadMentionCount ?? 0) > 0}
                  onLocate={unreadMention.locate}
                  onRetryRead={
                    unreadMention.canRetryRead
                      ? unreadMention.confirmRead
                      : undefined
                  }
                />
              ) : null}
              {historyRequest?.request.around &&
              historyRequest.request.destination?.origin !== 'mention' ? (
                <ChatHistoryHeader
                  palette={messagePalette}
                  language={language}
                  atStart={false}
                  loading={historyRequest.kind === 'loading'}
                  error={historyError}
                  locating
                  onLoad={() => history.retry()}
                />
              ) : null}
              {isComic ? (
                <View style={taskStyles.comicEntry}>
                  <Action
                    buttonRef={myComicsButton}
                    label={textFor(language, '我的漫画', 'My comics')}
                    palette={messagePalette}
                    onPress={() =>
                      openComicPanel({
                        scope: chatScope,
                        kind: 'history',
                        restoreFocus: () => {
                          if (myComicsButton.current)
                            AccessibilityInfo.sendAccessibilityEvent(
                              myComicsButton.current,
                              'focus',
                            );
                        },
                      })
                    }
                  />
                </View>
              ) : null}
              <View
                ref={messageAreaRef}
                collapsable={false}
                onLayout={repositionMessageMenu}
                style={styles.chatMessageArea}
              >
                <ChatHistoryLayout.Provider value={recordVisibleHistoryCell}>
                  <FlatList
                    ref={listRef}
                    key={
                      groupReceipts.supported
                        ? `group-receipts:${listScope}`
                        : onLoadHistory
                        ? listScope
                        : undefined
                    }
                    CellRendererComponent={
                      onLoadHistory || trackInitialLatest
                        ? ChatHistoryCell
                        : undefined
                    }
                    testID={onLoadHistory ? 'chat-history-list' : undefined}
                    style={[
                      styles.chatMessageList,
                      hideInitialTimeline && taskStyles.pendingTimeline,
                    ]}
                    pointerEvents={hideInitialTimeline ? 'none' : 'auto'}
                    data={timeline}
                    extraData={groupReceipts.receipts}
                    keyExtractor={item => item.key}
                    contentContainerStyle={styles.messages}
                    initialNumToRender={visibleMentionWindow ? 17 : 12}
                    onViewableItemsChanged={
                      groupReceipts.supported ? undefined : viewability
                    }
                    viewabilityConfig={
                      groupReceipts.supported ? undefined : visibleReadConfig
                    }
                    viewabilityConfigCallbackPairs={
                      groupReceipts.supported ? groupViewability : undefined
                    }
                    maintainVisibleContentPosition={
                      onLoadHistory
                        ? { minIndexForVisible: 0 }
                        : chatVisiblePosition
                    }
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="interactive"
                    accessibilityElementsHidden={
                      hideInitialTimeline || Boolean(visibleMessageMenu)
                    }
                    importantForAccessibility={
                      hideInitialTimeline || visibleMessageMenu
                        ? 'no-hide-descendants'
                        : 'auto'
                    }
                    scrollEnabled={!assist.isActive && !selectedMessage}
                    onScroll={event => {
                      if (!isCurrentLatestPlacement()) return;
                      repositionMessageMenu();
                      const { contentOffset, contentSize, layoutMeasurement } =
                        event.nativeEvent;
                      if (initialTimelineHidden.current) {
                        const bottom = bottomOffset();
                        if (
                          bottom !== null &&
                          Math.abs(contentOffset.y - bottom) <= 1 &&
                          Math.abs(
                            contentOffset.y -
                              Math.max(
                                0,
                                contentSize.height - layoutMeasurement.height,
                              ),
                          ) <= 1
                        ) {
                          onChatScroll(event);
                          revealInitialTimeline();
                        }
                        return;
                      }
                      onChatScroll(event);
                      if (!onLoadHistory) return;
                      historyAnchor.observe(event);
                      if (searchWindow) return;
                      setNearLatest(
                        contentSize.height -
                          contentOffset.y -
                          layoutMeasurement.height <=
                          120,
                      );
                    }}
                    onScrollBeginDrag={event => {
                      onChatScrollBeginDrag(event);
                      if (onLoadHistory) historyAnchor.observe(event);
                      historyAnchor.cancel();
                      liveScrollIntent.current = null;
                      userPulledForHistory.current = true;
                    }}
                    onScrollEndDrag={onChatScrollEndDrag}
                    onStartReached={
                      onLoadHistory ? requestOlderHistory : undefined
                    }
                    onStartReachedThreshold={0.1}
                    scrollEventThrottle={16}
                    ListHeaderComponent={
                      <View>
                        {onLoadHistory ? (
                          <ChatHistoryHeader
                            palette={messagePalette}
                            language={language}
                            atStart={historyCursor === null}
                            loading={
                              historyRequest?.kind === 'loading' &&
                              !historyRequest.request.around
                            }
                            error={
                              historyRequest?.request.around
                                ? undefined
                                : historyError
                            }
                            onLoad={() => {
                              if (
                                historyError &&
                                !historyRequest?.request.around
                              )
                                history.retry(captureHistoryAnchor);
                              else if (historyCursor === undefined)
                                history.initialize();
                              else {
                                pauseFollowing();
                                history.loadOlder(captureHistoryAnchor);
                              }
                            }}
                          />
                        ) : null}
                        {contributions.error ? (
                          <Text
                            accessibilityRole="alert"
                            style={{ color: palette.rose }}
                          >
                            {contributions.error}
                          </Text>
                        ) : null}
                        {contributions.hasMore || contributions.error ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{
                              disabled: contributions.loading,
                            }}
                            disabled={contributions.loading}
                            onPress={() => {
                              contributions.error
                                ? contributions.retry()
                                : contributions.loadMore();
                            }}
                            style={taskStyles.refresh}
                          >
                            <Text style={{ color: palette.text }}>
                              {contributions.loading
                                ? textFor(language, '正在加载', 'Loading')
                                : contributions.error
                                ? textFor(
                                    language,
                                    '重试协作贡献',
                                    'Retry contributions',
                                  )
                                : textFor(
                                    language,
                                    '加载更早的协作贡献',
                                    'Load older contributions',
                                  )}
                            </Text>
                          </Pressable>
                        ) : null}
                        <WorkspaceContributionNotice
                          reasons={contributions.unavailableReasons}
                          palette={messagePalette}
                          language={language}
                          loading={contributions.loading}
                          onRetry={contributions.retry}
                          onOpenAgentAccess={openAgentAccess}
                        />
                      </View>
                    }
                    ListFooterComponent={
                      <View>
                        {tasks.error || tasks.decisionError ? (
                          <View>
                            <Text
                              accessibilityRole="alert"
                              style={{ color: palette.rose }}
                            >
                              {tasks.error || tasks.decisionError}
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                tasks.refresh();
                              }}
                              style={taskStyles.refresh}
                            >
                              <Text style={{ color: palette.text }}>
                                {textFor(language, '刷新任务', 'Refresh tasks')}
                              </Text>
                            </Pressable>
                          </View>
                        ) : null}
                        {tasks.tasks.map(task => (
                          <AITaskCard
                            key={task.id}
                            task={task}
                            token={token}
                            palette={messagePalette}
                            language={language}
                            busy={tasks.pendingTaskId !== null}
                            onDecision={operation => {
                              tasks.decide(task, operation);
                            }}
                            renderArtifact={artifact => (
                              <Artifact
                                artifact={artifact}
                                palette={messagePalette}
                                language={language}
                                onPreview={() => {
                                  const index = timeline.findIndex(
                                    item =>
                                      item.kind === 'message' &&
                                      item.message.id === artifact.id,
                                  );
                                  if (index >= 0)
                                    listRef.current?.scrollToIndex({
                                      index,
                                      animated: true,
                                    });
                                  else {
                                    onRefreshThread?.().catch(error =>
                                      onActionError(error.message),
                                    );
                                    onActionError(
                                      textFor(
                                        language,
                                        '正在刷新对话成果，请稍后查看。',
                                        'Refreshing conversation results. Please check again.',
                                      ),
                                    );
                                  }
                                }}
                              />
                            )}
                          />
                        ))}
                        <View style={styles.messageFooterSpacer} />
                      </View>
                    }
                    onScrollToIndexFailed={onScrollToIndexFailed}
                    onLayout={event => {
                      if (!isCurrentLatestPlacement()) return;
                      if (
                        !timeline.length &&
                        !showButlerTimelineLoading &&
                        event?.nativeEvent.layout.height > 0
                      )
                        setObservedPlacement(latestPlacement);
                      const following = followLayout(
                        event?.nativeEvent.layout.height,
                      );
                      if (visibleMentionWindow) focusMeasuredMention();
                      else if (workspaceContribution || historyTarget)
                        focusContribution();
                      else if (
                        !searchWindow &&
                        (following ||
                          hideInitialTimeline ||
                          liveScrollIntent.current === listScope)
                      )
                        scrollToBottom(false);
                    }}
                    onContentSizeChange={(_width, height) => {
                      if (!isCurrentLatestPlacement()) return;
                      // Layout of the empty/loading list does not describe
                      // the content that is about to be positioned.
                      if (!awaitingInitialContent || timeline.length)
                        measureContent(height);
                      repositionMessageMenu();
                      if (onLoadHistory) historyAnchor.restore();
                      if (visibleMentionWindow) focusMeasuredMention();
                      else if (workspaceContribution || historyTarget)
                        focusContribution();
                      else if (
                        !searchWindow &&
                        (shouldFollow() ||
                          hideInitialTimeline ||
                          liveScrollIntent.current === listScope)
                      )
                        scrollToBottom(false);
                    }}
                    renderItem={renderMessage}
                  />
                </ChatHistoryLayout.Provider>
                {showButlerTimelineLoading ? (
                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={textFor(
                      language,
                      '正在加载管家对话',
                      'Loading Butler conversation',
                    )}
                    pointerEvents="box-none"
                    style={taskStyles.butlerTimelineLoading}
                    testID="butler-timeline-loading"
                  >
                    <ActivityIndicator
                      accessible={false}
                      color={messagePalette.secondaryText}
                    />
                    <Text
                      accessible={false}
                      style={{ color: messagePalette.secondaryText }}
                    >
                      {textFor(
                        language,
                        '正在加载管家对话',
                        'Loading Butler conversation',
                      )}
                    </Text>
                  </View>
                ) : null}
                {onLoadHistory &&
                !hideInitialTimeline &&
                !selection &&
                !selectedMessage &&
                (openUnreadMention ||
                  searchWindow ||
                  historyFocus?.scope === historyScope ||
                  !nearLatest) ? (
                  <ChatHistoryReturn
                    palette={messagePalette}
                    language={language}
                    searchWindow={Boolean(historyTarget)}
                    fromGroupPin={historyTarget?.origin === 'pin'}
                    fromUnreadMention={visibleMentionWindow}
                    fromQuote={historyTarget?.origin === 'quote'}
                    onPress={openLatest}
                  />
                ) : null}
                {visibleMessageMenu && selectedMessage ? (
                  <ChatMessageMenu
                    palette={messagePalette}
                    language={language}
                    selectedMessage={selectedMessage}
                    position={visibleMessageMenu}
                    arrowLeft={visibleMessageMenu.arrowLeft}
                    canRecall={canRecallSelectedMessage}
                    pinAction={selectedPinAction}
                    onGroupPin={message => {
                      Keyboard.dismiss();
                      groupPin.begin(message);
                    }}
                    onModerateRecall={
                      moderatedRecall.canModerate(selectedMessage.id)
                        ? moderatedRecall.confirm
                        : undefined
                    }
                    onForward={
                      forwardingAvailable && sourceCanForward(selectedMessage)
                        ? source => {
                            setForwardSelection({
                              scope: historyScope,
                              messages: [source],
                              fromSelection: false,
                            });
                          }
                        : undefined
                    }
                    onReport={
                      token &&
                      ordinaryAttachmentTarget &&
                      selectedMessage.senderType === 'user' &&
                      typeof selectedMessage.metadata?.senderUserId ===
                        'string' &&
                      selectedMessage.metadata.senderUserId !== currentUserId
                        ? message =>
                            setReportTarget({
                              scope: historyScope,
                              id: message.id,
                            })
                        : undefined
                    }
                    onSelectMessages={
                      (forwardingAvailable &&
                        sourceCanForward(selectedMessage)) ||
                      (batchDelete && canSelectDeleteMessage(selectedMessage))
                        ? startSelection
                        : undefined
                    }
                    translationVisible={
                      selectedTextAction === 'translate' &&
                      selectedTextOutput?.status === 'ready' &&
                      selectedTextOutput.visible
                    }
                    transcriptionVisible={
                      selectedTextAction === 'transcribe' &&
                      selectedTextOutput?.status === 'ready' &&
                      selectedTextOutput.visible
                    }
                    onTranslate={
                      selectedTextAction === 'translate'
                        ? messageText.toggle
                        : undefined
                    }
                    onTranscribe={
                      selectedTextAction === 'transcribe'
                        ? messageText.toggle
                        : undefined
                    }
                    attachmentId={menuAttachmentId}
                    onShare={
                      messageText.canShareText(selectedMessage)
                        ? message => {
                            Share.share({ message: message.content }).catch(
                              () =>
                                onActionError(
                                  textFor(
                                    language,
                                    '分享失败，请重试。',
                                    'Could not share. Try again.',
                                  ),
                                ),
                            );
                          }
                        : undefined
                    }
                    onClose={closeMessageMenu}
                    onReply={message => {
                      if (groupMuteBlockReason) {
                        onActionError(groupMuteBlockReason);
                        return;
                      }
                      if (workspaceContext) {
                        onActionError(
                          textFor(
                            language,
                            '请先移除任务关联，再回复其他消息。',
                            'Remove the task context before replying to another message.',
                          ),
                        );
                        return;
                      }
                      if (
                        !isReplyDeleted(message.id, message.historyRevision) &&
                        !isReplyRecalled(message.id)
                      ) {
                        setReplyTarget(message);
                        if (searchWindow) returnToLatest();
                        setComposerFocusRequest(request => request + 1);
                      }
                    }}
                    onDeleteMessage={() => {
                      stopTyping();
                      Keyboard.dismiss();
                      setDeleteSelection({
                        scope: historyScope,
                        messages: [selectedMessage],
                        batch: false,
                      });
                    }}
                    onRecallMessage={onRecallMessage}
                    onActionMessage={onActionError}
                    onViewAttachments={(message, attachmentId) => {
                      setAttachmentAction({
                        messageId: message.id,
                        action: { type: 'image', attachmentId },
                      });
                    }}
                    onPreviewAttachment={attachment => {
                      setAttachmentAction({
                        messageId: selectedMessage.id,
                        action: { type: 'file', attachmentId: attachment.id },
                      });
                    }}
                    onSaveAttachment={attachment => {
                      setAttachmentAction({
                        messageId: selectedMessage.id,
                        action: {
                          type: 'image',
                          attachmentId: attachment.id,
                          save: true,
                        },
                      });
                    }}
                  />
                ) : null}
              </View>
            </View>
            {isSending &&
            directPhotoSending.current === chatScope &&
            !attachmentMessage ? (
              <Text
                accessibilityRole="text"
                accessibilityLiveRegion="polite"
                testID="chat-photo-send-progress"
                style={[
                  taskStyles.composerStatusText,
                  { color: messagePalette.secondaryText },
                ]}
              >
                {textFor(language, '正在发送照片…', 'Sending photos…')}
              </Text>
            ) : null}
            {thread.kind === 'agent' && mediaPickerScope === chatScope ? (
              <Text
                accessibilityLiveRegion="polite"
                testID="chat-agent-source-progress"
                style={[
                  taskStyles.composerStatusText,
                  { color: messagePalette.secondaryText },
                ]}
              >
                {textFor(language, '正在准备素材…', 'Preparing attachment…')}
              </Text>
            ) : null}
            {groupReceipts.syncError ? (
              <Text
                accessibilityLiveRegion="polite"
                testID="chat-group-receipt-sync-error"
                style={[
                  taskStyles.composerStatusText,
                  { color: messagePalette.secondaryText },
                ]}
              >
                {textFor(
                  language,
                  '回执暂未同步，正在重试。',
                  'Receipts are unavailable. Retrying.',
                )}
              </Text>
            ) : null}
            {selection ? (
              <ChatSelectionBar
                palette={messagePalette}
                language={language}
                count={selectedMessages.length}
                forwardBlocked={
                  !selectedMessages.length ||
                  !selectedMessages.every(canSelectForwardMessage)
                }
                onForward={
                  forwardingAvailable
                    ? () =>
                        setForwardSelection({
                          scope: historyScope,
                          fromSelection: true,
                          messages: selectedMessages,
                        })
                    : undefined
                }
                onDelete={
                  batchDelete
                    ? () =>
                        setDeleteSelection({
                          scope: historyScope,
                          batch: true,
                          messages: selectedMessages,
                        })
                    : undefined
                }
                deleteButtonRef={deleteButton}
              />
            ) : searchWindow || openUnreadMention ? null : hasLeftGroup ? (
              <View
                testID="group-readonly-notice"
                style={taskStyles.groupReadonlyNotice}
              >
                <Text style={{ color: messagePalette.secondaryText }}>
                  {textFor(
                    language,
                    `${groupDepartureLabel}。已有聊天记录仍保留，无法发送新消息或查看当前群资料。`,
                    `${groupDepartureLabel}. Existing chat history is retained. You cannot send messages or view current group details.`,
                  )}
                </Text>
              </View>
            ) : groupMuteBlockReason ? (
              <View
                testID="group-muted-notice"
                style={taskStyles.groupReadonlyNotice}
              >
                <Text
                  accessibilityLiveRegion="polite"
                  style={{ color: messagePalette.secondaryText }}
                >
                  {groupMuteBlockReason}
                </Text>
              </View>
            ) : (
              <ChatComposer
                ref={composerHandle}
                token={token}
                palette={messagePalette}
                language={language}
                threadTitle={thread.title}
                draft={draft}
                inputFocusRequest={composerFocusRequest}
                ordinaryChat={ordinaryAttachmentTarget}
                isSending={isSending || mediaPickerScope === chatScope}
                isRecognizingSpeech={isRecognizingSpeech}
                speechCapture={speechCapture}
                voiceControls={
                  ordinaryAttachmentsEnabled
                    ? { ...chatVoice, start: startVoiceMessage }
                    : undefined
                }
                replyTarget={replyTarget}
                assistSource={assistSource}
                contextRefs={contextRefs}
                contextHint={
                  canRequestAlbumChanges &&
                  contextRefs.some(ref => ref.kind === 'station-photo') &&
                  contextRefs.some(ref => ref.kind === 'station-album')
                    ? textFor(
                        language,
                        '仅添加标签时，请移除相册引用。',
                        'Remove the album reference if you only want to add tags.',
                      )
                    : undefined
                }
                onTypingEdit={editTyping}
                onTypingStop={stopTyping}
                customStickers={customStickers}
                customStickerState={customStickerState}
                customStickerDeletingIds={customStickerDeletingIds}
                onRetryCustomStickers={() => {
                  if (customStickerState === 'error')
                    setCustomStickerReload(current => current + 1);
                }}
                onUploadCustomSticker={() => {
                  uploadCustomSticker().catch(() => undefined);
                }}
                onDeleteCustomSticker={stickerId =>
                  deleteCustomSticker(stickerId).catch(() => undefined)
                }
                quickCommands={
                  thread.agentId === 'miaoxun-butler'
                    ? ['生成今日待办', '今晚只提醒紧急事项', '同步相关 Agent']
                    : undefined
                }
                workspaceActions={
                  isComic && contentContext ? (
                    <View
                      testID="chat-comic-context-chip"
                      style={[
                        taskStyles.comicContextChip,
                        { backgroundColor: messagePalette.soft },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          taskStyles.comicContextTitle,
                          { color: messagePalette.text },
                        ]}
                      >
                        {textFor(language, '基于', 'Based on')}{' '}
                        {contentContextTitle ||
                          textFor(
                            language,
                            '当前漫画提案',
                            'current comic proposal',
                          )}
                      </Text>
                      <Pressable
                        testID="chat-comic-context-chip-remove"
                        accessibilityRole="button"
                        accessibilityLabel={textFor(
                          language,
                          '移除漫画提案引用',
                          'Remove comic proposal reference',
                        )}
                        onPress={() => {
                          draftEdited.current = true;
                          contextGeneration.current += 1;
                          setContentContext(undefined);
                          setContentContextTitle(undefined);
                          setContextRefs([]);
                        }}
                        style={taskStyles.comicContextChipRemove}
                      >
                        <Text style={{ color: messagePalette.secondaryText }}>
                          ×
                        </Text>
                      </Pressable>
                    </View>
                  ) : workspaceContext && token && onOpenWorkspace ? (
                    <WorkspaceContextCard
                      key={`${token}:${currentUserId}:${thread.id}:${
                        workspaceContext.id
                      }:${workspaceContext.revision}:${
                        workspaceContext.currentRound
                      }:${workspaceContext.nodeId || ''}`}
                      token={token}
                      context={workspaceContext}
                      agentId={thread.agentId}
                      palette={messagePalette}
                      language={language}
                      draft={draft}
                      onOpenWorkspace={onOpenWorkspace}
                      onChangeContext={context => {
                        draftEdited.current = true;
                        contextGeneration.current += 1;
                        setWorkspaceContext(context);
                      }}
                      onRemove={() => {
                        draftEdited.current = true;
                        continuingClarification.current = false;
                        contextReset.current = true;
                        contextGeneration.current += 1;
                        handledClarification.current =
                          clarification?.messageId || null;
                        setContextResetNotice(true);
                        setContextRefs([]);
                        setReplyTarget(null);
                        setWorkspaceContext(undefined);
                      }}
                    />
                  ) : contextResetNotice ? (
                    <View
                      testID="chat-context-reset-notice"
                      style={taskStyles.contextResetNotice}
                    >
                      <Text style={{ color: palette.secondaryText }}>
                        {textFor(
                          language,
                          '移除关联后将开始新的需求，不沿用之前的素材和待续需求。',
                          'Removing this task link starts a new request without previous references or pending follow-ups.',
                        )}
                      </Text>
                    </View>
                  ) : professional && clarification ? (
                    <Pressable
                      testID="chat-agent-new-request"
                      accessibilityRole="button"
                      accessibilityLabel={textFor(
                        language,
                        '开始新的需求',
                        'Start a new request',
                      )}
                      style={taskStyles.contextResetNotice}
                      onPress={() => {
                        draftEdited.current = true;
                        continuingClarification.current = false;
                        contextReset.current = true;
                        contextGeneration.current += 1;
                        handledClarification.current = clarification.messageId;
                        setContextRefs([]);
                        setAssistSource(undefined);
                        setContextResetNotice(true);
                      }}
                    >
                      <Text style={{ color: palette.secondaryText }}>
                        {textFor(
                          language,
                          '正在补充上个需求 · 点击开始新的需求',
                          'Following up on the previous request · Start a new request',
                        )}
                      </Text>
                    </Pressable>
                  ) : undefined
                }
                contextAccessWarning={contextAccessWarning}
                onOpenAgentAccess={openAgentAccess}
                onOpenContextReference={openContextReference}
                onRemoveContextReference={index => {
                  if (
                    !chatScopeActive.current ||
                    chatScopeRef.current !== chatScope ||
                    submitting.current
                  )
                    return;
                  const selected = contextRefs[index];
                  const current = contextRefsRef.current;
                  const next = current.filter(
                    item =>
                      item.kind !== selected?.kind || item.id !== selected.id,
                  );
                  if (next.length === current.length) return;
                  draftEdited.current = true;
                  if (continuingClarification.current) {
                    if (
                      isAlbumAssistant &&
                      selected?.kind === 'station-album'
                    ) {
                      continuingClarification.current = false;
                      handledClarification.current =
                        clarification?.messageId || null;
                      setAssistSource(undefined);
                    }
                    contextReset.current = true;
                    contextGeneration.current += 1;
                    setContextResetNotice(true);
                  }
                  contextRefsRef.current = next;
                  setContextRefs(next);
                }}
                mentionContext={mentionContext}
                groupMentions={draftMentions}
                onChangeDraft={(value, mentions) => {
                  draftEdited.current = true;
                  if (mentions) setComposerDraft({ text: value, mentions });
                  else setDraft(value);
                }}
                onQuickCommand={command => {
                  draftEdited.current = true;
                  const normalized = command.trim();
                  if (!normalized) return;
                  setDraft(current => {
                    const alreadyIncluded = current
                      .split(/\r?\n/)
                      .some(line => line.trim() === normalized);
                    if (alreadyIncluded) return current;
                    return current.trim()
                      ? `${current}\n${normalized}`
                      : normalized;
                  });
                }}
                onSelectStationSources={
                  isComic && token
                    ? () =>
                        openComicPanel({
                          scope: chatScope,
                          kind: 'sources',
                          restoreFocus: () =>
                            composerHandle.current?.focusToolsTrigger(),
                        })
                    : undefined
                }
                onSelectStationAlbum={
                  canRequestAlbumChanges
                    ? () => openAlbumOperationPicker('station-album')
                    : undefined
                }
                onSelectStationPhoto={
                  canRequestAlbumChanges
                    ? () => openAlbumOperationPicker('station-photo')
                    : undefined
                }
                onComposerTool={handleComposerTool}
                onOpenCallOptions={
                  canOpenCallOptions
                    ? () => {
                        Keyboard.dismiss();
                        setCallOptionsScope(chatScope);
                      }
                    : undefined
                }
                agentLocationEnabled={
                  thread.kind === 'agent' && Boolean(onPrepareComposerTool)
                }
                chatLocationEnabled={
                  chatLocationEnabled && ordinaryAttachmentsEnabled
                }
                chatVideoEnabled={
                  chatVideoEnabled && ordinaryAttachmentsEnabled
                }
                onClearReplyTarget={() => setReplyTarget(null)}
                onFocusInput={() => {
                  assist.dismiss();
                  closeMessageMenu();
                }}
                onOpenAssistant={openConversationAssistant}
                onVoiceInputUnavailable={
                  voiceCallOpen ? reportCallMicrophone : undefined
                }
                onStartLongSpeech={startLongSpeech}
                onFinishLongSpeech={finishLongSpeech}
                onCancelLongSpeech={cancelChatSpeech}
                onSend={send}
              />
            )}
            <View
              pointerEvents="none"
              testID="chat-bottom-safe-area"
              style={{
                height: safeAreaInsets.bottom,
                backgroundColor: messagePalette.surface,
              }}
            />
            {renderBackGuard?.(backFromChat)}
            {Platform.OS === 'ios' &&
            routeFocused &&
            !isChatInteractionBlocked ? (
              <GestureDetector gesture={backGesture}>
                <View
                  testID="chat-back-edge"
                  accessible={false}
                  importantForAccessibility="no"
                  style={[iosBackEdge, { bottom: safeAreaInsets.bottom }]}
                />
              </GestureDetector>
            ) : null}
          </Reanimated.View>
        </Reanimated.View>
        {attachmentReviewOpen ? (
          <ChatAttachmentReviewRegistration
            key={chatScope}
            active={routeFocused}
            photoSelection={photoSelection}
            items={previewAttachments}
            locationToken={locationSelection ? token : undefined}
            onLocationChange={chatAttachments.updateLocation}
            draft={photoSelection || locationSelection ? '' : draft}
            replyName={
              replyTarget && !locationSelection
                ? displayText(language, replyTarget.senderName)
                : undefined
            }
            photoCaption={photoCaption}
            onChangePhotoCaption={setPhotoCaption}
            photoReplySelected={Boolean(photoReplyId)}
            onTogglePhotoReply={
              replyTarget
                ? () =>
                    setPhotoReplyId(current =>
                      current === replyTarget.id ? undefined : replyTarget.id,
                    )
                : undefined
            }
            palette={messagePalette}
            language={language}
            busy={isSending}
            choosing={mediaPickerScope === chatScope}
            sendBlockReason={
              groupMuteBlockReason ||
              attachmentSendBlockReason ||
              (photoSelection || locationSelection
                ? ''
                : contextAccessWarning || '')
            }
            sendError={groupMuteBlockReason ? undefined : attachmentSendError}
            chooseMoreLabel={
              imageSource === '拍摄'
                ? textFor(language, '继续拍照', 'Take another photo')
                : textFor(language, '继续选择', 'Choose more')
            }
            onChooseMore={
              ordinaryAttachmentsEnabled &&
              photoSelection &&
              imageSource &&
              chatAttachments.remainingSlots
                ? () => pickChatAttachment(imageSource)
                : undefined
            }
            onRetakePhoto={
              ordinaryAttachmentsEnabled && photoSelection
                ? key => pickChatAttachment('拍摄', key)
                : undefined
            }
            onClose={() => {
              if (
                submitting.current ||
                mediaPicker.current?.scope === chatScope
              )
                return false;
              mediaDraft.current = null;
              setAttachmentReviewScope(undefined);
              setAttachmentSendError('');
              removeAttachments(
                previewAttachments.map(item => item.clientKey),
              ).catch(() => undefined);
            }}
            onRemove={key => {
              if (
                submitting.current ||
                mediaPicker.current?.scope === chatScope
              )
                return;
              if (previewAttachments.length === 1) {
                mediaDraft.current = null;
                setAttachmentReviewScope(undefined);
              }
              setAttachmentSendError('');
              chatAttachments.remove(key).catch(() => undefined);
            }}
            onSend={() => submitAttachments()}
            onOverlayBack={
              activePhotoAlbum
                ? () => (embeddedAlbumBack.current ?? activePhotoAlbum.close)()
                : undefined
            }
          >
            {photoAlbumElement}
          </ChatAttachmentReviewRegistration>
        ) : (
          photoAlbumElement
        )}
        {albumPickerOpen && albumPicker && token ? (
          <ChatFullScreenSheet
            id="chat-album-operation"
            backgroundColor={messagePalette.background}
            onRequestClose={closeCurrentAlbumPicker}
            onShow={() => {
              if (albumPickerTitle.current)
                AccessibilityInfo.sendAccessibilityEvent(
                  albumPickerTitle.current,
                  'focus',
                );
            }}
            onDismiss={() => {
              if (chatScopeActive.current && chatScopeRef.current === chatScope)
                composerHandle.current?.focusToolsTrigger();
            }}
          >
            {albumPicker.kind === 'station-album' ? (
              <AlbumScopePickerSheet
                key={chatScope}
                titleRef={albumPickerTitle}
                token={token}
                userId={currentUserId}
                currentAlbumId={
                  contextRefs.find(ref => ref.kind === 'station-album')?.id
                }
                palette={messagePalette}
                language={language}
                withPhoto={contextRefs.some(
                  ref => ref.kind === 'station-photo',
                )}
                onClose={closeCurrentAlbumPicker}
                onSelect={album => {
                  if (
                    albumPickerRef.current !== albumPicker ||
                    album.userId !== currentUserId
                  )
                    return;
                  selectAlbumOperationSource({
                    kind: 'station-album',
                    id: album.id,
                    title: album.title,
                  });
                }}
              />
            ) : (
              <AlbumPhotoPickerSheet
                key={chatScope}
                titleRef={albumPickerTitle}
                token={token}
                userId={currentUserId}
                currentPhotoId={
                  contextRefs.find(ref => ref.kind === 'station-photo')?.id
                }
                palette={messagePalette}
                language={language}
                onClose={closeCurrentAlbumPicker}
                onSelect={photo => {
                  if (
                    albumPickerRef.current !== albumPicker ||
                    photo.userId !== currentUserId
                  )
                    return;
                  selectAlbumOperationSource({
                    kind: 'station-photo',
                    id: photo.id,
                    title:
                      photo.originalFilename ||
                      textFor(language, '所选照片', 'Selected photo'),
                  });
                }}
              />
            )}
          </ChatFullScreenSheet>
        ) : null}
        {comicPanel && token ? (
          <ChatFullScreenSheet
            id="chat-comic-workspace"
            backgroundColor={messagePalette.background}
            onRequestClose={closeComicPanel}
            onDismiss={comicPanel.restoreFocus}
          >
            {comicPanel.kind === 'detail' ? (
              <ComicDetailScreen
                key={`${chatScope}:${
                  comicPanel.comicId || comicPanel.preview?.id
                }`}
                token={token}
                titleRef={comicTitle}
                comicId={comicPanel.comicId}
                preview={comicPanel.preview}
                palette={messagePalette}
                language={language}
                onBack={closeComicPanel}
                onPublish={draftToPublish => {
                  if (comicPanelRef.current !== comicPanel) return;
                  setComicPanel(undefined);
                  onPublishComic?.(draftToPublish);
                }}
                onSave={async (_frameIndex, mediaAssetId) => {
                  if (comicPanelRef.current !== comicPanel) return;
                  await saveComicImageToLibrary({ token, mediaAssetId });
                }}
              />
            ) : comicPanel.kind === 'history' ? (
              <MyComicsScreen
                key={chatScope}
                token={token}
                titleRef={comicTitle}
                palette={messagePalette}
                language={language}
                onBack={closeComicPanel}
                onOpen={comicId => {
                  if (comicPanelRef.current !== comicPanel) return;
                  setComicPanel({
                    scope: chatScope,
                    kind: 'detail',
                    comicId,
                    fromHistory: true,
                    restoreFocus: comicPanel.restoreFocus,
                  });
                }}
              />
            ) : (
              <ComicSourcePickerSheet
                key={chatScope}
                token={token}
                titleRef={comicTitle}
                albums={albums}
                mediaAssets={mediaAssets}
                references={contextRefs}
                palette={messagePalette}
                language={language}
                onClose={closeComicPanel}
                onSelect={references => {
                  if (comicPanelRef.current !== comicPanel) return;
                  setContextRefs(references);
                  setComicPanel(undefined);
                }}
              />
            )}
          </ChatFullScreenSheet>
        ) : null}
        {referencePreview && token ? (
          <ChatFullScreenSheet
            id="chat-reference-preview"
            backgroundColor={messagePalette.background}
            onRequestClose={closeReferencePreview}
            onShow={() => {
              if (hasCurrentReferencePreview() && referencePreviewTitle.current)
                AccessibilityInfo.sendAccessibilityEvent(
                  referencePreviewTitle.current,
                  'focus',
                );
            }}
            onDismiss={() => {
              if (isCurrentReferenceScope()) referencePreview.restoreFocus?.();
            }}
          >
            <StationMediaPreviewScreen
              asset={referencePreview.asset}
              token={token}
              timestampMs={null}
              palette={messagePalette}
              language={language}
              titleRef={referencePreviewTitle}
              onBack={closeReferencePreview}
              onUnavailable={() => {
                if (closeReferencePreview())
                  onActionError(
                    textFor(
                      language,
                      '这张素材已不可用，请重新选择。',
                      'This media is unavailable. Choose it again.',
                    ),
                  );
              }}
              onActionMessage={message => {
                if (hasCurrentReferencePreview()) onActionError(message);
              }}
            />
          </ChatFullScreenSheet>
        ) : null}
        {canOpenCallOptions && callOptionsScope === chatScope ? (
          <ChatCallOptionsSheet
            key={chatScope}
            palette={messagePalette}
            language={language}
            reduceMotion={reduceMotion}
            voiceUnavailableReason={voiceCallUnavailableReason}
            onClose={() => setCallOptionsScope(undefined)}
            onDismiss={() => {
              if (chatScopeRef.current === chatScope)
                composerHandle.current?.focusToolsTrigger();
            }}
            onStartVoiceCall={
              onStartVoiceCall
                ? () => {
                    if (chatScopeRef.current !== chatScope) return;
                    setCallOptionsScope(undefined);
                    onStartVoiceCall();
                  }
                : undefined
            }
          />
        ) : null}
        {renderThreadSettings?.({
          visible: isThreadSettingsOpen,
          threadId: thread.id,
          muted: Boolean(thread.pendingMuted ?? thread.muted),
          palette: messagePalette,
          language,
          onClose: onCloseThreadSettings,
          onSetMuted,
          onClearHistory,
          token,
          groupId: thread.kind === 'group' ? thread.groupId : undefined,
          currentUserId,
          groupManagementEnabled: chatGroupManagementEnabled,
          groupJoinApprovalEnabled,
          groupMentionsEnabled,
          groupMemberMuteEnabled,
          groupReadReceipts: groupReceipts.supported
            ? {
                value: groupReceipts.preference?.shareReadReceipts,
                saving: groupReceipts.preferenceSaving,
                loading: groupReceipts.preferenceLoading,
                error: groupReceipts.preferenceError,
                onChange: groupReceipts.setSharing,
                onRetry: groupReceipts.retryPreference,
              }
            : undefined,
          groupAnnouncementReadEnabled,
          groupAnnouncementVersion: thread.groupAnnouncementVersion,
          groupAnnouncementSyncVersion,
          onGroupAnnouncementChanged,
          groupManagementRevision: thread.groupManagementRevision,
          groupMembershipStatus: groupMembership,
          groupDisbanded,
          searchFiltersEnabled: chatHistoryFiltersEnabled,
          historyRevision,
          deletedMessageIds: getDeletedMessageIds?.(thread.id),
          recalledMessageIds: recalledHistoryMessageIds,
          hasLeftGroup,
          onGroupLeft: revision => {
            if (revision === undefined) setLocallyLeftGroupScope(chatScope);
            return onGroupLeft?.(revision);
          },
          onGroupChanged,
          onOpenProfile: thread.peerAiId ? onOpenPeerProfile : undefined,
          onOpenMessage: canSearchHistory ? openHistoryMessage : undefined,
          onActionError,
        })}
        {groupPin.intent ? (
          <ChatGroupPinSheet
            palette={messagePalette}
            language={language}
            kind={groupPin.intent.kind}
            reduceMotion={reduceMotion}
            replacing={
              groupPin.intent.kind === 'set' && groupPin.intent.replacing
            }
            onCancel={groupPin.cancel}
            onConfirm={groupPin.confirm}
            onDismiss={confirmed => {
              if (!groupPin.isCurrent()) return;
              const target =
                (!confirmed &&
                  groupPin.intent?.kind === 'clear' &&
                  groupPin.intent.source === 'banner' &&
                  pinClearButton.current) ||
                chatBackButton.current;
              if (target)
                AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
            }}
          />
        ) : null}
        {token && activeReportTarget ? (
          <ReportReasonSheet
            key={activeReportTarget.id}
            palette={messagePalette}
            language={language}
            onClose={() =>
              setReportTarget(current =>
                current === activeReportTarget ? undefined : current,
              )
            }
            onSubmit={async reason => {
              if (!isCurrentReport()) return;
              const receipt = await reportApi.submit(
                'message',
                activeReportTarget.id,
                reason,
                token,
              );
              if (receipt?.ok !== true)
                throw new Error(
                  textFor(
                    language,
                    '未确认举报成功，请重试。',
                    'Report not confirmed. Try again.',
                  ),
                );
              if (isCurrentReport())
                onActionError(
                  textFor(language, '举报已提交', 'Report submitted'),
                );
            }}
          />
        ) : null}
        {deleteSelection ? (
          <ChatDeleteSheet
            key={historyScope}
            scope={historyScope}
            messages={deleteSelection.messages}
            palette={messagePalette}
            language={language}
            reduceMotion={reduceMotion}
            onClose={() =>
              setDeleteSelection(current =>
                current === deleteSelection ? undefined : current,
              )
            }
            onDismiss={() => {
              if (!isCurrentDeleteScope()) return;
              const target =
                (deleteSelection.batch && deleteButton.current) ||
                chatBackButton.current;
              if (target)
                AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
            }}
            onComplete={deletedIds => {
              if (!deleteSelection.batch) return;
              setMessageSelection(current => {
                if (current?.scope !== historyScope) return current;
                const ids = new Set(current.ids);
                deletedIds.forEach(id => ids.delete(id));
                return ids.size ? { scope: historyScope, ids } : undefined;
              });
            }}
            onDelete={async ids => {
              if (deleteSelection.batch) return batchDelete?.(ids) ?? [];
              await onDeleteMessage(ids[0]);
              return [{ messageId: ids[0], status: 'deleted' }];
            }}
          />
        ) : null}
        {forwardSelection && token && onForwardComplete ? (
          <ChatForwardRegistration
            key={historyScope}
            scope={historyScope}
            messages={forwardSelection.messages}
            sourcesAvailable={forwardSelection.messages.every(
              source =>
                !isReplyDeleted(source.id, source.historyRevision) &&
                !isReplyRecalled(source.id),
            )}
            threads={selectableForwardTargets(forwardTargets, thread.id)}
            requestKeys={forwardKeys.current}
            palette={messagePalette}
            language={language}
            onClose={(didForward, remainingMessageIds) => {
              setForwardSelection(current =>
                current === forwardSelection ? undefined : current,
              );
              if (!didForward || !forwardSelection.fromSelection) return;
              if (remainingMessageIds?.length) {
                setMessageSelection(current =>
                  current?.scope === historyScope
                    ? {
                        scope: historyScope,
                        ids: new Set(remainingMessageIds),
                      }
                    : current,
                );
              } else closeSelection();
            }}
            onSuccess={onForwardSuccess}
            onGroupMuteRejection={onGroupMuteRejection}
            onForward={async (source, destination, clientMessageId) => {
              const result = await messageApi.forwardMessage(
                thread.id,
                source.id,
                token,
                destination.id,
                clientMessageId,
              );
              if (isCurrentForwardHistory())
                onForwardComplete(destination, result.messages);
            }}
            onForwardMerged={
              chatMergedForwardEnabled
                ? async (sources, destination, clientMessageId) => {
                    const result = await messageApi.forwardMergedMessages(
                      thread.id,
                      sources.map(message => message.id),
                      token,
                      destination.id,
                      clientMessageId,
                    );
                    if (isCurrentForwardHistory())
                      onForwardComplete(destination, result.messages);
                  }
                : undefined
            }
          />
        ) : null}
        {canBrowseConversationImages &&
        conversationImages?.scope === historyScope &&
        token ? (
          <ChatImagePreviewRegistration
            key={`${historyScope}:${conversationImages.messageId}:${conversationImages.attachmentId}`}
            attachment={conversationImages.attachment}
            token={token}
            palette={messagePalette}
            language={language}
            reduceMotion={reduceMotion}
            onRemoved={() => setConversationImages(undefined)}
          >
            {onClose => (
              <ChatConversationImageViewer
                threadId={thread.id}
                historyRevision={historyRevision}
                token={token}
                origin={conversationImages}
                language={language}
                reduceMotion={reduceMotion}
                isUnavailable={isPinTargetUnavailable}
                onClose={onClose}
              />
            )}
          </ChatImagePreviewRegistration>
        ) : null}
      </View>
    </ChatPageVisibility.Provider>
  );
}

const taskStyles = StyleSheet.create({
  pendingTimeline: { opacity: 0 },
  butlerTimelineLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  composerStatusText: { paddingHorizontal: 16, paddingVertical: 6 },
  pairedGroupBanners: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pairedAnnouncement: {
    width: '43%',
    minWidth: 44,
    paddingHorizontal: 8,
    gap: 6,
    borderBottomWidth: 0,
    borderEndWidth: StyleSheet.hairlineWidth,
  },
  announcementBanner: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  announcementLabel: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '700' },
  groupReadonlyNotice: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  refresh: { minHeight: 44, padding: 12 },
  comicEntry: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 4,
    gap: 8,
  },
  comicContextChip: {
    minHeight: 36,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  comicContextChipRemove: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comicContextTitle: { flex: 1 },
  contextResetNotice: { paddingHorizontal: 16, paddingVertical: 8 },
});
