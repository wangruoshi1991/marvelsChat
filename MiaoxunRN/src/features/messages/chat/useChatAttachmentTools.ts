import { isContextReference } from '../../../models/aiTask';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { textFor } from '../../../shared/i18n';
import type { ComposerTool } from '../ChatComposer';
import { customStickerApi } from '../../../services/api/customStickerApi';
import type { CustomStickerDTO } from '../../../models/api';
import { createIdempotencyKey } from '../../../shared/createIdempotencyKey';

import { pickStationPhotoFromLibrary } from '../../../services/stationMediaPicker';

import type { ChatScreenProps, ComposerToolTarget } from './chatScreenTypes';
import type { ChatAttachments } from './useChatAttachments';
import type { ChatDraftContext } from './useChatDraftReferences';
import type { ChatAttachmentActions } from './useChatAttachmentActions';

type ToolOptions = {
  screen: Pick<
    ChatScreenProps,
    | 'token'
    | 'chatLocationEnabled'
    | 'language'
    | 'currentUserId'
    | 'thread'
    | 'onActionError'
    | 'onPrepareComposerTool'
  >;
  attachments: ChatAttachments;
  draftContext: ChatDraftContext;
  pickChatAttachment: ChatAttachmentActions['pickChatAttachment'];
  isAlbumAssistant: boolean;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  ordinaryAttachmentTarget: boolean;
  hasLeftGroup: boolean;
  submitting: React.RefObject<boolean>;
  openConversationAssistant: () => void;
};

