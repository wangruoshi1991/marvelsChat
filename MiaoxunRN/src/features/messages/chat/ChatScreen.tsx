import { createMobileQueryScope } from '../../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../../shared/query/useMobilePolling';
import { ChatPageVisibility } from '../ChatPageSurface';
import { useChatReceipts } from './useChatReceipts';
import { useChatTyping } from '../useChatTyping';
import { groupMuteNotice, useActiveGroupMute } from '../groupMemberMute';
import { useAIAssist, type AIAssistObjectReference } from '../../assist';
import { useAITasks } from '../../ai';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Platform,
  Text,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { confirm } from '../../../shared/dialog';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { GroupMentionInput } from '../../../models/api';
import {
  supportsAlbumChangeAdmission,
  supportsAlbumChanges,
} from '../../../services/aiContract';
import { useChatSpeech } from '../useChatSpeech';
import { useChatVoice } from '../useChatVoice';
import { voiceCallConflictCopy } from '../../../services/voiceCall/voiceCallResources';
import { chatVoiceMessageContent } from '../../../services/chatVoiceAudio';
import { displayText, publicPresenceText, textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import { isLightPalette } from '../../../shared/theme';
import { ChatHeader } from '../../../shared/ui';
import {
  groupMembershipForThread,
  isDisbandedGroupThread,
  type ChatMessage,
} from '../../session';
import { ChatComposer, type ChatComposerHandle } from '../ChatComposer';
import { ChatCallOptionsSheet } from '../ChatCallOptionsSheet';
import { groupMentionsForSend, rebaseGroupMentions } from '../groupMentions';
import { mergedForwardItemCount } from '../ChatMergedForward';
import { ChatGroupPinSheet } from '../ChatGroupMessagePin';
import { useGroupMessagePin } from '../useGroupMessagePin';
import { useGroupModeratedRecall } from '../useGroupModeratedRecall';
import { useChatMessageText } from '../useChatMessageText';
import { resolveMessagePalette } from '../messagePalette';
import { isThreadOnline } from '../messageUtils';
import { useChatKeyboard } from '../useChatKeyboard';
import { useReduceMotion } from '../../../shared/useReduceMotion';
import { useRequestCloseSheet } from '../../../shared/overlay/OverlayHost';
import { iosBackEdge } from '../../../shared/gestures/useIOSBackGesture';
import { useChatBackGesture } from '../useChatBackGesture';
import { usesAgentDispatch } from '../../../models/agentDispatch';
import { useChatScroll } from './useChatScroll';
import { useTimelineHistory, useHistoryNavigation } from './useChatHistory';
import { useUnreadMentionNavigation } from '../useUnreadMentionNavigation';
import { useChatAttachments } from './useChatAttachments';
import { useChatDraftReferences } from './useChatDraftReferences';
import { useChatAttachmentActions } from './useChatAttachmentActions';
import { useChatAttachmentTools } from './useChatAttachmentTools';
import { useChatSourcePicker, ChatSourceSheets } from './ChatSourcePicker';
import {
  ChatAttachmentReviewSheet,
  ChatImagePreview,
} from './ChatAttachmentSheets';
import { renderChatReferenceActions } from './ChatReferenceActions';

import type { ChatScreenProps } from './chatScreenTypes';
import { ChatTimeline, useChatTimeline } from './ChatTimeline';
import { ChatTimelineHeader } from './ChatTimelineSections';
import { ChatTimelineMenu, useTimelineMenu } from './ChatTimelineMenu';
import {
  TimelineSelectionBar,
  TimelineSelectionSheets,
  useTimelineSelection,
} from './ChatTimelineSelection';

export type { MessageTab, UserAvatarRenderer } from '../messageTypes';
export type {
  ComposerPreparationResult,
  ComposerToolTarget,
  ChatDraftSnapshot,
} from './chatScreenTypes';

export function ChatScreen(screen: ChatScreenProps) {
  const {
    token,
    chatMessageText,
    chatVideoEnabled = false,
    chatLocationEnabled = false,
    chatImageAIEnabled = false,
    onStartVoiceCall,
    showVoiceCallEntry = false,
    voiceCallUnavailableReason,
    voiceCallOpen = false,
    chatMessageReceipts,
    chatGroupMessageReceipts,
    chatHistoryFiltersEnabled = false,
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
    onOpenAgentAccess,
    onOpenWorkspace,
    onRefreshThread,
    onAlbumChangeApplied,
    onLoadHistory,
    forwardTargets = [],
    chatMergedForwardEnabled = false,
    onForwardComplete,
    onForwardSuccess,
    onPrepareComposerTool,
    workspaceContribution,
    onConfirmUIPreferences,
  } = screen;
  const assist = useAIAssist();
  const professional = usesAgentDispatch(thread.agentId);
  const isComic = thread.agentId === 'comic-diary' && thread.kind !== 'group';
  const isAlbumAssistant =
    thread.kind === 'agent' && thread.agentId === 'album-manager';
  const canReadAlbumChanges =
    isAlbumAssistant && supportsAlbumChanges(token || '');
  const canRequestAlbumChanges =
    isAlbumAssistant && supportsAlbumChangeAdmission(token || '');

  const [locallyLeftGroupScope, setLocallyLeftGroupScope] = useState<
    string | null
  >(null);

  const [visibleMessages, setVisibleMessages] = useState<string[]>(() =>
    thread.messages.slice(-12).map(message => message.id),
  );
  const chatScope = `${token || ''}:${currentUserId}:${thread.id}`;

  const history = useTimelineHistory({
    thread,
    chatScope,
    onLoadHistory,
    getDeletedMessageIds,
    language,
  });

  const {
    historyRevision,
    historyScope,
    searchWindow,
    status: historyRequest,
    historyFocus,
    setHistoryFocus,
    historyTarget,
  } = history;

  const timelineData = useChatTimeline({
    token,
    thread,
    professional,
    workspaceContribution,
    history,
  });
  const {
    timeline,
    historyIndex,
    contributionAgentId,
    butlerTimelineLoading,
    contributions,
    visibleMentionWindow,
    mentionMessageKey,
  } = timelineData;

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
  const selectionActions = useTimelineSelection({
    history,
    token,
    thread,
    language,
    onForwardComplete,
    onBatchDeleteMessages,
    onActionError,
    routeFocused,
    ordinaryAttachmentTarget,
  });
  const {
    selection,
    closeSelection,
    canSearchHistory,
    forwardSelection,
    deleteSelection,
    setMessageSelection,
    resetSelection,
    selectedMessages,
  } = selectionActions;

  const attachments = useChatAttachments({
    screen,
    chatScope,
    history,
    canSearchHistory,
    routeFocused,
    canUseOrdinaryAttachments,
    ordinaryAttachmentsEnabled,
    reportGroupMuteRejection,
    setDraft,
  });
  const { chatScopeRef, chatScopeActive, ordinaryAttachmentsEnabledRef } =
    attachments.scope;
  const { mediaPicker, mediaPickerScope, photoAlbum, cancelPicker } =
    attachments.picker;
  const {
    attachmentReviewScope,
    attachmentReviewScopeRef,
    attachmentMessage,
    previewAttachments,
    directPhotoSending,
  } = attachments.review;
  const {
    replyTarget,
    setReplyTarget,
    isReplyDeleted,
    isReplyRecalled,
    isPinTargetUnavailable,
    recalledHistoryMessageIds,
  } = attachments.reply;
  const { referencePreview, closeReferencePreview, openContextReference } =
    attachments.preview;
  const { attachmentAction, setAttachmentAction, consumeAttachmentAction } =
    attachments;

  const submitting = useRef(false);
  const sendAttempt = useRef(0);

  const draftContext = useChatDraftReferences({
    screen,
    attachments,
    professional,
    isAlbumAssistant,
    submitting,
    draft,
    draftMentions,
    setComposerDraft,
    setDraft,
  });
  const {
    contentContext,
    setContentContext,
    setContentContextTitle,
    contextRefs,
    setContextRefs,
    contextRefsRef,
    assistSource,
    setAssistSource,
    workspaceContext,
    setContextResetNotice,
    draftEdited,
    continuingClarification,
    contextReset,
    contextGeneration,
    contextAccessWarning,
    preserveDraftForAccess,
    restoreWorkspaceContext,
    selectPreviewContext,
    editWorkspaceDiscussion,
    editAgentMessage,
    editFailedMention,
  } = draftContext;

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

  const messageText = useChatMessageText({
    scope: chatScope,
    thread,
    token,
    language,
    availability: chatMessageText,
  });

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

  const closeChat = useCallback(() => {
    cancelPicker();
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
    cancelPicker,
    contextReset,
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

  const chatBackButton = useRef<View>(null);
  const requestCloseSheet = useRequestCloseSheet();

  const isChatInteractionBlocked =
    assist.isActive || Boolean(selectedMessage) || Boolean(selection);

  const scroll = useChatScroll({
    token,
    currentUserId,
    thread,
    timeline,
    historyScope,
    searchWindow,
    historyTarget,
    historyIndex,
    onLoadHistory,
    mentionMessageKey,
    openUnreadMention,
    isChatInteractionBlocked,
    isThreadSettingsOpen,
    workspaceContribution,
    contributionAgentId,
    butlerTimelineLoading,
    contributionHistoryLoaded: contributions.historyLoaded,
  });

  const {
    listRef,
    listScope,
    latestPlacement,
    placedLatest,
    awaitingInitialContent,
    hideInitialTimeline,
    showButlerTimelineLoading,
    initialTimelineHidden,
    isCurrentLatestPlacement,
    historyAnchor,
    liveScrollIntent,
    prepareLayoutChange,
    follow,
    pauseFollowing,
    scrollToBottom,
  } = scroll;

  const sources = useChatSourcePicker({
    screen,
    attachments,
    draftContext,
    isComic,
    canRequestAlbumChanges,
    receiptActive,
    routeFocused,
    visibleMessages,
    submitting,
    isChatInteractionBlocked,
    prepareLayoutChange,
  });
  const {
    comicPanel,
    openComicPanel,
    closeComicPanel,
    albumPickerOpen,
    previews,
    selectAlbumOperationSource,
    openAlbumOperationPicker,
  } = sources;
  const [mentionViewport, setMentionViewport] = useState<{
    scope: string;
    ids: string[];
  }>();
  const [callOptionsScope, setCallOptionsScope] = useState<string>();
  const receiptInteractive =
    !receiptObscured &&
    !isThreadSettingsOpen &&
    !hasLeftGroup &&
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
  const receipts = useChatReceipts({
    thread,
    messages: history.visibleMessages,
    token,
    currentUserId,
    chatMessageReceipts,
    chatGroupMessageReceipts,
    receiptScope,
    receiptActive,
    isThreadSettingsOpen,
    activeMembership: groupMembership === 'active',
    routeFocused,
    receiptInteractive,
    liveTimeline:
      !searchWindow &&
      historyFocus?.scope !== historyScope &&
      !historyRequest?.request.around &&
      !workspaceContribution &&
      !openUnreadMention,
    listRef,
    latestPlacement,
    placedLatest,
    isCurrentLatestPlacement,
    initialTimelineHidden,
    awaitingInitialContent,
    timelineHidden: hideInitialTimeline || showButlerTimelineLoading,
    onTimelineReadable,
    onReadVisibleMessages,
    onVisibleMessages:
      isComic || canReadAlbumChanges ? setVisibleMessages : undefined,
    onMentionViewport: visibleMentionWindow ? setMentionViewport : undefined,
  });
  const {
    openChatPages,
    reportChatPageVisibility,
    readForeground,
    canRead,
    canReadNow,
    groupReceipts,
  } = receipts;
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
      searchWindow?.messageId === id &&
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

  const windowSize = useWindowDimensions();
  const messagePalette = useMemo(
    () => resolveMessagePalette(palette),
    [palette],
  );
  const isDarkPalette = !isLightPalette(messagePalette);
  const canConfigureThread =
    Boolean(thread.peerUserId) || thread.kind === 'group';

  const startSelection = (source: ChatMessage) => {
    stopTyping();
    Keyboard.dismiss();
    pauseFollowing();
    if (isReplyDeleted(source.id, source.historyRevision)) return;
    setMessageSelection({ scope: historyScope, ids: new Set([source.id]) });
  };
  const navigation = useHistoryNavigation({
    history,
    historyIndex,
    threadId: thread.id,
    language,
    getDeletedMessageIds,
    recalledHistoryMessageIds,
    isPinTargetUnavailable,
    isChatActive: () =>
      chatScopeActive.current && chatScopeRef.current === chatScope,
    onActionError,
    onLoadHistory,
    onRefreshThread,
    scroll,
    isChatInteractionBlocked,
    openUnreadMention,
    onUnreadMentionReturnToLatest,
  });
  const { openHistoryMessage, returnToLatest } = navigation;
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
  const menu = useTimelineMenu({
    chatScope,
    chatScopeActive,
    chatScopeRef,
    menuScope: routeFocused ? listScope : undefined,
    selectedMessage,
    setSelectedMessage,
    isReplyDeleted,
    recalledHistoryMessageIds,
    fontScale: windowSize.fontScale,
  });
  const { closeMessageMenu } = menu;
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

  useEffect(() => {
    if (assist.isActive) {
      closeMessageMenu();
      resetChatSwipe();
    }
  }, [assist.isActive, closeMessageMenu, resetChatSwipe]);

  useEffect(() => {
    sendAttempt.current += 1;
    submitting.current = false;
    setIsSending(false);
    resetSelection();
  }, [token, currentUserId, thread.id, resetSelection]);

  useEffect(() => {
    setVisibleMessages(thread.messages.slice(-12).map(message => message.id));
  }, [token, currentUserId, thread.id, thread.messages]);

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

  const attachmentActions = useChatAttachmentActions({
    screen,
    attachments,
    draftContext,
    draft,
    draftMentions,
    hasLeftGroup,
    groupMuteBlockReason,
    groupCannotSend,
    stopTyping,
    submitting,
    sendAttempt,
    setIsSending,
    chatVoice,
    confirmMentionEveryone,
    openAgentAccess,
    scroll,
  });
  const { retrySend, pickChatAttachment } = attachmentActions;
  const { stickers, handleComposerTool } = useChatAttachmentTools({
    screen,
    attachments,
    draftContext,
    pickChatAttachment,
    isAlbumAssistant,
    setDraft,
    ordinaryAttachmentTarget,
    hasLeftGroup,
    submitting,
    openConversationAssistant,
  });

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

              <ChatTimelineHeader
                thread={thread}
                language={language}
                token={token}
                onOpenGroupAnnouncement={onOpenGroupAnnouncement}
                onAuthorizeAlbumAI={onAuthorizeAlbumAI}
                onActionError={onActionError}
                messagePalette={messagePalette}
                announcementGroupId={announcementGroupId}
                selection={Boolean(selection)}
                groupPin={groupPin}
                pinClearButton={pinClearButton}
                history={history}
                openHistoryMessage={openHistoryMessage}
                preserveDraftForAccess={preserveDraftForAccess}
                openUnreadMention={openUnreadMention}
                unreadMention={unreadMention}
                onOpenComics={
                  isComic
                    ? restoreFocus =>
                        openComicPanel({
                          scope: chatScope,
                          kind: 'history',
                          restoreFocus,
                        })
                    : undefined
                }
              />

              <ChatTimeline
                palette={palette}
                onLoadHistory={onLoadHistory}
                onRefreshThread={onRefreshThread}
                onAlbumChangeApplied={onAlbumChangeApplied}
                data={timelineData}
                history={history}
                navigation={navigation}
                scroll={scroll}
                receipts={receipts}
                menu={menu}
                actions={selectionActions}
                tasks={tasks}
                previews={previews}
                messageText={messageText}
                chatScope={chatScope}
                isComic={isComic}
                isSending={isSending}
                submitting={submitting}
                receiptActive={receiptActive}
                canReadAlbumChanges={canReadAlbumChanges}
                albumPickerOpen={albumPickerOpen}
                visibleMessages={visibleMessages}
                isChatInteractionBlocked={isChatInteractionBlocked}
                assistActive={assist.isActive}
                openUnreadMention={openUnreadMention}
                onOpenComic={sources.openComicPreview}
                onSelectContext={selectPreviewContext}
                openContextReference={openContextReference}
                attachmentAction={attachmentAction}
                onOpenImage={attachments.images.openImage}
                messageProps={{
                  palette: messagePalette,
                  language,
                  thread,
                  agents,
                  token,
                  currentUserId,
                  currentUserName,
                  currentUserAvatarConfig,
                  isDarkPalette,
                  reduceMotion,
                  renderUserAvatar,
                  chatImageAIEnabled,
                  onOpenMergedForward,
                  isReplySourceDeleted: isPinTargetUnavailable,
                  onAttachmentActionConsumed: consumeAttachmentAction,
                  onActionMessage: onActionError,
                  albumResultPreviewActive: routeFocused,
                  onConfirmUIPreferences,
                  onSelectAlbumResultPhoto:
                    canRequestAlbumChanges &&
                    receiptActive &&
                    !isChatInteractionBlocked
                      ? selectAlbumOperationSource
                      : undefined,
                  onOpenAgentAccess: openAgentAccess,
                  onOpenWorkspace,
                  onRestoreWorkspaceContext: restoreWorkspaceContext,
                  onEditWorkspaceDiscussion: editWorkspaceDiscussion,
                  onEditAgentMessage: editAgentMessage,
                  onEditFailedMention: mentionContext
                    ? editFailedMention
                    : undefined,
                  onRetrySend: retrySend,
                }}
              >
                <ChatTimelineMenu
                  token={token}
                  language={language}
                  currentUserId={currentUserId}
                  onActionError={onActionError}
                  onRecallMessage={onRecallMessage}
                  messagePalette={messagePalette}
                  menu={menu}
                  actions={selectionActions}
                  groupPin={groupPin}
                  moderatedRecall={moderatedRecall}
                  messageText={messageText}
                  ordinaryAttachmentTarget={ordinaryAttachmentTarget}
                  startSelection={startSelection}
                  stopTyping={stopTyping}
                  setAttachmentAction={setAttachmentAction}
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
                />
              </ChatTimeline>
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
              <TimelineSelectionBar
                actions={selectionActions}
                language={language}
                messagePalette={messagePalette}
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
                {...stickers}
                quickCommands={
                  thread.agentId === 'miaoxun-butler'
                    ? ['生成今日待办', '今晚只提醒紧急事项', '同步相关 Agent']
                    : undefined
                }
                workspaceActions={renderChatReferenceActions({
                  screen,
                  professional,
                  draft,
                  messagePalette,
                  isComic,
                  draftContext,
                  setReplyTarget,
                })}
                contextAccessWarning={contextAccessWarning}
                onOpenAgentAccess={openAgentAccess}
                onOpenContextReference={openContextReference}
                onRemoveContextReference={draftContext.removeContextReference}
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
        <ChatAttachmentReviewSheet
          screen={screen}
          attachments={attachments}
          actions={attachmentActions}
          routeFocused={routeFocused}
          draft={draft}
          contextAccessWarning={contextAccessWarning}
          groupMuteBlockReason={groupMuteBlockReason}
          canUseOrdinaryAttachments={canUseOrdinaryAttachments}
          ordinaryAttachmentsEnabled={ordinaryAttachmentsEnabled}
          submitting={submitting}
          isSending={isSending}
          messagePalette={messagePalette}
        />

        <ChatSourceSheets
          screen={screen}
          attachments={attachments}
          draftContext={draftContext}
          sources={sources}
          composerHandle={composerHandle}
          messagePalette={messagePalette}
        />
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

        <TimelineSelectionSheets
          actions={selectionActions}
          language={language}
          messagePalette={messagePalette}
          token={token}
          thread={thread}
          onForwardSuccess={onForwardSuccess}
          onForwardComplete={onForwardComplete}
          onDeleteMessage={onDeleteMessage}
          onActionError={onActionError}
          onGroupMuteRejection={onGroupMuteRejection}
          chatMergedForwardEnabled={chatMergedForwardEnabled}
          forwardTargets={forwardTargets}
          reduceMotion={reduceMotion}
          chatBackButton={chatBackButton}
          isReplyDeleted={isReplyDeleted}
          isReplyRecalled={isReplyRecalled}
        />
        <ChatImagePreview
          screen={screen}
          attachments={attachments}
          historyScope={historyScope}
          historyRevision={historyRevision}
          reduceMotion={reduceMotion}
          messagePalette={messagePalette}
        />
      </View>
    </ChatPageVisibility.Provider>
  );
}

const taskStyles = StyleSheet.create({
  composerStatusText: { paddingHorizontal: 16, paddingVertical: 6 },

  groupReadonlyNotice: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
