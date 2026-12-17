import { useChatTyping } from '../useChatTyping';
import { groupMuteNotice, useActiveGroupMute } from '../groupMemberMute';
import { useAIAssist } from '../../assist';
import { useAITasks } from '../../ai';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { GroupMentionInput } from '../../../models/api';
import {
  supportsAlbumChangeAdmission,
  supportsAlbumChanges,
} from '../../../services/aiContract';
import { useChatSpeech } from '../useChatSpeech';
import { useChatVoice } from '../useChatVoice';
import { textFor } from '../../../shared/i18n';
import {
  groupMembershipForThread,
  isDisbandedGroupThread,
  type ChatMessage,
} from '../../session';
import { rebaseGroupMentions } from '../groupMentions';
import { mergedForwardItemCount } from '../ChatMergedForward';
import { useGroupMessagePin } from '../useGroupMessagePin';
import { useChatMessageText } from '../useChatMessageText';
import { useReduceMotion } from '../../../shared/useReduceMotion';
import { usesAgentDispatch } from '../../../models/agentDispatch';
import { useTimelineHistory } from './useChatHistory';
import { useChatAttachments } from './useChatAttachments';
import { useChatDraftReferences } from './useChatDraftReferences';
import type { ChatScreenProps } from './chatScreenTypes';
import { useChatTimeline } from './ChatTimeline';
import { useTimelineSelection } from './ChatTimelineSelection';

export function useChatSession(screen: ChatScreenProps) {
  const {
    token,
    chatMessageText,
    voiceCallOpen = false,
    groupMentionsEnabled = false,
    groupMentionAllEnabled = false,
    onGroupMuteRejection,
    groupMessagePinEnabled = false,
    groupMessagePinSyncVersion,
    groupAnnouncementReadEnabled = false,
    receiptActive = true,
    typingActive = true,
    onTypingChange,
    language,
    currentUserId,
    thread,
    routeFocused = true,
    mergedForwardEntry,
    onInvalidateMergedForward,
    onBatchDeleteMessages,
    getDeletedMessageIds,
    onActionError,
    onRefreshThread,
    onLoadHistory,
    onForwardComplete,
    workspaceContribution,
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

  const timelineData = useChatTimeline({
    token,
    thread,
    professional,
    workspaceContribution,
    history,
  });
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
  const { canSearchHistory } = selectionActions;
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
  const { draftEdited } = draftContext;
  const { historyRevision, historyScope } = history;
  const { isReplyDeleted, isReplyRecalled, isPinTargetUnavailable } =
    attachments.reply;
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

  return {
    assist,
    professional,
    isComic,
    isAlbumAssistant,
    canReadAlbumChanges,
    canRequestAlbumChanges,
    setLocallyLeftGroupScope,
    visibleMessages,
    setVisibleMessages,
    chatScope,
    history,
    timelineData,
    composerDraft,
    setComposerDraft,
    setDraft,
    ordinaryAttachmentTarget,
    groupMembership,
    hasLeftGroup,
    groupDisbanded,
    mutedUntil,
    groupMuteBlockReason,
    announcementGroupId,
    groupDepartureLabel,
    groupCannotSend,
    mentionContext,
    canUseOrdinaryAttachments,
    ordinaryAttachmentsEnabled,
    editTyping,
    stopTyping,
    selectionActions,
    attachments,
    submitting,
    sendAttempt,
    draftContext,
    tasks,
    isSending,
    setIsSending,
    chatVoice,
    discardChatVoice,
    isRecognizingSpeech,
    speechCapture,
    startChatSpeech,
    finishLongSpeech,
    cancelChatSpeech,
    currentVoiceStatus,
    voiceRecordingId,
    chatScreenRef,
    reduceMotion,
    safeAreaInsets,
    selectedMessage,
    setSelectedMessage,
    messageText,
    groupPin,
    pinClearButton,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
