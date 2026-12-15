import type { AIContextReference } from '../../../models/aiTask';
import type React from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Keyboard, Text } from 'react-native';

import type {
  ChatAttachmentDTO,
  StationMediaAssetDTO,
} from '../../../models/api';
import { textFor } from '../../../shared/i18n';
import type { ChatMessage } from '../../session';
import type { ChatConversationImageViewer } from '../ChatConversationImageViewer';
import type { ChatPhotoExport } from '../../../services/chatPhotoLibrary';
import type { ChatMessageAttachmentAction } from '../ChatMessageAttachments';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import { stationContentApi } from '../../../services/api/stationContentApi';
import type { useTimelineHistory } from './useChatHistory';
import { failedAttachmentSendBlockReason } from '../chatAttachmentSendState';
import type { ChatScreenProps } from './chatScreenTypes';
import {
  useChatAttachments as useAttachmentDrafts,
  type ChatAttachmentDraft,
} from '../useChatAttachments';

export function readyAttachmentIds(uploads: ChatAttachmentDraft[]) {
  return uploads.flatMap(item =>
    item.status === 'ready' && item.id ? [item.id] : [],
  );
}

export function retryReplyId(message: ChatMessage): string | null {
  const reply = message.metadata?.replyTo;
  return reply &&
    typeof reply === 'object' &&
    'messageId' in reply &&
    typeof reply.messageId === 'string'
    ? reply.messageId
    : null;
}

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

type ReferencePreview = {
  scope: string;
  asset: Pick<StationMediaAssetDTO, 'id' | 'kind' | 'status'>;
  restoreFocus?: () => void;
};

type AttachmentOptions = {
  screen: Pick<
    ChatScreenProps,
    | 'thread'
    | 'token'
    | 'language'
    | 'currentUserId'
    | 'getDeletedMessageIds'
    | 'chatImageHistoryEnabled'
    | 'onActionError'
  >;
  chatScope: string;
  history: ReturnType<typeof useTimelineHistory>;
  canSearchHistory: boolean;
  routeFocused: boolean;
  canUseOrdinaryAttachments: boolean;
  ordinaryAttachmentsEnabled: boolean;
  reportGroupMuteRejection: (error: unknown) => void;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
};

function useReferencePreview(
  { token, language, onActionError }: AttachmentOptions['screen'],
  chatScope: string,
  routeFocused: boolean,
) {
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

  return {
    isCurrentReferenceScope,
    referencePreview,
    referencePreviewTitle,
    hasCurrentReferencePreview,
    closeReferencePreview,
    openContextReference,
  };
}

function useConversationImages(
  { chatImageHistoryEnabled = false, thread }: AttachmentOptions['screen'],
  historyScope: string,
  canSearchHistory: boolean,
) {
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

  const openImage = canBrowseConversationImages
    ? (
        messageId: string,
        photo: ChatAttachmentDTO,
        images: ChatAttachmentDTO[],
      ) => {
        Keyboard.dismiss();
        setConversationImages({
          scope: historyScope,
          messageId,
          attachmentId: photo.id,
          attachment: photo,
          images,
        });
      }
    : undefined;
  return {
    canBrowseConversationImages,
    conversationImages,
    setConversationImages,
    openImage,
  };
}

export function useChatAttachments({
  screen,
  chatScope,
  history,
  canSearchHistory,
  routeFocused,
  canUseOrdinaryAttachments,
  ordinaryAttachmentsEnabled,
  reportGroupMuteRejection,
  setDraft,
}: AttachmentOptions) {
  const {
    thread,
    token,
    currentUserId,
    language,
    onActionError,
    getDeletedMessageIds,
  } = screen;
  const { historyRevision, historyRevisionRef, historyScope } = history;
  const chatScopeRef = useRef(chatScope);
  chatScopeRef.current = chatScope;

  const pickerEpoch = useRef(0);
  const chatScopeActive = useRef(true);
  useEffect(() => {
    chatScopeActive.current = true;

    return () => {
      chatScopeActive.current = false;
      pickerEpoch.current += 1;
    };
  }, [chatScope]);

  const ordinaryAttachmentsEnabledRef = useRef(ordinaryAttachmentsEnabled);
  ordinaryAttachmentsEnabledRef.current = ordinaryAttachmentsEnabled;
  const chatAttachments = useAttachmentDrafts({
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

  const directPhotoSending = useRef<string | undefined>(undefined);

  const [attachmentAction, setAttachmentAction] = useState<{
    messageId: string;
    action: ChatMessageAttachmentAction;
  } | null>(null);

  const consumeAttachmentAction = useCallback(
    (consumed: ChatMessageAttachmentAction) => {
      setAttachmentAction(current =>
        current?.action === consumed ? null : current,
      );
    },
    [],
  );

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
    [getDeletedMessageIds, historyRevisionRef, thread.id],
  );
  const isPinTargetUnavailable = (id: string) =>
    isReplyDeleted(id, historyRevision) || isReplyRecalled(id);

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

  // The quoted message can disappear while the selected files are uploading.
  const validateReply = (replyId: string | null) => {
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
    else setReplyTarget(current => (current?.id === replyId ? null : current));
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

  const preview = useReferencePreview(screen, chatScope, routeFocused);
  const images = useConversationImages(screen, historyScope, canSearchHistory);
  const cancelPicker = useCallback(() => {
    pickerEpoch.current += 1;
    mediaPicker.current = null;
    setMediaPickerScope(undefined);
    setPhotoAlbum(undefined);
  }, []);
  useEffect(() => {
    directPhotoSending.current = undefined;
    mediaDraft.current = null;
    setReplyTarget(null);
  }, [token, currentUserId, thread.id]);

  return {
    scope: {
      chatScope,
      chatScopeRef,
      chatScopeActive,
      ordinaryAttachmentsEnabledRef,
    },
    picker: {
      pickerEpoch,
      mediaPicker,
      mediaPickerScope,
      setMediaPickerScope,
      photoAlbum,
      setPhotoAlbum,
      embeddedAlbumBack,
      cancelPicker,
    },
    review: {
      chatAttachments,
      attachmentMessage,
      attachmentSendBlockReason,
      attachmentReviewScope,
      setAttachmentReviewScope,
      attachmentReviewScopeRef,
      attachmentSendError,
      setAttachmentSendError,
      photoCaption,
      setPhotoCaption,
      photoReplyId,
      setPhotoReplyId,
      mediaDraft,
      consumeMediaDraft,
      imageSource,
      setImageSource,
      previewAttachments,
      removeAttachments,
      photoSelection,
      locationSelection,
      directPhotoSending,
    },
    reply: {
      validateReply,
      replyTarget,
      setReplyTarget,
      recalledHistoryMessageIds,
      isReplyRecalled,
      isReplyDeleted,
      isPinTargetUnavailable,
    },
    preview,
    images,
    attachmentAction,
    setAttachmentAction,
    consumeAttachmentAction,
  };
}

export type ChatAttachments = ReturnType<typeof useChatAttachments>;
