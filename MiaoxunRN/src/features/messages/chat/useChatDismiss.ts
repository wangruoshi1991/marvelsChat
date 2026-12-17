import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, type View } from 'react-native';
import { confirm } from '../../../shared/dialog';
import { textFor } from '../../../shared/i18n';
import { useRequestCloseSheet } from '../../../shared/overlay/OverlayHost';
import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatSession } from './useChatSession';

export function useChatDismiss({
  screen,
  session,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
}) {
  const {
    language,
    thread,
    onBack,
    onActionError,
    onOpenAgentAccess,
    workspaceContribution,
  } = screen;
  const {
    assist,
    chatScope,
    composerDraft,
    ordinaryAttachmentTarget,
    hasLeftGroup,
    mutedUntil,
    stopTyping,
    selectionActions,
    attachments,
    draftContext,
    chatVoice,
    discardChatVoice,
    cancelChatSpeech,
    currentVoiceStatus,
    voiceRecordingId,
    selectedMessage,
  } = session;
  const { text: draft } = composerDraft;
  const { selection } = selectionActions;
  const { chatScopeRef, chatScopeActive } = attachments.scope;
  const { cancelPicker } = attachments.picker;
  const { directPhotoSending } = attachments.review;
  const { replyTarget } = attachments.reply;
  const {
    contentContext,
    contextRefs,
    workspaceContext,
    contextReset,
    preserveDraftForAccess,
  } = draftContext;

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

  return {
    closeChat,
    requestCloseChat,
    openAgentAccess,
    composerFocusRequest,
    setComposerFocusRequest,
    chatBackButton,
    requestCloseSheet,
    isChatInteractionBlocked,
  };
}

export type ChatDismiss = ReturnType<typeof useChatDismiss>;
