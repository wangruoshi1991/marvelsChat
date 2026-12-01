import { NativeModules } from 'react-native';
import { ChatAttachmentDTO, ChatLocation } from '../../models/api';
import { isChatLocation, isChatLocationAttachment } from '../chatLocation';
import {
  handleAuthenticatedResponse,
  MiaoxunApiError,
  request,
  requestNativeBinary,
} from './http';

const maxImageBytes = 8 * 1024 * 1024;
const maxTextBytes = 256 * 1024;
const textMimeTypes = new Set([
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
  'text/tab-separated-values',
]);
const imageMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const contentPath = (id: string) => `/api/chat-attachments/${id}/content`;

export async function createChatLocationAttachment({
  threadId,
  token,
  idempotencyKey,
  location,
}: {
  threadId: string;
  token: string;
  idempotencyKey: string;
  location: ChatLocation;
}) {
  if (!uuidPattern.test(idempotencyKey) || !isChatLocation(location))
    throw new Error('位置数据无效，请重新定位。');
  const attachment = await request<unknown>(
    `/api/threads/${encodeURIComponent(threadId)}/attachments`,
    {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        kind: 'location',
        latitude: location.latitude,
        longitude: location.longitude,
        ...(location.label ? { label: location.label } : {}),
        ...(location.address ? { address: location.address } : {}),
      },
    },
  );
  if (
    !isChatLocationAttachment(attachment) ||
    attachment.data.latitude !== location.latitude ||
    attachment.data.longitude !== location.longitude ||
    attachment.data.label !== (location.label || '位置') ||
    attachment.data.address !== location.address
  )
    throw new Error('位置上传未获确认，请重试。');
  return attachment;
}

const nativePicker = NativeModules.MiaoxunDocumentPickerModule as
  | {
      downloadChatVideo(
        key: string,
        attachmentId: string,
        token: string,
      ): Promise<{ status: number; uri?: string }>;
      releaseChatVideo(key: string): void;
      uploadChatAttachment(
        key: string,
        threadId: string,
        token: string,
        mimeType: string,
        encodedFilename: string,
        idempotencyKey: string,
      ): Promise<{ status: number; body: string }>;
    }
  | undefined;

function apiError(
  status: number,
  raw: string,
  requestId?: string,
): MiaoxunApiError {
  let envelope: {
    error?: {
      message?: string;
      code?: string;
      details?: Record<string, unknown>;
      requestId?: string;
    };
  } = {};
  try {
    const parsed: unknown = JSON.parse(raw.slice(0, 8192));
    if (parsed && typeof parsed === 'object')
      envelope = parsed as typeof envelope;
  } catch {
    // Error bodies are bounded and never logged.
  }
  const detailsCode = envelope.error?.details?.code;
  return new MiaoxunApiError(
    envelope.error?.message || `附件请求失败：${status}`,
    {
      status,
      code:
        envelope.error?.code ??
        (typeof detailsCode === 'string' ? detailsCode : undefined),
      details: envelope.error?.details,
      requestId: envelope.error?.requestId || requestId,
    },
  );
}

function parseAttachment(
  value: unknown,
  kind: 'image' | 'audio' | 'file' | 'video',
): ChatAttachmentDTO {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('附件上传结果格式无效。');
  const item = value as Record<string, unknown>;
  const validMime =
    typeof item.mimeType === 'string' &&
    (kind === 'image'
      ? item.mimeType === 'image/jpeg'
      : kind === 'audio'
      ? item.mimeType === 'audio/mp4'
      : kind === 'video'
      ? item.mimeType === 'video/mp4'
      : textMimeTypes.has(item.mimeType));
  if (
    typeof item.id !== 'string' ||
    !uuidPattern.test(item.id) ||
    item.kind !== kind ||
    typeof item.filename !== 'string' ||
    !item.filename.trim() ||
    item.filename.length > 180 ||
    item.filename.split('').some(character => character.charCodeAt(0) < 32) ||
    /[\\/]/.test(item.filename) ||
    typeof item.title !== 'string' ||
    !item.title.trim() ||
    !validMime ||
    !Number.isSafeInteger(item.byteSize) ||
    (item.byteSize as number) < 1 ||
    (item.byteSize as number) >
      (kind === 'file' ? maxTextBytes : maxImageBytes) ||
    (kind === 'audio' || kind === 'video'
      ? !Number.isInteger(item.durationMs) ||
        (item.durationMs as number) < 1 ||
        (item.durationMs as number) > (kind === 'video' ? 60000 : 61000)
      : item.durationMs !== null) ||
    item.downloadPath !== contentPath(item.id) ||
    !item.data ||
    typeof item.data !== 'object' ||
    Array.isArray(item.data) ||
    Object.keys(item.data).length !== 0
  ) {
    throw new Error('附件上传结果与当前请求不一致。');
  }
  return item as unknown as ChatAttachmentDTO;
}

type ChatBinaryUpload = {
  threadId: string;
  token: string;
  uri: string;
  filename: string;
  mimeType: string;
  idempotencyKey: string;
};

export async function uploadChatImage(
  args: ChatBinaryUpload & { originalByteSize?: number },
) {
  if (!imageMimeTypes.has(args.mimeType)) throw new Error('图片格式不受支持。');
  if (args.originalByteSize !== undefined) {
    if (args.mimeType !== 'image/jpeg') throw new Error('原图仅支持 JPEG。');
    if (
      !Number.isSafeInteger(args.originalByteSize) ||
      args.originalByteSize < 1 ||
      args.originalByteSize > maxImageBytes
    )
      throw new Error('JPEG 原图必须非空且不超过 8 MiB。');
  }
  return uploadChatBinary(args, 'image', args.originalByteSize);
}

