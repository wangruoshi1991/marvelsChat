import React from 'react';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import type { ChatAttachmentDTO, ChatLocation } from '../../models/api';
import { isChatLocation } from '../../services/chatLocation';
import {
  createChatLocationAttachment,
  uploadChatFile,
  uploadChatImage,
  uploadChatVideo,
} from '../../services/api/chatAttachmentApi';
import { releaseChatCameraPhoto } from '../../services/stationMediaPicker';
import { releaseChatAlbumPhoto } from '../../services/chatPhotoLibrary';
import {
  PickedStationFile,
  releaseStationFile,
} from '../../services/stationFilePicker';

export type ChatAttachmentDraft = {
  id?: string;
  clientKey: string;
  kind: 'image' | 'file' | 'video' | 'location';
  filename: string;
  mimeType: string;
  byteSize: number;
  localUri?: string;
  photoSource?: '相册' | '拍摄';
  chatCameraKey?: string;
  chatAlbumKey?: string;
  imageMode?: 'original';
  idempotencyKey: string;
  status: 'local' | 'uploading' | 'ready' | 'failed';
  error?: string;
  nativeFile?: PickedStationFile;
  location?: ChatLocation;
};

const supportedImages = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function useChatAttachments({
  userId,
  threadId,
  token,
  enabled,
  onCleanupError,
  onUploadError,
}: {
  userId: string;
  threadId: string;
  token: string;
  enabled: boolean;
  onCleanupError?: (message: string) => void;
  onUploadError?: (issue: unknown) => void;
}) {
  const scope = `${userId}:${threadId}:${token}:${enabled}`;
  const scopeRef = React.useRef(scope);
  const itemsScopeRef = React.useRef(scope);
  if (scopeRef.current !== scope) scopeRef.current = scope;
  const itemsRef = React.useRef<ChatAttachmentDraft[]>([]);
  const [items, setItems] = React.useState<ChatAttachmentDraft[]>([]);
  const [cleanupError, setCleanupError] = React.useState('');
  const mounted = React.useRef(true);
  const cleanupErrorHandler = React.useRef(onCleanupError);
  cleanupErrorHandler.current = onCleanupError;
  const uploadErrorHandler = React.useRef(onUploadError);
  uploadErrorHandler.current = onUploadError;
  const update = React.useCallback((next: ChatAttachmentDraft[]) => {
    itemsRef.current = next;
    itemsScopeRef.current = scopeRef.current;
    if (mounted.current) setItems(next);
  }, []);
  const cleanup = React.useCallback(async (draft: ChatAttachmentDraft) => {
    try {
      if (draft.chatCameraKey)
        await releaseChatCameraPhoto(draft.chatCameraKey);
      else if (draft.chatAlbumKey)
        await releaseChatAlbumPhoto(draft.chatAlbumKey);
      else if (draft.nativeFile) await releaseStationFile(draft.nativeFile);
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '无法释放临时文件。';
      if (mounted.current) setCleanupError(message);
      cleanupErrorHandler.current?.(message);
      return false;
    }
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      itemsRef.current.forEach(draft => {
        cleanup(draft).catch(() => undefined);
      });
    };
  }, [cleanup]);

  React.useEffect(() => {
    if (itemsScopeRef.current === scope) return;
    const previous = itemsRef.current;
    update([]);
    previous.forEach(draft => {
      cleanup(draft).catch(() => undefined);
    });
  }, [cleanup, scope, update]);

  const upload = React.useCallback(
    async (draft: ChatAttachmentDraft) => {
      const requestScope = scopeRef.current;
      const setDraft = (next: ChatAttachmentDraft) => {
        if (
          !mounted.current ||
          scopeRef.current !== requestScope ||
          !itemsRef.current.some(item => item.clientKey === draft.clientKey)
        )
          return;
        update(
          itemsRef.current.map(item =>
            item.clientKey === draft.clientKey ? next : item,
          ),
        );
        return next;
      };
      try {
        const result: ChatAttachmentDTO =
          draft.kind === 'location'
            ? await createChatLocationAttachment({
                threadId,
                token,
                location: draft.location!,
                idempotencyKey: draft.idempotencyKey,
              })
            : draft.kind !== 'file'
            ? await (draft.kind === 'image'
                ? uploadChatImage
                : uploadChatVideo)({
                threadId,
                token,
                uri: draft.localUri!,
                filename: draft.filename,
                mimeType: draft.mimeType,
                idempotencyKey: draft.idempotencyKey,
                ...(draft.kind === 'image' && draft.imageMode === 'original'
                  ? { originalByteSize: draft.byteSize }
                  : {}),
              })
            : await uploadChatFile({
                threadId,
                token,
                nativeKey: draft.idempotencyKey,
                filename: draft.filename,
                mimeType: draft.mimeType,
                idempotencyKey: draft.idempotencyKey,
              });
        if (scopeRef.current !== requestScope) return;
        // A video can still be previewed if another item in the same send fails.
        const released = draft.kind === 'file' && (await cleanup(draft));
        return setDraft({
          ...draft,
          id: result.id,
          status: 'ready',
          nativeFile: released ? undefined : draft.nativeFile,
        });
      } catch (error) {
        if (!mounted.current || scopeRef.current !== requestScope) return;
        uploadErrorHandler.current?.(error);
        return setDraft({
          ...draft,
          status: 'failed',
          error: error instanceof Error ? error.message : '上传失败，请重试。',
        });
      }
    },
    [cleanup, threadId, token, update],
  );

  const stageImages = React.useCallback(
    (
      picked: Array<{
        uri: string;
        originalFilename: string;
        mimeType: string;
        byteSize: number | null;
        chatCameraKey?: string;
        chatAlbumKey?: string;
        imageMode?: 'original';
      }>,
      source?: ChatAttachmentDraft['photoSource'],
      replacingKey?: string,
    ) => {
      if (
        !enabled ||
        !mounted.current ||
        scopeRef.current !== scope ||
        !picked.length
      )
        return [];
      const replacement = itemsRef.current.find(
        item => item.clientKey === replacingKey && item.photoSource === '拍摄',
      );
      if (replacingKey && (!replacement || source !== '拍摄')) return [];
      const available = replacingKey
        ? 1
        : Math.max(0, 6 - itemsRef.current.length);
      const selected = picked.slice(0, available);
      const invalid = selected.find(
        item =>
          !supportedImages.has(item.mimeType) ||
          (item.byteSize != null &&
            (item.byteSize <= 0 || item.byteSize > 8 * 1024 * 1024)),
      );
      if (invalid)
        throw new Error(
          !supportedImages.has(invalid.mimeType)
            ? '仅支持 JPEG、PNG 或 WebP 图片。'
            : '图片必须非空且不超过8MiB。',
        );
      const drafts = selected.map(item => ({
        clientKey: createIdempotencyKey(),
        kind: 'image' as const,
        filename: item.originalFilename,
        mimeType: item.mimeType,
        byteSize: item.byteSize ?? 0,
        localUri: item.uri,
        photoSource: source,
        chatCameraKey: item.chatCameraKey,
        chatAlbumKey: item.chatAlbumKey,
        imageMode: item.imageMode,
        idempotencyKey: createIdempotencyKey(),
        status: 'local' as const,
      }));
      update(
        replacement
          ? itemsRef.current.map(item =>
              item === replacement ? drafts[0] : item,
            )
          : [...itemsRef.current, ...drafts],
      );
      if (replacement) cleanup(replacement).catch(() => undefined);
      return drafts;
    },
    [cleanup, enabled, scope, update],
  );

  const uploadSelectedAttachments = React.useCallback(
    async (keys: string[]) => {
      if (
        !enabled ||
        !mounted.current ||
        scopeRef.current !== scope ||
        itemsScopeRef.current !== scope
      )
        return [];
      const selected = new Set(keys);
      const candidates = itemsRef.current.filter(item =>
        selected.has(item.clientKey),
      );
      if (
        candidates.length !== keys.length ||
        candidates.some(item => item.status === 'uploading')
      )
        return [];
      const pending = candidates
        .filter(item => item.status !== 'ready')
        .map(item => ({
          ...item,
          status: 'uploading' as const,
          error: undefined,
        }));
      if (pending.length) {
        const replacements = new Map(
          pending.map(item => [item.clientKey, item]),
        );
        update(
          itemsRef.current.map(
            item => replacements.get(item.clientKey) ?? item,
          ),
        );
      }
      await Promise.all(pending.map(upload));
      if (scopeRef.current !== scope || !mounted.current) return [];
      return itemsRef.current.filter(item => selected.has(item.clientKey));
    },
    [enabled, scope, update, upload],
  );

  const stageNativeAttachment = React.useCallback(
    async (file: PickedStationFile, kind: 'file' | 'video') => {
      if (!enabled || !mounted.current || scopeRef.current !== scope) {
        await releaseStationFile(file);
        return undefined;
      }
      if (itemsRef.current.length >= 6) {
        await releaseStationFile(file);
        throw new Error('最多添加6个附件。');
      }
      const draft: ChatAttachmentDraft = {
        clientKey: file.idempotencyKey,
        idempotencyKey: file.idempotencyKey,
        kind,
        filename: file.originalFilename,
        mimeType: file.mimeType,
        byteSize: file.byteSize,
        localUri: kind === 'video' ? file.uri : undefined,
        nativeFile: file,
        status: 'local',
      };
      update([...itemsRef.current, draft]);
      return draft;
    },
    [enabled, scope, update],
  );
  const stageFile = React.useCallback(
    (file: PickedStationFile) => stageNativeAttachment(file, 'file'),
    [stageNativeAttachment],
  );
  const stageVideo = React.useCallback(
    (file: PickedStationFile) => stageNativeAttachment(file, 'video'),
    [stageNativeAttachment],
  );
  const stageLocation = React.useCallback(
    (location: ChatLocation) => {
      if (
        !enabled ||
        !mounted.current ||
        scopeRef.current !== scope ||
        itemsRef.current.length ||
        !isChatLocation(location)
      )
        return;
      const key = createIdempotencyKey();
      update([
        {
          clientKey: key,
          idempotencyKey: key,
          kind: 'location',
          filename: '位置',
          mimeType: '',
          byteSize: 0,
          location: {
            latitude: location.latitude,
            longitude: location.longitude,
          },
          status: 'local',
        },
      ]);
      return true;
    },
    [enabled, scope, update],
  );
  const updateLocation = React.useCallback(
    (key: string, location: ChatLocation, expected?: ChatLocation) => {
      if (!mounted.current || scopeRef.current !== scope) return;
      const draft = itemsRef.current.find(item => item.clientKey === key);
      if (!draft?.location || draft.status !== 'local') return;
      if (
        expected &&
        (expected.latitude !== draft.location.latitude ||
          expected.longitude !== draft.location.longitude ||
          draft.location.label ||
          draft.location.address)
      )
        return;
      if (!isChatLocation(location)) return;
      update(
        itemsRef.current.map(item =>
          item.clientKey === key ? { ...item, location } : item,
        ),
      );
    },
    [scope, update],
  );
  const remove = React.useCallback(
    async (clientKey: string) => {
      if (scopeRef.current !== scope || itemsScopeRef.current !== scope) return;
      const draft = itemsRef.current.find(item => item.clientKey === clientKey);
      if (draft) {
        update(itemsRef.current.filter(item => item.clientKey !== clientKey));
        await cleanup(draft);
      }
    },
    [cleanup, scope, update],
  );
  const removeMany = React.useCallback(
    async (clientKeys: string[]) => {
      if (scopeRef.current !== scope || itemsScopeRef.current !== scope) return;
      const selected = new Set(clientKeys);
      const removed = itemsRef.current.filter(item =>
        selected.has(item.clientKey),
      );
      if (!removed.length) return;
      update(itemsRef.current.filter(item => !selected.has(item.clientKey)));
      await Promise.all(removed.map(cleanup));
    },
    [cleanup, scope, update],
  );
  const currentItems = itemsScopeRef.current === scope ? items : [];
  const remainingSlots = Math.max(0, 6 - currentItems.length);
  return {
    items: currentItems,
    remainingSlots,
    attachmentIds: currentItems.flatMap(item => (item.id ? [item.id] : [])),
    sendBlockReason: currentItems.some(item => item.status === 'uploading')
      ? '附件仍在上传，请稍候。'
      : '',
    cleanupError,
    stageImages,
    uploadSelectedAttachments,
    stageVideo,
    stageLocation,
    updateLocation,
    stageFile,
    remove,
    removeMany,
  };
}
