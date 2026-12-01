import { Linking, Platform } from 'react-native';
import type {
  ChatLocation,
  ChatLocationAttachmentDTO,
  ChatLocationDetails,
  LocationResolveDTO,
} from '../models/api';

function validLocationText(value: unknown, limit: number) {
  return (
    value === undefined ||
    (typeof value === 'string' &&
      value.trim().length > 0 &&
      value.length <= limit)
  );
}

export function isChatLocation(value: unknown): value is ChatLocation {
  if (!value || typeof value !== 'object') return false;
  const { latitude, longitude, label, address } =
    value as Partial<ChatLocation>;
  return (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180 &&
    validLocationText(label, 160) &&
    validLocationText(address, 512)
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
    typeof item.data.label === 'string'
  );
}

function locationText(value: unknown, limit: number) {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, limit).trim()
    : '';
}

export function chatLocationDetails(
  location: ChatLocation,
  result: LocationResolveDTO,
): ChatLocationDetails {
  if (
    result?.latitude !== location.latitude ||
    result?.longitude !== location.longitude
  )
    throw new Error(
      'Returned location does not match the requested coordinates.',
    );
  const label =
    locationText(result.community, 160) ||
    locationText(result.activityArea, 160);
  const address = locationText(result.displayName, 512);
  if (!label && !address)
    throw new Error('No address or place name was returned.');
  return {
    ...(label ? { label } : {}),
    ...(address && address !== label ? { address } : {}),
  };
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