export async function uploadChatAudio(
  args: Omit<ChatBinaryUpload, 'mimeType'>,
) {
  return uploadChatBinary({ ...args, mimeType: 'audio/mp4' }, 'audio');
}

export async function uploadChatVideo(args: ChatBinaryUpload) {
  if (args.mimeType !== 'video/mp4') throw new Error('请选择 H.264 MP4 视频。');
  return uploadChatBinary(args, 'video');
}

export async function downloadChatVideo(
  attachmentId: string,
  token: string,
  key: string,
) {
  if (!uuidPattern.test(attachmentId)) throw new Error('视频附件无效。');
  if (!nativePicker?.downloadChatVideo)
    throw new Error('此安装包不支持视频预览。');
  const result = await nativePicker.downloadChatVideo(key, attachmentId, token);
  await handleAuthenticatedResponse({
    status: result.status,
    token,
    method: 'GET',
    path: contentPath(attachmentId),
  });
  if (result.status !== 200 || !result.uri?.startsWith('file:///'))
    throw new Error('视频读取失败，请重试。');
  return result.uri;
}

export const releaseChatVideo = (key: string) =>
  nativePicker?.releaseChatVideo?.(key);

async function uploadChatBinary(
  args: ChatBinaryUpload,
  kind: 'image' | 'audio' | 'video',
  originalByteSize?: number,
) {
  if (!uuidPattern.test(args.idempotencyKey))
    throw new Error('附件幂等键无效。');
  const binaryRequest = await requestNativeBinary(
    `/api/threads/${encodeURIComponent(args.threadId)}/attachments/upload`,
    {
      method: 'POST',
      token: args.token,
      uri: args.uri,
      maximumUploadBytes: maxImageBytes,
      maximumResponseBytes: 8192,
      headers: {
        'Idempotency-Key': args.idempotencyKey,
        'X-Miaoxun-Attachment-Kind': kind,
        'X-Miaoxun-Attachment-Mime': args.mimeType,
        ...(originalByteSize !== undefined
          ? { 'X-Miaoxun-Attachment-Image-Mode': 'original' }
          : {}),
        'X-Miaoxun-Filename': encodeURIComponent(args.filename),
      },
    },
  );
  {
    const { status, requestId, body } = binaryRequest;
    if (status >= 300 && status < 400)
      throw new MiaoxunApiError('附件请求被重定向，已停止以保护登录信息。', {
        status,
        requestId,
      });
    if (status < 200 || status >= 300) throw apiError(status, body, requestId);
    let envelope: unknown;
    try {
      envelope = JSON.parse(body);
    } catch {
      throw new Error('附件上传结果格式无效。');
    }
    if (!envelope || typeof envelope !== 'object' || !('data' in envelope))
      throw new Error('附件上传结果格式无效。');
    const attachment = parseAttachment(envelope.data, kind);
    if (
      originalByteSize !== undefined &&
      (!('imageMode' in envelope) ||
        envelope.imageMode !== 'original' ||
        attachment.byteSize !== originalByteSize)
    )
      throw new Error('服务端未确认原图上传，请重试或重新选择普通发送。');
    return attachment;
  }
}

export async function uploadChatFile(args: {
  threadId: string;
  token: string;
  nativeKey: string;
  filename: string;
  mimeType: string;
  idempotencyKey: string;
}): Promise<ChatAttachmentDTO> {
  if (!textMimeTypes.has(args.mimeType))
    throw new Error('文本文件格式不受支持。');
  if (!uuidPattern.test(args.idempotencyKey))
    throw new Error('附件幂等键无效。');
  if (!nativePicker) throw new Error('当前设备暂不支持上传文件附件。');
  const response = await nativePicker.uploadChatAttachment(
    args.nativeKey,
    args.threadId,
    args.token,
    args.mimeType,
    encodeURIComponent(args.filename),
    args.idempotencyKey,
  );
  await handleAuthenticatedResponse({
    status: response.status,
    token: args.token,
    method: 'POST',
    path: `/api/threads/${encodeURIComponent(
      args.threadId,
    )}/attachments/upload`,
  });
  if (response.status < 200 || response.status >= 300)
    throw apiError(response.status, response.body.slice(0, 8192));
  if (new TextEncoder().encode(response.body).byteLength > 8192)
    throw new Error('附件上传结果格式无效。');
  let envelope: unknown;
  try {
    envelope = JSON.parse(response.body.slice(0, 8192));
  } catch {
    throw new Error('附件上传结果格式无效。');
  }
  if (!envelope || typeof envelope !== 'object' || !('data' in envelope))
    throw new Error('附件上传结果格式无效。');
  return parseAttachment((envelope as { data: unknown }).data, 'file');
}

export async function readChatAttachmentText(args: {
  attachment: ChatAttachmentDTO;
  token: string;
}): Promise<string> {
  const attachment = parseAttachment(args.attachment, 'file');
  if (
    !attachment.downloadPath ||
    !attachment.mimeType ||
    !textMimeTypes.has(attachment.mimeType)
  )
    throw new Error('该附件不支持文本预览。');
  const binaryRequest = await requestNativeBinary(attachment.downloadPath, {
    method: 'GET',
    token: args.token,
    maximumUploadBytes: 0,
    maximumResponseBytes: maxTextBytes,
  });
  {
    const { status, requestId, body } = binaryRequest;
    if (status >= 300 && status < 400)
      throw new MiaoxunApiError('附件请求被重定向，已停止以保护登录信息。', {
        status,
        requestId,
      });
    if (status < 200 || status >= 300) throw apiError(status, body, requestId);
    if (!body.length) throw new Error('文本附件大小超出限制。');
    const text = body;
    if (text.length > 50000) throw new Error('文本附件内容超出预览限制。');
    return text;
  }
}
