import { getCurrentLocation } from '../../../services/location';
import { isChatLocation } from '../../../services/chatLocation';
import type React from 'react';
import { useCallback, useRef } from 'react';

import type { GroupMentionInput } from '../../../models/api';
import type { useChatVoice } from '../useChatVoice';
import { appErrorText, textFor } from '../../../shared/i18n';
import type { ChatMessage } from '../../session';
import { groupMentionsForSend } from '../groupMentions';
import type { useChatScroll } from './useChatScroll';

import {
  releaseChatCameraPhoto,
  takeChatPhoto,
} from '../../../services/stationMediaPicker';
import {
  pickChatVideo,
  pickStationFile,
  releaseStationFile,
} from '../../../services/stationFilePicker';

import type { ChatScreenProps } from './chatScreenTypes';

import {
  type ChatAttachments,
  readyAttachmentIds,
  retryReplyId,
} from './useChatAttachments';
import type { ChatDraftContext } from './useChatDraftReferences';

type AttachmentActionOptions = {
  screen: Pick<
    ChatScreenProps,
    'language' | 'thread' | 'onSend' | 'onActionError'
  >;
  attachments: ChatAttachments;
  draftContext: ChatDraftContext;
  draft: string;
  draftMentions: GroupMentionInput[];
  hasLeftGroup: boolean;
  groupMuteBlockReason?: string;
  groupCannotSend: string;
  stopTyping: () => void;
  submitting: React.RefObject<boolean>;
  sendAttempt: React.RefObject<number>;
  setIsSending: (value: boolean) => void;
  chatVoice: Pick<ReturnType<typeof useChatVoice>, 'isBusy'>;
  confirmMentionEveryone: (action: () => void) => void;
  openAgentAccess?: () => void;
  scroll: Pick<
    ReturnType<typeof useChatScroll>,
    'historyAnchor' | 'follow' | 'scrollToBottom'
  >;
};

export function useChatAttachmentActions({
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
}: AttachmentActionOptions) {
  const { thread, onSend, language, onActionError } = screen;
  const { historyAnchor, follow, scrollToBottom } = scroll;
  const {
    chatScope,
    chatScopeRef,
    chatScopeActive,
    ordinaryAttachmentsEnabledRef,
  } = attachments.scope;
  const { pickerEpoch, setMediaPickerScope, mediaPicker, setPhotoAlbum } =
    attachments.picker;
  const {
    chatAttachments,
    attachmentMessage,
    attachmentSendBlockReason,
    attachmentReviewScope,
    setAttachmentReviewScope,
    attachmentReviewScopeRef,
    setAttachmentSendError,
    photoCaption,
    photoReplyId,
    mediaDraft,
    setImageSource,
    previewAttachments,
    removeAttachments,
    photoSelection,
    locationSelection,
    directPhotoSending,
    consumeMediaDraft,
  } = attachments.review;
  const { validateReply, isReplyDeleted, replyTarget } = attachments.reply;
  const { contextWarning, contextAccessWarning } = draftContext;
  const retrySend = (message: ChatMessage) => {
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
    const replyId = retryReplyId(message);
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
          message.metadata?.butlerContextReset === true ? true : undefined,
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
  };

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
    if (!validateReply(replyId)) return;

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
      const ids = readyAttachmentIds(uploads);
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
      if (!validateReply(replyId)) return;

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
      attachmentReviewScopeRef,
      chatScopeActive,
      chatScopeRef,
      ordinaryAttachmentsEnabledRef,
      submitting,
      mediaPicker,
      pickerEpoch,
      setMediaPickerScope,
      setPhotoAlbum,
      setAttachmentSendError,
      setImageSource,
      setAttachmentReviewScope,
    ],
  );
  return { retrySend, submitAttachments, pickChatAttachment };
}

export type ChatAttachmentActions = ReturnType<typeof useChatAttachmentActions>;
