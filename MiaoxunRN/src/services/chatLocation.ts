import { Linking, Platform } from 'react-native';
import type { ChatLocation, ChatLocationAttachmentDTO } from '../models/api';

export function isChatLocation(value: unknown): value is ChatLocation {
  if (!value || typeof value !== 'object') return false;
  const { latitude, longitude } = value as Partial<ChatLocation>;
  return (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180
  );
}

export function isChatLocationAttachment(
  value: unknown,
): value is ChatLocationAttachmentDTO {
  if (!value || typeof value !== 'object') return false;
  const item = value as ChatLocationAttachmentDTO;
  return (
    item.kind === 'location' &&
    typeof item.id === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item.id) &&
    item.mimeType === null &&
    item.downloadPath === null &&
    item.byteSize === 0 &&
    item.durationMs === null &&
    isChatLocation(item.data) &&
    typeof item.data.label === 'string' &&
    item.data.label.trim().length > 0 &&
    item.data.label.length <= 160
  );
}

export function chatLocationCoordinates(location: ChatLocation) {
  return `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
}

export function openChatLocationInMaps(location: ChatLocation) {
  const coordinates = `${location.latitude},${location.longitude}`;
  const query = encodeURIComponent(coordinates);
  return Linking.openURL(
    Platform.OS === 'ios'
      ? `maps://?ll=${query}&q=${query}`
      : `geo:${coordinates}?q=${query}`,
  );
}
