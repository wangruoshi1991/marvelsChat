import { createMobileQueryScope } from '../../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../../shared/query/useMobilePolling';
import { useChatReceipts } from './useChatReceipts';
import { useMemo, useRef, useState } from 'react';
import { Keyboard, useWindowDimensions } from 'react-native';
import { isLightPalette } from '../../../shared/theme';
import type { ChatMessage } from '../../session';
import { resolveMessagePalette } from '../messagePalette';
import { useChatScroll } from './useChatScroll';
import { useHistoryNavigation } from './useChatHistory';
import { useUnreadMentionNavigation } from '../useUnreadMentionNavigation';
import { useChatSourcePicker } from './ChatSourcePicker';
import type { ChatScreenProps } from './chatScreenTypes';
import { useTimelineMenu } from './ChatTimelineMenu';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';

export function useChatViewport({
  screen,
  session,
  dismiss,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
  dismiss: ChatDismiss;
}) {
  const {
    token,
    chatMessageReceipts,
    chatGroupMessageReceipts,
    openUnreadMention = false,
    onUnreadMentionRead,
    onUnreadMentionReturnToLatest,
    receiptActive = true,
    receiptObscured = false,
    receiptScope,
    onTimelineReadable,
    onReadVisibleMessages,
    palette,
    language,
    currentUserId,
    thread,
    routeFocused = true,
    getDeletedMessageIds,
    onActionError,
    threadSettingsOpen: isThreadSettingsOpen = false,
    onRefreshThread,
    onLoadHistory,
    workspaceContribution,
  } = screen;
  const { isChatInteractionBlocked } = dismiss;
  const {
    isComic,
    isAlbumAssistant,
    canReadAlbumChanges,
    canRequestAlbumChanges,
    visibleMessages,
    setVisibleMessages,
    chatScope,
    history,
    timelineData,
    groupMembership,
    hasLeftGroup,
    stopTyping,
    selectionActions,
    attachments,
    submitting,
    draftContext,
    selectedMessage,
    setSelectedMessage,
    groupPin,
  } = session;
  const {
    status: historyRequest,
    historyRevision,
    historyScope,
    searchWindow,
    historyFocus,
    setHistoryFocus,
    historyTarget,
  } = history;
  const {
    timeline,
    historyIndex,
    contributionAgentId,
    butlerTimelineLoading,
    contributions,
    visibleMentionWindow,
    mentionMessageKey,
  } = timelineData;
  const { forwardSelection, deleteSelection, setMessageSelection } =
    selectionActions;
  const { chatScopeRef, chatScopeActive } = attachments.scope;
  const { mediaPickerScope, photoAlbum } = attachments.picker;
  const { attachmentReviewScope, attachmentMessage } = attachments.review;
  const { isReplyDeleted, isPinTargetUnavailable, recalledHistoryMessageIds } =
    attachments.reply;
  const { referencePreview } = attachments.preview;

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
    pauseFollowing,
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
  const { comicPanel, albumPickerOpen } = sources;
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
  const { readForeground, canRead, canReadNow } = receipts;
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

  return {
    scroll,
    sources,
    callOptionsScope,
    setCallOptionsScope,
    receipts,
    unreadMention,
    windowSize,
    messagePalette,
    isDarkPalette,
    canConfigureThread,
    startSelection,
    navigation,
    menu,
  };
}

export type ChatViewport = ReturnType<typeof useChatViewport>;
