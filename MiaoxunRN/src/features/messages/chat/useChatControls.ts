import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import type { ChatComposerHandle } from '../ChatComposer';
import { useGroupModeratedRecall } from '../useGroupModeratedRecall';
import { useChatKeyboard } from '../useChatKeyboard';
import { useChatBackGesture } from '../useChatBackGesture';
import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';
import type { ChatViewport } from './useChatViewport';

export function useChatControls({
  screen,
  session,
  dismiss,
  viewport,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
  dismiss: ChatDismiss;
  viewport: ChatViewport;
}) {
  const {
    token,
    showVoiceCallEntry = false,
    voiceCallOpen = false,
    groupModeratedRecallEnabled = false,
    openUnreadMention = false,
    receiptActive = true,
    language,
    currentUserId,
    thread,
    routeFocused = true,
    onRecallMessage,
    onActionError,
  } = screen;
  const {
    navigation,
    scroll,
    sources,
    callOptionsScope,
    setCallOptionsScope,
    receipts,
    windowSize,
    menu,
  } = viewport;
  const {
    closeChat,
    requestCloseChat,
    requestCloseSheet,
    isChatInteractionBlocked,
  } = dismiss;
  const {
    assist,
    setVisibleMessages,
    chatScope,
    history,
    hasLeftGroup,
    selectionActions,
    attachments,
    submitting,
    sendAttempt,
    setIsSending,
    currentVoiceStatus,
    reduceMotion,
    safeAreaInsets,
    selectedMessage,
    groupPin,
  } = session;
  const { historyScope, searchWindow, historyFocus } = history;
  const { selection, closeSelection, deleteSelection, resetSelection } =
    selectionActions;
  const { directPhotoSending } = attachments.review;
  const { isReplyDeleted, isReplyRecalled } = attachments.reply;
  const { referencePreview, closeReferencePreview } = attachments.preview;
  const { prepareLayoutChange } = scroll;
  const { comicPanel, closeComicPanel, albumPickerOpen } = sources;
  const { openChatPages } = receipts;
  const { returnToLatest } = navigation;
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
  }, [canOpenCallOptions, callOptionsScope, chatScope, setCallOptionsScope]);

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
  }, [
    token,
    currentUserId,
    thread.id,
    resetSelection,
    sendAttempt,
    submitting,
    setIsSending,
  ]);

  useEffect(() => {
    setVisibleMessages(thread.messages.slice(-12).map(message => message.id));
  }, [token, currentUserId, thread.id, thread.messages, setVisibleMessages]);

  const { surfaceStyle: keyboardSurfaceStyle } = useChatKeyboard({
    safeAreaBottom: safeAreaInsets.bottom,
    reduceMotion,
    onWillResize: prepareLayoutChange,
  });

  return {
    backGesture,
    chatSwipeStyle,
    composerHandle,
    canOpenCallOptions,
    backFromChat,
    moderatedRecall,
    keyboardSurfaceStyle,
  };
}

export type ChatControls = ReturnType<typeof useChatControls>;
