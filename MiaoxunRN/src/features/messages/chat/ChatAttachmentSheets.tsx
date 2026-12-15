import React from 'react';

import { displayText, textFor } from '../../../shared/i18n';
import { ChatConversationImageViewer } from '../ChatConversationImageViewer';
import { ChatImagePreviewRegistration } from '../ChatImagePreview';
import { ChatAttachmentReviewRegistration } from '../ChatAttachmentReviewRegistration';
import { ChatPhotoAlbum } from '../ChatPhotoAlbum';
import { ChatPhotoAlbumRegistration } from '../ChatPhotoAlbumRegistration';

import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatAttachments } from './useChatAttachments';
import type { ChatAttachmentActions } from './useChatAttachmentActions';

type ReviewProps = {
  screen: Pick<
    ChatScreenProps,
    'token' | 'chatOriginalImageEnabled' | 'language'
  >;
  attachments: ChatAttachments;
  actions: ChatAttachmentActions;
  routeFocused: boolean;
  draft: string;
  contextAccessWarning?: string;
  groupMuteBlockReason?: string;
  canUseOrdinaryAttachments: boolean;
  ordinaryAttachmentsEnabled: boolean;
  submitting: React.RefObject<boolean>;
  isSending: boolean;
  messagePalette: ChatScreenProps['palette'];
};

export function ChatAttachmentReviewSheet({
  screen,
  attachments,
  actions,
  routeFocused,
  draft,
  contextAccessWarning,
  groupMuteBlockReason,
  canUseOrdinaryAttachments,
  ordinaryAttachmentsEnabled,
  submitting,
  isSending,
  messagePalette,
}: ReviewProps) {
  const { token, chatOriginalImageEnabled = false, language } = screen;
  const { chatScope } = attachments.scope;
  const { mediaPickerScope, mediaPicker, photoAlbum, embeddedAlbumBack } =
    attachments.picker;
  const {
    chatAttachments,
    attachmentMessage,
    attachmentSendBlockReason,
    attachmentReviewScope,
    setAttachmentReviewScope,
    attachmentSendError,
    setAttachmentSendError,
    photoCaption,
    setPhotoCaption,
    photoReplyId,
    setPhotoReplyId,
    mediaDraft,
    imageSource,
    previewAttachments,
    removeAttachments,
    photoSelection,
    locationSelection,
  } = attachments.review;
  const { replyTarget } = attachments.reply;
  const { submitAttachments, pickChatAttachment } = actions;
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

  return attachmentReviewOpen ? (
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
        (photoSelection || locationSelection ? '' : contextAccessWarning || '')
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
        if (submitting.current || mediaPicker.current?.scope === chatScope)
          return false;
        mediaDraft.current = null;
        setAttachmentReviewScope(undefined);
        setAttachmentSendError('');
        removeAttachments(previewAttachments.map(item => item.clientKey)).catch(
          () => undefined,
        );
      }}
      onRemove={key => {
        if (submitting.current || mediaPicker.current?.scope === chatScope)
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
  );
}

type ImagePreviewProps = {
  screen: Pick<ChatScreenProps, 'token' | 'language' | 'thread'>;
  attachments: ChatAttachments;
  historyScope: string;
  historyRevision: number;
  reduceMotion: boolean;
  messagePalette: ChatScreenProps['palette'];
};

export function ChatImagePreview({
  screen,
  attachments,
  historyScope,
  historyRevision,
  reduceMotion,
  messagePalette,
}: ImagePreviewProps) {
  const { token, language, thread } = screen;
  const { isPinTargetUnavailable } = attachments.reply;
  const {
    canBrowseConversationImages,
    conversationImages,
    setConversationImages,
  } = attachments.images;
  return canBrowseConversationImages &&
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
  ) : null;
}
