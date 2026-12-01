import React, {
  useCallback,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { FileText, MapPin, RotateCcw } from 'lucide-react-native';

import { ChatVideoMessage } from './ChatVideoMessage';
import { ChatVoiceMessage } from './ChatVoiceMessage';
import { ChatPageModal } from './ChatPageModal';
import { ChatAttachmentViewer } from './ChatAttachmentViewer';
import { ChatHeader } from '../../shared/ui';
import type { ChatAttachmentDTO } from '../../models/api';
import { readChatAttachmentText } from '../../services/api/chatAttachmentApi';
import { buildApiUrl } from '../../services/api/http';
import { saveChatImageToLibrary } from '../../services/chatMediaLibrary';
import { textFor } from '../../shared/i18n';
import { isVoiceCallActive } from '../../services/voiceCall/voiceCallResources';
import {
  isChatLocationAttachment,
  openChatLocationInMaps,
} from '../../services/chatLocation';
import type { Palette } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import { aiAssistLongPressDelayMs } from '../assist/AIAssistGestureSurface';
import type { MeasureMessageMenuSource } from './messageMenuGeometry';
import { chatMessageToolsPressProps } from './chatMessageTools';

export type ChatMessageAttachmentAction =
  | { type: 'image'; attachmentId?: string; index?: number; save?: boolean }
  | { type: 'file'; attachmentId: string }
  | null;

export type ChatMessageAttachmentsHandle = {
  openImageViewer: (index?: number) => void;
  openFilePreview: (attachmentId?: string) => void;
  saveImage: (attachmentId?: string) => Promise<void>;
};

export type ChatMessageAttachmentsProps = {
  attachments: ChatAttachmentDTO[];
  token: string;
  palette: Palette;
  language: Language;
  reduceMotion?: boolean;
  onActionMessage: (message: string) => void;
  standalone?: boolean;
  focused?: boolean;
  voiceBubbleBackground?: string;
  onOpenConversationImage?: (
    image: ChatAttachmentDTO,
    images: ChatAttachmentDTO[],
  ) => void;
  onOpenMessageActions?: (
    event?: GestureResponderEvent,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
  ) => void;
  action?: ChatMessageAttachmentAction;
  onActionConsumed?: (action: ChatMessageAttachmentAction) => void;
};

const canonicalPath = (attachment: ChatAttachmentDTO) =>
  `/api/chat-attachments/${attachment.id}/content`;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isCanonicalAttachment = (attachment: ChatAttachmentDTO) =>
  typeof attachment.id === 'string' &&
  uuidPattern.test(attachment.id) &&
  attachment.downloadPath === canonicalPath(attachment);

export const isChatVoiceAttachment = (attachment: ChatAttachmentDTO) =>
  attachment.kind === 'audio' &&
  attachment.mimeType === 'audio/mp4' &&
  Number.isInteger(attachment.durationMs) &&
  (attachment.durationMs ?? 0) > 0;

type ImageViewerSelection = { scope: string; attachmentId: string };
type ImageDimensions = { width: number; height: number };

function singleImageSize(windowWidth: number, photo?: ImageDimensions) {
  const maxWidth = Math.min(192, Math.floor(windowWidth * 0.58));
  if (!photo) {
    const side = Math.min(144, maxWidth);
    return { width: side, height: side };
  }
  const maxHeight = 228;
  const minSide = Math.min(88, maxWidth);
  const scale = Math.min(maxWidth / photo.width, maxHeight / photo.height);
  return {
    width: Math.max(minSide, Math.round(photo.width * scale)),
    height: Math.max(minSide, Math.round(photo.height * scale)),
  };
}

const imageGridGap = 4;

export const ChatMessageAttachments = forwardRef<
  ChatMessageAttachmentsHandle,
  ChatMessageAttachmentsProps
>(function ChatMessageAttachmentsView(
  {
    attachments,
    token,
    palette,
    language,
    reduceMotion = true,
    onActionMessage,
    standalone = false,
    focused = false,
    voiceBubbleBackground,
    onOpenConversationImage,
    onOpenMessageActions,
    action,
    onActionConsumed,
  },
  ref,
) {
  const { width: windowWidth } = useWindowDimensions();
  const imageTiles = useRef(new Map<string, View>());
  const validAttachments = useMemo(
    () =>
      attachments
        .filter(
          attachment =>
            isCanonicalAttachment(attachment) ||
            isChatLocationAttachment(attachment),
        )
        .slice(0, 6),
    [attachments],
  );
  const images = useMemo(
    () => validAttachments.filter(item => item.kind === 'image'),
    [validAttachments],
  );
  const files = useMemo(
    () => validAttachments.filter(item => item.kind === 'file'),
    [validAttachments],
  );
  const [viewerSelection, setViewerSelection] =
    useState<ImageViewerSelection | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [fileState, setFileState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'ready'; text: string }
    | { status: 'error'; message: string }
  >({ status: 'idle' });
  const [imageFailures, setImageFailures] = useState<Set<string>>(
    () => new Set(),
  );
  const [loadedSingleImage, setLoadedSingleImage] = useState<{
    scope: string;
    dimensions: ImageDimensions;
  } | null>(null);
  const [savingKeys, setSavingKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [viewerSaveNotice, setViewerSaveNotice] = useState<string | null>(null);
  const selectedImage = useRef<ImageViewerSelection | null>(null);
  const savesInFlight = useRef(new Set<string>());
  const mounted = useRef(true);
  const previewScope = `${token}:${validAttachments
    .map(item => item.id)
    .join(',')}`;
  const previewScopeRef = useRef(previewScope);
  previewScopeRef.current = previewScope;
  const filePreviewOwner = useRef<string | null>(null);
  const fileRequestEpoch = useRef(0);
  const consumedAction = useRef<ChatMessageAttachmentAction>(null);
  const viewerIndex =
    viewerSelection?.scope === previewScope
      ? images.findIndex(image => image.id === viewerSelection.attachmentId)
      : -1;
  const viewerAttachment = images[viewerIndex];
  const viewerSaving =
    !!viewerAttachment &&
    savingKeys.has(`${previewScope}:${viewerAttachment.id}`);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const closeFilePreview = useCallback(() => {
    fileRequestEpoch.current += 1;
    filePreviewOwner.current = null;
    setFileId(null);
    setFileState({ status: 'idle' });
  }, []);

  useEffect(() => {
    closeFilePreview();
    setImageFailures(current => (current.size ? new Set() : current));
    return () => {
      fileRequestEpoch.current += 1;
    };
  }, [closeFilePreview, previewScope]);

  const t = useCallback(
    (zh: string, en: string) => textFor(language, zh, en),
    [language],
  );
  const clearImageFailure = useCallback((attachmentId: string) => {
    setImageFailures(current => {
      if (!current.has(attachmentId)) return current;
      const next = new Set(current);
      next.delete(attachmentId);
      return next;
    });
  }, []);
  const openImageViewer = useCallback(
    (index = 0) => {
      const attachment =
        images[Math.max(0, Math.min(index, images.length - 1))];
      if (!attachment || previewScopeRef.current !== previewScope) return;
      clearImageFailure(attachment.id);
      if (onOpenConversationImage) {
        onOpenConversationImage(attachment, images);
        return;
      }
      if (
        selectedImage.current?.scope === previewScope &&
        selectedImage.current.attachmentId === attachment.id
      ) {
        return;
      }
      const selection = { scope: previewScope, attachmentId: attachment.id };
      selectedImage.current = selection;
      setViewerSaveNotice(null);
      setViewerSelection(selection);
    },
    [clearImageFailure, images, onOpenConversationImage, previewScope],
  );
  const closeImageViewer = useCallback(() => {
    selectedImage.current = null;
    setViewerSaveNotice(null);
    setViewerSelection(null);
  }, []);
  const openFilePreview = useCallback(
    (attachmentId?: string) => {
      const next = files.find(item => item.id === attachmentId) || files[0];
      if (!next) return;
      const origin = previewScopeRef.current;
      const epoch = ++fileRequestEpoch.current;
      filePreviewOwner.current = origin;
      const isCurrent = () =>
        previewScopeRef.current === origin &&
        fileRequestEpoch.current === epoch;
      setFileId(next.id);
      setFileState({ status: 'loading' });
      readChatAttachmentText({ attachment: next, token })
        .then(text => {
          if (isCurrent()) setFileState({ status: 'ready', text });
        })
        .catch(error => {
          if (!isCurrent()) return;
          setFileState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : t(
                    '文件读取失败，请重试。',
                    'Unable to read this file. Try again.',
                  ),
          });
        });
    },
    [files, t, token],
  );
  const saveImage = useCallback(
    async (attachmentId?: string) => {
      const viewer = selectedImage.current;
      const requestedId =
        attachmentId ??
        (viewer?.scope === previewScope ? viewer.attachmentId : images[0]?.id);
      if (
        !requestedId ||
        previewScopeRef.current !== previewScope ||
        !images.some(image => image.id === requestedId)
      ) {
        return;
      }
      const saveKey = `${previewScope}:${requestedId}`;
      if (savesInFlight.current.has(saveKey)) return;

      const ownsViewer =
        viewer?.scope === previewScope && viewer.attachmentId === requestedId;
      savesInFlight.current.add(saveKey);
      setSavingKeys(new Set(savesInFlight.current));
      if (ownsViewer) setViewerSaveNotice(null);
      let message: string;
      try {
        await saveChatImageToLibrary({ attachmentId: requestedId, token });
        message = t(
          '图片已保存到系统相册。',
          'Image saved to your photo library.',
        );
      } catch (error) {
        message =
          error instanceof Error
            ? error.message
            : t(
                '保存图片失败，请重试。',
                'Unable to save the image. Try again.',
              );
      } finally {
        savesInFlight.current.delete(saveKey);
        if (mounted.current) setSavingKeys(new Set(savesInFlight.current));
      }
      if (!mounted.current || previewScopeRef.current !== previewScope) return;
      if (selectedImage.current?.scope !== previewScope) {
        onActionMessage(message);
      } else if (selectedImage.current.attachmentId === requestedId) {
        setViewerSaveNotice(message);
        if (Platform.OS === 'ios')
          AccessibilityInfo.announceForAccessibility(message);
      }
    },
    [images, onActionMessage, previewScope, t, token],
  );
  useImperativeHandle(
    ref,
    () => ({
      openImageViewer,
      openFilePreview,
      saveImage,
    }),
    [openFilePreview, openImageViewer, saveImage],
  );

  useEffect(() => {
    if (!action || consumedAction.current === action) return;
    consumedAction.current = action;
    onActionConsumed?.(action);
    if (action.type === 'file') {
      openFilePreview(action.attachmentId);
      return;
    }
    const index = action.attachmentId
      ? images.findIndex(image => image.id === action.attachmentId)
      : action.index;
    if (index === -1) return;
    if (action.save) {
      const attachmentId = action.attachmentId ?? images[index ?? 0]?.id;
      if (attachmentId) saveImage(attachmentId).catch(() => undefined);
    } else {
      openImageViewer(index);
    }
  }, [
    action,
    images,
    onActionConsumed,
    openFilePreview,
    openImageViewer,
    saveImage,
  ]);

  const showImageActions = (index: number, inViewer = false) => {
    const image = images[index];
    if (!image || savesInFlight.current.has(`${previewScope}:${image.id}`))
      return;
    Alert.alert(
      t('图片操作', 'Image actions'),
      undefined,
      [
        ...(inViewer
          ? []
          : [
              {
                text: t('查看大图', 'View full image'),
                onPress: () => openImageViewer(index),
              },
            ]),
        {
          text: t('保存到相册', 'Save to Photos'),
          onPress: () => saveImage(image.id).catch(() => undefined),
        },
        { text: t('取消', 'Cancel'), style: 'cancel' },
      ],
      { cancelable: true },
    );
  };
  const sourceFor = useCallback(
    (attachment: ChatAttachmentDTO) => ({
      uri: buildApiUrl(attachment.downloadPath!),
      headers: { Authorization: `Bearer ${token}` },
      cache: 'reload' as const,
    }),
    [token],
  );
  if (!validAttachments.length) return null;
  const fileAttachment =
    filePreviewOwner.current === previewScope
      ? files.find(item => item.id === fileId)
      : undefined;
  const single = images.length === 1;
  const columns = images.length === 2 || images.length === 4 ? 2 : 3;
  const imageSize = singleImageSize(
    windowWidth,
    loadedSingleImage?.scope === previewScope
      ? loadedSingleImage.dimensions
      : undefined,
  );
  const imagesPerRow = single ? 1 : columns;
  const rows = Array.from(
    { length: Math.ceil(images.length / imagesPerRow) },
    (_, index) =>
      images.slice(index * imagesPerRow, (index + 1) * imagesPerRow),
  );
  const imageGridWidth = Math.min(
    82 * columns + imageGridGap * (columns - 1),
    Math.floor(windowWidth * 0.72),
  );
  return (
    <View
      style={[s.container, standalone && s.standalone]}
      testID="chat-message-attachments"
    >
      {images.length ? (
        <View
          style={[
            s.imageGrid,
            {
              width: single ? imageSize.width : imageGridWidth,
            },
          ]}
        >
          {rows.map((row, rowIndex) => (
            <View key={row[0].id} style={s.imageRow}>
              {row.map((attachment, columnIndex) => {
                const index = rowIndex * imagesPerRow + columnIndex;
                const failed = imageFailures.has(attachment.id);
                const openImageActions = (event?: GestureResponderEvent) => {
                  if (!onOpenMessageActions) {
                    showImageActions(index);
                    return;
                  }
                  const tile = imageTiles.current.get(attachment.id);
                  const measureSource: MeasureMessageMenuSource = report => {
                    if (
                      !tile ||
                      imageTiles.current.get(attachment.id) !== tile
                    ) {
                      report(null);
                      return;
                    }
                    tile.measureInWindow((x, y, width, height) => {
                      report(
                        imageTiles.current.get(attachment.id) === tile &&
                          width > 0 &&
                          height > 0
                          ? { x, y, width, height }
                          : null,
                      );
                    });
                  };
                  onOpenMessageActions(event, attachment.id, measureSource);
                };
                const imageActions = onOpenMessageActions
                  ? chatMessageToolsPressProps(language, openImageActions)
                  : {
                      accessibilityActions: [
                        {
                          name: 'image-actions',
                          label: t('图片操作', 'Image actions'),
                        },
                      ],
                      onAccessibilityAction: (event: {
                        nativeEvent: { actionName: string };
                      }) => {
                        if (event.nativeEvent.actionName === 'image-actions')
                          openImageActions();
                      },
                      delayLongPress: aiAssistLongPressDelayMs,
                      onLongPress: openImageActions,
                    };
                return (
                  <Pressable
                    {...imageActions}
                    key={attachment.id}
                    ref={tile => {
                      if (tile) imageTiles.current.set(attachment.id, tile);
                      else imageTiles.current.delete(attachment.id);
                    }}
                    collapsable={false}
                    testID="chat-attachment-image"
                    accessibilityRole="button"
                    accessibilityLabel={
                      failed
                        ? t(
                            `重试图片 ${attachment.filename}`,
                            `Retry image ${attachment.filename}`,
                          )
                        : t(
                            `查看图片 ${attachment.filename}`,
                            `View image ${attachment.filename}`,
                          )
                    }
                    accessibilityHint={
                      onOpenMessageActions
                        ? t(
                            '长按打开妙讯工具',
                            'Touch and hold for Miaoxun tools',
                          )
                        : t(
                            '长按显示图片操作',
                            'Touch and hold for image actions',
                          )
                    }
                    onPress={() => {
                      if (failed) clearImageFailure(attachment.id);
                      else openImageViewer(index);
                    }}
                    style={[
                      s.imageTile,
                      single
                        ? { aspectRatio: imageSize.width / imageSize.height }
                        : s.squareTile,
                      standalone && s.standaloneImage,
                      focused && standalone && s.focusedImage,
                      surfaceBorderStyle(
                        failed || !single || !loadedSingleImage
                          ? palette.soft
                          : 'transparent',
                        focused ? palette.mint : palette.border,
                      ),
                    ]}
                  >
                    {failed ? (
                      <View style={s.failure}>
                        <RotateCcw color={palette.rose} size={18} />
                      </View>
                    ) : (
                      <Image
                        key={previewScope}
                        testID="chat-attachment-image-content"
                        accessibilityLabel={attachment.filename}
                        accessibilityIgnoresInvertColors
                        source={sourceFor(attachment)}
                        resizeMode={single ? 'contain' : 'cover'}
                        style={s.image}
                        onLoad={
                          single
                            ? ({ nativeEvent: { source } }) => {
                                if (
                                  !mounted.current ||
                                  previewScopeRef.current !== previewScope ||
                                  !Number.isFinite(source?.width) ||
                                  !Number.isFinite(source?.height) ||
                                  source.width <= 0 ||
                                  source.height <= 0
                                )
                                  return;
                                setLoadedSingleImage(current =>
                                  current?.scope === previewScope &&
                                  current.dimensions.width === source.width &&
                                  current.dimensions.height === source.height
                                    ? current
                                    : {
                                        scope: previewScope,
                                        dimensions: {
                                          width: source.width,
                                          height: source.height,
                                        },
                                      },
                                );
                              }
                            : undefined
                        }
                        onError={() => {
                          if (
                            !mounted.current ||
                            previewScopeRef.current !== previewScope
                          )
                            return;
                          setImageFailures(current =>
                            new Set(current).add(attachment.id),
                          );
                          onActionMessage(
                            t(
                              '图片读取失败，请重试。',
                              'Image unavailable. Try again.',
                            ),
                          );
                        }}
                      />
                    )}
                  </Pressable>
                );
              })}
              {Array.from({ length: imagesPerRow - row.length }, (_, index) => (
                <View key={index} style={s.imageTile} />
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {validAttachments.filter(isChatLocationAttachment).map(attachment => {
        const { address, label } = attachment.data;
        const title =
          (label !== '位置' && label) || address || t('位置', 'Location');
        return (
          <Pressable
            key={attachment.id}
            testID="chat-attachment-location"
            accessibilityRole="button"
            accessibilityLabel={
              address && address !== title ? `${title}，${address}` : title
            }
            accessibilityHint={t('在地图打开此位置', 'Open location in Maps')}
            {...(onOpenMessageActions
              ? chatMessageToolsPressProps(language, event =>
                  onOpenMessageActions(event, attachment.id),
                )
              : undefined)}
            onPress={() => {
              if (isVoiceCallActive()) {
                onActionMessage(
                  t(
                    '请先结束语音通话，再打开地图。',
                    'End the voice call before opening Maps.',
                  ),
                );
                return;
              }
              return openChatLocationInMaps(attachment.data).catch(() =>
                onActionMessage(t('无法打开地图。', 'Could not open Maps.')),
              );
            }}
            style={[
              s.locationCard,
              {
                backgroundColor: palette.surface,
                borderColor: focused ? palette.mint : palette.border,
              },
            ]}
          >
            <View style={[s.locationPin, { backgroundColor: palette.soft }]}>
              <MapPin color={palette.mint} size={22} />
            </View>
            <View style={s.locationCopy}>
              <Text
                numberOfLines={2}
                style={[s.locationLabel, { color: palette.text }]}
              >
                {title}
              </Text>
              <Text numberOfLines={2} style={{ color: palette.secondaryText }}>
                {address && address !== title
                  ? address
                  : t('在地图查看', 'View in Maps')}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {validAttachments
        .filter(
          attachment =>
            attachment.kind === 'video' && attachment.mimeType === 'video/mp4',
        )
        .map(attachment => (
          <ChatVideoMessage
            key={token + ':' + attachment.id}
            {...{ attachment, token, palette, language }}
            standalone={standalone}
            focused={focused}
            onLongPress={
              onOpenMessageActions
                ? event => onOpenMessageActions(event, attachment.id)
                : undefined
            }
          />
        ))}
      {validAttachments.filter(isChatVoiceAttachment).map(attachment => (
        <ChatVoiceMessage
          key={attachment.id}
          attachment={attachment}
          token={token}
          palette={palette}
          language={language}
          onActionMessage={onActionMessage}
          standalone={standalone}
          focused={focused}
          bubbleBackground={voiceBubbleBackground}
          onOpenMessageActions={onOpenMessageActions}
        />
      ))}
      {files.map(attachment => (
        <Pressable
          key={attachment.id}
          testID="chat-attachment-file"
          accessibilityRole="button"
          accessibilityLabel={t(
            `预览文件 ${attachment.filename}`,
            `Preview file ${attachment.filename}`,
          )}
          accessibilityActions={
            onOpenMessageActions
              ? [
                  {
                    name: 'message-actions',
                    label: t('消息操作', 'Message actions'),
                  },
                ]
              : undefined
          }
          onAccessibilityAction={event => {
            if (event.nativeEvent.actionName === 'message-actions')
              onOpenMessageActions?.(undefined, attachment.id);
          }}
          onLongPress={
            onOpenMessageActions
              ? event => onOpenMessageActions(event, attachment.id)
              : undefined
          }
          onPress={() => openFilePreview(attachment.id)}
          style={[
            s.fileRow,
            standalone && s.standaloneFile,
            surfaceBorderStyle(
              standalone ? palette.surface : 'transparent',
              focused ? palette.mint : palette.border,
            ),
          ]}
        >
          <FileText color={palette.mint} size={20} />
          <View style={s.fileCopy}>
            <Text numberOfLines={1} style={colorStyle(palette.text)}>
              {attachment.filename}
            </Text>
            <Text style={colorStyle(palette.secondaryText)}>
              {formatBytes(attachment.byteSize)}
            </Text>
          </View>
        </Pressable>
      ))}
      {viewerAttachment ? (
        <ChatAttachmentViewer
          key={previewScope}
          images={images}
          index={viewerIndex}
          language={language}
          reduceMotion={reduceMotion}
          saving={viewerSaving}
          notice={viewerSaveNotice}
          sourceFor={sourceFor}
          onSelect={openImageViewer}
          onActions={() => showImageActions(viewerIndex, true)}
          onClose={closeImageViewer}
        />
      ) : null}
      <ChatPageModal
        visible={Boolean(fileAttachment)}
        backgroundColor={palette.background}
        reduceMotion={reduceMotion}
        onBack={closeFilePreview}
        testID="chat-attachment-file-preview"
      >
        <ChatHeader
          title={fileAttachment?.filename ?? t('文件预览', 'File preview')}
          palette={palette}
          language={language}
          onBack={closeFilePreview}
          backTestID="chat-attachment-file-back"
        />
        <ScrollView contentContainerStyle={s.filePreview}>
          {fileState.status === 'loading' ? (
            <ActivityIndicator
              testID="chat-attachment-file-loading"
              color={palette.mint}
            />
          ) : null}
          {fileState.status === 'ready' ? (
            <Text
              testID="chat-attachment-file-body"
              selectable
              style={[s.fileBody, colorStyle(palette.text)]}
            >
              {fileState.text}
            </Text>
          ) : null}
          {fileState.status === 'error' && fileAttachment ? (
            <>
              <Text accessibilityRole="alert" style={colorStyle(palette.rose)}>
                {fileState.message}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => openFilePreview(fileAttachment.id)}
                style={[
                  s.fileRetry,
                  surfaceBorderStyle(palette.surface, palette.border),
                ]}
              >
                <Text style={colorStyle(palette.text)}>
                  {t('重试', 'Retry')}
                </Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      </ChatPageModal>
    </View>
  );
});

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

const colorStyle = (color: string) => ({ color });
const surfaceBorderStyle = (backgroundColor: string, borderColor: string) => ({
  backgroundColor,
  borderColor,
});

const s = StyleSheet.create({
  locationCard: {
    minHeight: 64,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
  },
  locationCopy: { flexShrink: 1, gap: 3 },
  locationPin: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationLabel: { fontSize: 15, fontWeight: '700' },
  container: { gap: 8, marginTop: 8, maxWidth: 300 },
  standalone: { marginTop: 0 },
  imageGrid: { gap: imageGridGap, maxWidth: '100%' },
  imageRow: {
    flexDirection: 'row',
    gap: imageGridGap,
  },
  imageTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 8,
    overflow: 'hidden',
  },
  squareTile: { aspectRatio: 1 },
  standaloneImage: { borderRadius: 12 },
  focusedImage: { borderWidth: 1 },
  image: { height: '100%', width: '100%' },
  failure: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 6,
  },
  fileRow: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  standaloneFile: {
    borderRadius: 12,
    borderWidth: 1,
    width: 220,
    maxWidth: '100%',
  },
  fileCopy: { flex: 1, minWidth: 0, gap: 2 },
  filePreview: { padding: 16 },
  fileBody: {
    fontFamily: 'monospace',
    fontSize: 14,
    lineHeight: 21,
  },
  fileRetry: {
    alignSelf: 'flex-start',
    minHeight: 44,
    marginTop: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
});
