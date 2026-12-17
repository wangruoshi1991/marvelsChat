import type { AIAssistObjectReference } from '../../assist';
import { useCallback } from 'react';
import { Keyboard } from 'react-native';
import { voiceCallConflictCopy } from '../../../services/voiceCall/voiceCallResources';
import { chatVoiceMessageContent } from '../../../services/chatVoiceAudio';
import { displayText, textFor } from '../../../shared/i18n';
import { groupMentionsForSend } from '../groupMentions';
import { useChatAttachmentActions } from './useChatAttachmentActions';
import { useChatAttachmentTools } from './useChatAttachmentTools';
import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';
import type { ChatViewport } from './useChatViewport';

export function useChatSend({
  screen,
  session,
  dismiss,
  viewport,
  confirmMentionEveryone,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
  dismiss: ChatDismiss;
  viewport: ChatViewport;
  confirmMentionEveryone: (action: () => void) => void;
}) {
  const {
    voiceCallOpen = false,
    language,
    thread,
    onSend,
    onActionError,
  } = screen;
  const { scroll, sources, menu } = viewport;
  const { openAgentAccess } = dismiss;
  const {
    assist,
    professional,
    isAlbumAssistant,
    chatScope,
    composerDraft,
    setDraft,
    ordinaryAttachmentTarget,
    hasLeftGroup,
    groupMuteBlockReason,
    groupCannotSend,
    ordinaryAttachmentsEnabled,
    stopTyping,
    selectionActions,
    attachments,
    submitting,
    sendAttempt,
    draftContext,
    tasks,
    setIsSending,
    chatVoice,
    startChatSpeech,
  } = session;
  const { text: draft, mentions: draftMentions } = composerDraft;
  const { selection } = selectionActions;
  const { chatScopeRef, chatScopeActive, ordinaryAttachmentsEnabledRef } =
    attachments.scope;
  const { mediaPicker } = attachments.picker;
  const { attachmentReviewScopeRef } = attachments.review;
  const { replyTarget, setReplyTarget, isReplyDeleted, isReplyRecalled } =
    attachments.reply;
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
  } = draftContext;
  const { historyAnchor, follow, scrollToBottom } = scroll;
  const { previews } = sources;
  const { closeMessageMenu } = menu;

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
  const { pickChatAttachment } = attachmentActions;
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

  return {
    send,
    reportCallMicrophone,
    startVoiceMessage,
    startLongSpeech,
    openConversationAssistant,
    attachmentActions,
    stickers,
    handleComposerTool,
  };
}

export type ChatSendActions = ReturnType<typeof useChatSend>;