function useCustomStickers({
  screen,
  attachments,
  ordinaryAttachmentTarget,
  hasLeftGroup,
}: Pick<
  ToolOptions,
  'screen' | 'attachments' | 'ordinaryAttachmentTarget' | 'hasLeftGroup'
>) {
  const { token, currentUserId, onActionError } = screen;
  const {
    chatScope,
    chatScopeRef,
    chatScopeActive,
    ordinaryAttachmentsEnabledRef,
  } = attachments.scope;
  const { pickerEpoch } = attachments.picker;
  const [customStickers, setCustomStickers] = useState<CustomStickerDTO[]>([]);
  const [customStickerState, setCustomStickerState] = useState<
    'idle' | 'loading' | 'uploading' | 'error'
  >('idle');
  const [customStickerDeletingIds, setCustomStickerDeletingIds] = useState<
    string[]
  >([]);
  const [customStickerReload, setCustomStickerReload] = useState(0);
  const customStickerErrorReporter = useRef(onActionError);
  customStickerErrorReporter.current = onActionError;

  useEffect(() => {
    setCustomStickerDeletingIds([]);
  }, [chatScope]);
  useEffect(() => {
    if (!token || !ordinaryAttachmentTarget || hasLeftGroup) {
      setCustomStickers([]);
      setCustomStickerState('idle');
      return;
    }
    let active = true;
    setCustomStickers([]);
    setCustomStickerState('loading');
    customStickerApi
      .list(token)
      .then(items => {
        if (active) {
          setCustomStickers(items);
          setCustomStickerState('idle');
        }
      })
      .catch(error => {
        if (active) {
          setCustomStickerState('error');
          customStickerErrorReporter.current(
            error instanceof Error
              ? error.message
              : '自定义表情读取失败，请重试。',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [
    chatScope,
    currentUserId,
    customStickerReload,
    hasLeftGroup,
    ordinaryAttachmentTarget,
    token,
  ]);

  const uploadCustomSticker = useCallback(async () => {
    if (!token || !ordinaryAttachmentTarget || hasLeftGroup) return;
    const origin = chatScope;
    const epoch = ++pickerEpoch.current;
    const scopeIsCurrent = () =>
      chatScopeActive.current &&
      ordinaryAttachmentsEnabledRef.current &&
      chatScopeRef.current === origin;
    try {
      const picked = await pickStationPhotoFromLibrary();
      if (!scopeIsCurrent() || pickerEpoch.current !== epoch) return;
      if (!picked) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(picked.mimeType))
        throw new Error('仅支持 JPEG、PNG 或 WebP 图片。');
      setCustomStickerState('uploading');
      const sticker = await customStickerApi.upload({
        token,
        uri: picked.uri,
        mimeType: picked.mimeType,
        idempotencyKey: createIdempotencyKey(),
      });
      if (!scopeIsCurrent()) return;
      setCustomStickers(current => [
        sticker,
        ...current.filter(item => item.id !== sticker.id),
      ]);
      setCustomStickerState('idle');
    } catch (error) {
      if (!scopeIsCurrent()) return;
      setCustomStickerState('error');
      onActionError(
        error instanceof Error ? error.message : '自定义表情上传失败，请重试。',
      );
    }
  }, [
    chatScope,
    hasLeftGroup,
    onActionError,
    ordinaryAttachmentTarget,
    token,
    chatScopeActive,
    chatScopeRef,
    ordinaryAttachmentsEnabledRef,
    pickerEpoch,
  ]);

  const deleteCustomSticker = useCallback(
    async (stickerId: string) => {
      if (!token) return;
      const origin = chatScope;
      const scopeIsCurrent = () =>
        chatScopeActive.current &&
        ordinaryAttachmentsEnabledRef.current &&
        chatScopeRef.current === origin;
      if (!scopeIsCurrent()) return;
      setCustomStickerDeletingIds(current =>
        current.includes(stickerId) ? current : [...current, stickerId],
      );
      try {
        await customStickerApi.delete(stickerId, token);
        if (!scopeIsCurrent()) return;
        setCustomStickers(current =>
          current.filter(item => item.id !== stickerId),
        );
      } catch (error) {
        if (!scopeIsCurrent()) return;
        onActionError(
          error instanceof Error
            ? error.message
            : '自定义表情删除失败，请重试。',
        );
      } finally {
        if (scopeIsCurrent())
          setCustomStickerDeletingIds(ids =>
            ids.filter(item => item !== stickerId),
          );
      }
    },
    [
      chatScope,
      onActionError,
      token,
      chatScopeActive,
      chatScopeRef,
      ordinaryAttachmentsEnabledRef,
    ],
  );

  return {
    customStickers,
    customStickerState,
    customStickerDeletingIds,
    onRetryCustomStickers: () => {
      if (customStickerState === 'error')
        setCustomStickerReload(current => current + 1);
    },
    onUploadCustomSticker: () => {
      uploadCustomSticker().catch(() => undefined);
    },
    onDeleteCustomSticker: (stickerId: string) =>
      deleteCustomSticker(stickerId).catch(() => undefined),
  };
}

export function useChatAttachmentTools({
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
}: ToolOptions) {
  const stickers = useCustomStickers({
    screen,
    attachments,
    ordinaryAttachmentTarget,
    hasLeftGroup,
  });
  const {
    chatLocationEnabled = false,
    language,
    thread,
    onActionError,
    onPrepareComposerTool,
  } = screen;
  const { chatScope, chatScopeRef, chatScopeActive } = attachments.scope;
  const { setAttachmentReviewScope, previewAttachments } = attachments.review;
  const { pickerEpoch, setMediaPickerScope, mediaPicker } = attachments.picker;
  const { setContextRefs, contextRefsRef, draftEdited } = draftContext;
  const handleComposerTool = useCallback(
    (tool: ComposerTool) => {
      if (
        !chatScopeActive.current ||
        chatScopeRef.current !== chatScope ||
        submitting.current ||
        mediaPicker.current?.scope === chatScope
      )
        return;
      if (tool === '妙猜猜') {
        openConversationAssistant();
        return;
      }
      const target: ComposerToolTarget = {
        threadId: thread.id,
        kind: thread.kind,
        agentId:
          thread.kind === 'agent' ? thread.agentId || undefined : undefined,
      };
      if (
        ordinaryAttachmentTarget &&
        (tool === '相册' ||
          tool === '拍摄' ||
          tool === '文件' ||
          tool === '视频' ||
          (tool === '位置' && chatLocationEnabled))
      ) {
        if (previewAttachments.length) setAttachmentReviewScope(chatScope);
        else pickChatAttachment(tool);
        return;
      }
      if (
        isAlbumAssistant &&
        tool !== '位置' &&
        contextRefsRef.current.some(ref => ref.kind === 'station-album')
      ) {
        onActionError(
          textFor(
            language,
            '已限定检索相册，请先移除相册引用再添加其他素材。',
            'An album is selected for search. Remove its reference before adding other material.',
          ),
        );
        return;
      }
      if (!onPrepareComposerTool) {
        onActionError(
          textFor(
            language,
            `“${tool}”功能暂未接通，请使用已提供的入口。`,
            `“${tool}” is not connected yet. Please use an available entry point.`,
          ),
        );
        return;
      }
      if (tool !== '位置' && contextRefsRef.current.length >= 6) {
        onActionError(
          textFor(
            language,
            '最多选择6份素材，请先移除一份。',
            'Select at most six sources. Remove one first.',
          ),
        );
        return;
      }
      const request = { scope: chatScope, epoch: ++pickerEpoch.current };
      const isCurrent = () =>
        chatScopeActive.current &&
        chatScopeRef.current === request.scope &&
        mediaPicker.current === request &&
        pickerEpoch.current === request.epoch;
      mediaPicker.current = request;
      setMediaPickerScope(chatScope);
      const prepare = async () => {
        try {
          const result = await onPrepareComposerTool(tool, target);
          if (!isCurrent() || !result) return;
          const reference = 'kind' in result ? result : result.reference;
          if (reference && !isContextReference(reference)) {
            throw new Error('附件引用无效，请重试。');
          }
          if ('draftText' in result && result.draftText?.trim()) {
            draftEdited.current = true;
            const addition = result.draftText.trim();
            setDraft(current =>
              current.trim() ? `${current.trim()}\n${addition}` : addition,
            );
          }
          if (!reference) return;
          draftEdited.current = true;
          const current = contextRefsRef.current;
          if (
            current.some(
              item => item.kind === reference.kind && item.id === reference.id,
            )
          )
            return;
          if (current.length >= 6) {
            onActionError(
              textFor(
                language,
                '最多选择6份素材，请先移除一份。',
                'Select at most six sources. Remove one first.',
              ),
            );
            return;
          }
          contextRefsRef.current = [...current, { ...reference }];
          setContextRefs(contextRefsRef.current);
        } catch (error) {
          if (!isCurrent()) return;
          onActionError(
            error instanceof Error
              ? error.message
              : textFor(
                  language,
                  '附件处理失败，请重试。',
                  'Attachment failed. Try again.',
                ),
          );
        } finally {
          if (mediaPicker.current === request) {
            mediaPicker.current = null;
            if (
              chatScopeActive.current &&
              chatScopeRef.current === request.scope
            )
              setMediaPickerScope(undefined);
          }
        }
      };
      prepare();
    },
    [
      language,
      onActionError,
      onPrepareComposerTool,
      openConversationAssistant,
      thread.id,
      thread.kind,
      thread.agentId,
      isAlbumAssistant,
      ordinaryAttachmentTarget,
      chatScope,
      chatLocationEnabled,
      pickChatAttachment,
      previewAttachments.length,
      setDraft,
      chatScopeActive,
      chatScopeRef,
      submitting,
      mediaPicker,
      setAttachmentReviewScope,
      contextRefsRef,
      pickerEpoch,
      setMediaPickerScope,
      draftEdited,
      setContextRefs,
    ],
  );
  return { stickers, handleComposerTool };
}
