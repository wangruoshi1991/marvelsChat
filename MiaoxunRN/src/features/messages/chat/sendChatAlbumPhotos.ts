import {
  exportChatPhoto,
  releaseChatAlbumPhoto,
  requestChatPhotoOriginalAccess,
  type ChatPhotoExport,
} from '../../../services/chatPhotoLibrary';
import { textFor } from '../../../shared/i18n';
import type { Language } from '../../../models/language';
import type { ChatPhotoAlbumProps } from './chatPhotoAlbumTypes';
import type { AlbumState } from './useChatAlbumState';

export async function sendChatAlbumPhotos(
  { language, onSend }: ChatPhotoAlbumProps,
  {
    selectedRef,
    exportBusy,
    managing,
    sendEpoch,
    mounted,
    setBusy,
    setError,
    original,
    canSendOriginal,
    t,
    edits,
  }: AlbumState,
) {
  if (!selectedRef.current.length || exportBusy.current || managing.current)
    return;
  exportBusy.current = true;
  const attempt = ++sendEpoch.current;
  const current = () => mounted.current && sendEpoch.current === attempt;
  setBusy(true);
  setError('');
  const photos: ChatPhotoExport[] = [];
  const exported: ChatPhotoExport[] = [];
  const sendingOriginal = original;
  let transferred = false;
  try {
    if (sendingOriginal && !canSendOriginal) {
      if (current())
        setError(
          t(
            '当前无法发送原图。请重试，或取消原图后发送。',
            'Original photos are unavailable. Try again or turn off Original.',
          ),
        );
      return;
    }
    if (sendingOriginal && !(await requestChatPhotoOriginalAccess())) {
      if (current()) setError(originalPermissionError(language));
      return;
    }
    for (const id of selectedRef.current) {
      if (!current()) return;
      const edited = edits.current.get(id);
      if (edited) {
        photos.push(edited.photo);
      } else {
        const photo = sendingOriginal
          ? await exportChatPhoto(id, 'original')
          : await exportChatPhoto(id);
        exported.push(photo);
        photos.push(photo);
      }
    }
    if (!current()) return;
    transferred = onSend(photos);
    if (transferred) {
      edits.current.clear();
    } else if (current()) {
      setError(
        t(
          '当前聊天无法发送照片，请返回后重试。',
          'Photos cannot be sent in this chat. Go back and try again.',
        ),
      );
    }
  } catch (issue) {
    if (current()) setError(photoSendError(language, sendingOriginal, issue));
  } finally {
    if (!transferred)
      await Promise.allSettled(
        exported.map(photo => releaseChatAlbumPhoto(photo.chatAlbumKey)),
      );
    exportBusy.current = false;
    if (current()) setBusy(false);
  }
}

function originalPermissionError(language: Language) {
  return textFor(
    language,
    '系统未授权读取原图。请在系统设置中授权，或取消原图后发送。',
    'Allow access to original photos in Settings, or turn off Original.',
  );
}

function photoSendError(language: Language, original: boolean, issue: unknown) {
  if (original && issue && typeof issue === 'object' && 'code' in issue) {
    switch (issue.code) {
      case 'chat_photo_original_unsupported':
        return textFor(
          language,
          '所选照片中有不支持的格式。原图仅支持 JPEG，请重新选择或取消原图。',
          'An original is not JPEG. Choose a JPEG photo or turn off Original.',
        );
      case 'chat_photo_original_too_large':
        return textFor(
          language,
          '所选照片中有原图超过 8 MiB，请重新选择或取消原图。',
          'An original exceeds 8 MiB. Choose another photo or turn off Original.',
        );
      case 'chat_photo_original_dimensions':
        return textFor(
          language,
          '所选照片中有原图尺寸无效或超过 2500 万像素，请重新选择或取消原图。',
          'An original has invalid dimensions or exceeds 25 megapixels. Choose another photo or turn off Original.',
        );
      case 'chat_photo_original_permission':
        return originalPermissionError(language);
    }
  }
  return textFor(
    language,
    '无法读取所选照片。请检查照片权限和网络后重试。',
    'Could not read the selected photos. Check permissions and network, then retry.',
  );
}
