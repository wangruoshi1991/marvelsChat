import {
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import type { PickedStationMedia } from './stationMediaPicker';
import { assertVoiceCallResourceAvailable } from './voiceCall/voiceCallResources';

export type ChatPhotoPermission = 'granted' | 'limited' | 'denied';
export type ChatPhoto = { id: string };
export type ChatPhotoAlbumGroup = { id: string; title: string };
export type ChatPhotoEdit = {
  turns: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type ChatPhotoExport = PickedStationMedia & {
  chatAlbumKey: string;
  imageMode?: 'original';
};
const pageSize = 60;

type PhotoLibrary = {
  access(request: boolean): Promise<ChatPhotoPermission>;
  manageLimited(): Promise<void>;
  getAlbums(): Promise<{
    access: ChatPhotoPermission;
    albums: ChatPhotoAlbumGroup[];
  }>;
  list(
    offset: number,
    limit: number,
    albumId: string | null,
  ): Promise<{ items: ChatPhoto[]; hasMore: boolean }>;
  image(id: string, size: number, exportImage: boolean): Promise<unknown>;
  originalImage?(id: string): Promise<unknown>;
  editedImage?(
    id: string,
    turns: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<unknown>;
  release(key: string): Promise<void>;
};

function photoLibrary() {
  const library = NativeModules.MiaoxunChatPhotoLibrary as
    | PhotoLibrary
    | undefined;
  if (!library || typeof library.getAlbums !== 'function')
    throw new Error('Photo library access is unavailable in this build.');
  return library;
}

async function requestAndroidPermission() {
  const permissions = PermissionsAndroid.PERMISSIONS;
  if (Number(Platform.Version) >= 34) {
    await PermissionsAndroid.requestMultiple([
      permissions.READ_MEDIA_IMAGES,
      permissions.READ_MEDIA_VISUAL_USER_SELECTED,
    ]);
  } else {
    await PermissionsAndroid.request(
      Number(Platform.Version) >= 33
        ? permissions.READ_MEDIA_IMAGES
        : permissions.READ_EXTERNAL_STORAGE,
    );
  }
}

export async function chatPhotoAccess(request: boolean) {
  assertVoiceCallResourceAvailable('picker');
  const library = photoLibrary();
  if (Platform.OS !== 'android' || !request) return library.access(request);
  if ((await library.access(false)) === 'denied')
    await requestAndroidPermission();
  return library.access(false);
}

export async function manageChatPhotoAccess(permission: ChatPhotoPermission) {
  if (permission === 'limited') {
    if (Platform.OS === 'ios') return photoLibrary().manageLimited();
    return requestAndroidPermission();
  }
  await Linking.openSettings();
}

export async function listChatPhotoAlbums() {
  const result = await photoLibrary().getAlbums();
  if (
    !result ||
    !['granted', 'limited', 'denied'].includes(result.access) ||
    !Array.isArray(result.albums) ||
    (result.access === 'denied' && result.albums.length > 0)
  )
    throw new Error('Invalid photo album response.');

  const ids = new Set<string>();
  for (const album of result.albums) {
    if (
      typeof album?.id !== 'string' ||
      !album.id ||
      album.id.length > 512 ||
      ids.has(album.id) ||
      typeof album.title !== 'string' ||
      !album.title.trim()
    )
      throw new Error('Invalid photo album response.');
    ids.add(album.id);
  }
  return result;
}

export async function listChatPhotos(
  offset: number,
  albumId: string | null = null,
) {
  const page = await photoLibrary().list(offset, pageSize, albumId);
  if (
    !Array.isArray(page?.items) ||
    page.items.length > pageSize ||
    typeof page.hasMore !== 'boolean' ||
    page.items.some(
      item => typeof item.id !== 'string' || !item.id || item.id.length > 512,
    ) ||
    (page.hasMore && page.items.length !== pageSize)
  )
    throw new Error('Invalid photo library response.');
  return page;
}

export async function readChatPhoto(id: string, preview: boolean) {
  const result = await photoLibrary().image(id, preview ? 1280 : 320, false);
  if (
    typeof result !== 'string' ||
    !result.startsWith('data:image/jpeg;base64,')
  )
    throw new Error('Could not display this photo.');
  return result;
}

export function supportsChatPhotoOriginals() {
  return (
    typeof NativeModules.MiaoxunChatPhotoLibrary?.originalImage === 'function'
  );
}

export function supportsChatPhotoEditing() {
  return (
    typeof NativeModules.MiaoxunChatPhotoLibrary?.editedImage === 'function'
  );
}

export async function requestChatPhotoOriginalAccess() {
  assertVoiceCallResourceAvailable('picker');
  if (Platform.OS !== 'android' || Number(Platform.Version) < 29) return true;
  const permission = PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION;
  return (
    (await PermissionsAndroid.check(permission)) ||
    (await PermissionsAndroid.request(permission)) ===
      PermissionsAndroid.RESULTS.GRANTED
  );
}

export async function exportChatPhoto(
  id: string,
  imageMode?: 'original',
): Promise<ChatPhotoExport> {
  assertVoiceCallResourceAvailable('picker');
  const library = photoLibrary();
  const request =
    imageMode === 'original'
      ? library.originalImage?.(id)
      : library.image(id, 2560, true);
  if (!request)
    throw new Error('Original photos are unavailable in this build.');
  const result = await validatePhotoExport(request);
  return imageMode === 'original' ? { ...result, imageMode } : result;
}

export async function exportEditedChatPhoto(id: string, edit: ChatPhotoEdit) {
  assertVoiceCallResourceAvailable('picker');
  const { turns, x, y, width, height } = edit;
  const request = photoLibrary().editedImage?.(id, turns, x, y, width, height);
  if (!request) throw new Error('Photo editing is unavailable in this build.');
  return validatePhotoExport(request);
}

async function validatePhotoExport(request: Promise<unknown>) {
  const result = (await request) as Partial<ChatPhotoExport> | null;
  if (
    result?.kind === 'image' &&
    result.mimeType === 'image/jpeg' &&
    typeof result.chatAlbumKey === 'string' &&
    typeof result.originalFilename === 'string' &&
    typeof result.uri === 'string' &&
    result.uri.startsWith('file://') &&
    typeof result.byteSize === 'number' &&
    Number.isInteger(result.byteSize) &&
    result.byteSize > 0 &&
    result.byteSize <= 8 * 1024 * 1024
  )
    return result as ChatPhotoExport;
  if (result?.chatAlbumKey) await releaseChatAlbumPhoto(result.chatAlbumKey);
  throw new Error('Could not prepare the selected photo.');
}

export async function releaseChatAlbumPhoto(key: string) {
  await photoLibrary().release(key);
}
