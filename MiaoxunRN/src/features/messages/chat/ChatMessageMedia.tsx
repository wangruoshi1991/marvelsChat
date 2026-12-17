import { chatVoiceMessageContent } from '../../../services/chatVoiceAudio';
import React from 'react';
import { isChatLocationAttachment } from '../../../services/chatLocation';
import {
  ChatMessageAttachments,
  isCanonicalAttachment,
  isChatVoiceAttachment,
} from '../ChatMessageAttachments';
import type { ChatMessageItemProps } from './chatMessageItemTypes';
import type { MessagePresentation } from './useChatMessagePresentation';

export function messageMedia(
  { item, token }: ChatMessageItemProps,
  {
    replyTo,
    protectedDiscussion,
    ordinaryConversation,
    presentedMessageContent,
  }: MessagePresentation,
) {
  const messageAttachments =
    !item.deletedAt && Array.isArray(item.metadata?.attachments)
      ? item.metadata.attachments
      : [];
  const visibleAttachments = token
    ? messageAttachments
        .filter(
          attachment =>
            isCanonicalAttachment(attachment) ||
            isChatLocationAttachment(attachment),
        )
        .slice(0, 6)
    : [];
  const hasVisibleAttachment = visibleAttachments.some(
    attachment =>
      ['image', 'file', 'video', 'location'].includes(attachment.kind) ||
      isChatVoiceAttachment(attachment),
  );
  const isVoiceBubble =
    item.content === chatVoiceMessageContent &&
    visibleAttachments.some(isChatVoiceAttachment);
  const hasAttachmentOnlyBody =
    hasVisibleAttachment &&
    (isVoiceBubble ||
      !item.content.trim() ||
      (visibleAttachments.some(isChatLocationAttachment) &&
        ['[位置]', '[Location]'].includes(item.content.trim())));
  const pendingAttachmentOnly =
    Boolean(item.localStatus && item.metadata?.attachmentIds?.length) &&
    !item.content.trim() &&
    !hasVisibleAttachment;
  const standaloneAttachment =
    hasAttachmentOnlyBody &&
    !item.localStatus &&
    !replyTo &&
    !item.metadata?.contextRefs?.length &&
    !protectedDiscussion;
  const imageOnlyAttachments =
    visibleAttachments.length > 0 &&
    visibleAttachments.every(attachment => attachment.kind === 'image');
  const photoMessage =
    imageOnlyAttachments &&
    !item.localStatus &&
    !item.metadata?.contextRefs?.length &&
    !protectedDiscussion;
  const standaloneVoice =
    standaloneAttachment &&
    isVoiceBubble &&
    visibleAttachments.every(isChatVoiceAttachment);
  const sticker =
    token &&
    !item.deletedAt &&
    !item.recalledAt &&
    !item.localStatus &&
    item.metadata?.sticker &&
    typeof item.metadata.sticker.id === 'string' &&
    item.metadata.sticker.downloadPath ===
      `/api/custom-stickers/${item.metadata.sticker.id}/content`
      ? item.metadata.sticker
      : null;
  const mergedForward =
    token && !item.deletedAt && item.metadata?.mergedForward;
  const renderFlatSurface =
    photoMessage ||
    (!replyTo &&
      !item.metadata?.contextRefs?.length &&
      Boolean(standaloneAttachment || sticker));
  const ordinaryTextBubble =
    ordinaryConversation &&
    Boolean(presentedMessageContent.trim()) &&
    !hasVisibleAttachment &&
    !sticker &&
    !mergedForward &&
    !pendingAttachmentOnly &&
    !item.metadata?.contextRefs?.length;
  const compactBubble =
    ordinaryTextBubble || (ordinaryConversation && isVoiceBubble);

  return {
    messageAttachments,
    visibleAttachments,
    hasAttachmentOnlyBody,
    pendingAttachmentOnly,
    standaloneAttachment,
    photoMessage,
    standaloneVoice,
    sticker,
    mergedForward,
    renderFlatSurface,
    compactBubble,
  };
}

export function ChatMessageMedia({
  message,
  media,
  protectedDiscussion,
  ordinaryConversation,
  cardBackground,
  openAttachmentTools,
}: {
  message: ChatMessageItemProps;
  media: ReturnType<typeof messageMedia>;
  protectedDiscussion: boolean;
  ordinaryConversation: boolean;
  cardBackground: string;
  openAttachmentTools: React.ComponentProps<
    typeof ChatMessageAttachments
  >['onOpenMessageActions'];
}) {
  const {
    token,
    item,
    attachmentRef,
    palette,
    language,
    reduceMotion,
    attachmentAction,
    onOpenConversationImage,
    onAttachmentActionConsumed,
    onActionMessage,
    focused = false,
  } = message;
  const {
    mergedForward,
    messageAttachments,
    standaloneAttachment,
    photoMessage,
  } = media;
  return token && !mergedForward && messageAttachments.length ? (
    <ChatMessageAttachments
      ref={attachmentRef}
      attachments={messageAttachments}
      token={token}
      palette={palette}
      language={language}
      reduceMotion={reduceMotion}
      action={attachmentAction}
      onOpenConversationImage={
        !item.deletedAt &&
        !item.recalledAt &&
        !item.localStatus &&
        !protectedDiscussion &&
        !item.metadata?.workspaceContext?.nodeId &&
        !item.metadata?.agentWorkspace?.id
          ? onOpenConversationImage
          : undefined
      }
      onActionConsumed={onAttachmentActionConsumed}
      onActionMessage={onActionMessage}
      standalone={standaloneAttachment || photoMessage}
      focused={focused && (standaloneAttachment || photoMessage)}
      voiceBubbleBackground={ordinaryConversation ? cardBackground : undefined}
      onOpenMessageActions={openAttachmentTools}
    />
  ) : null;
}
