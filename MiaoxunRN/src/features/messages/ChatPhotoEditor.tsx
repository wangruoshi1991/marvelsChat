import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import {
  exportEditedChatPhoto,
  readChatPhoto,
  releaseChatAlbumPhoto,
  type ChatPhotoEdit,
  type ChatPhotoExport,
} from '../../services/chatPhotoLibrary';
import { textFor } from '../../shared/i18n';
import type { Language } from '../session/sessionTypes';

const fullPhoto: ChatPhotoEdit = { turns: 0, x: 0, y: 0, width: 1, height: 1 };

type Size = { width: number; height: number };
type Point = { x: number; y: number };

function unit(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function ChatPhotoEditor({
  id,
  initialEdit = fullPhoto,
  language,
  onCancel,
  onApply,
}: {
  id: string;
  initialEdit?: ChatPhotoEdit;
  language: Language;
  onCancel: () => void;
  onApply: (edit: ChatPhotoEdit, photo?: ChatPhotoExport) => boolean;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [edit, setEdit] = useState(initialEdit);
  const [uri, setUri] = useState<string>();
  const [source, setSource] = useState<Size>();
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const applying = useRef(false);
  const drag = useRef<{
    origin: Point;
    page: Point;
    previous: ChatPhotoEdit;
  } | null>(null);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    readChatPhoto(id, true).then(
      value => {
        if (current) setUri(value);
      },
      () => {
        if (current) setPreviewFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [id, previewAttempt]);

  const sideways = edit.turns % 2 === 1;
  const naturalWidth = (sideways ? source?.height : source?.width) || 1;
  const naturalHeight = (sideways ? source?.width : source?.height) || 1;
  const scale = Math.min(
    stage.width / naturalWidth,
    stage.height / naturalHeight,
  );
  const frameWidth = naturalWidth * scale;
  const frameHeight = naturalHeight * scale;
  const ready = !!source && !previewFailed && frameWidth > 0 && frameHeight > 0;
  const startCrop = ({ nativeEvent }: GestureResponderEvent) => {
    const { locationX, locationY, pageX, pageY } = nativeEvent;
    drag.current = {
      origin: {
        x: unit(locationX / frameWidth),
        y: unit(locationY / frameHeight),
      },
      page: { x: pageX, y: pageY },
      previous: edit,
    };
  };
  const moveCrop = ({ nativeEvent }: GestureResponderEvent) => {
    const current = drag.current;
    if (!current || nativeEvent.touches.length !== 1) return;
    const { origin, page, previous } = current;
    const end = {
      x: unit(origin.x + (nativeEvent.pageX - page.x) / frameWidth),
      y: unit(origin.y + (nativeEvent.pageY - page.y) / frameHeight),
    };
    const width = Math.abs(end.x - origin.x);
    const height = Math.abs(end.y - origin.y);
    const valid = width * frameWidth >= 12 && height * frameHeight >= 12;
    setEdit(
      valid
        ? {
            turns: previous.turns,
            x: Math.min(origin.x, end.x),
            y: Math.min(origin.y, end.y),
            width,
            height,
          }
        : previous,
    );
    setError('');
  };
  const cancelCrop = () => {
    if (drag.current) setEdit(drag.current.previous);
    drag.current = null;
  };

  const rotate = () => {
    setEdit(current => ({
      turns: (current.turns + 1) % 4,
      x: unit(1 - current.y - current.height),
      y: current.x,
      width: current.height,
      height: current.width,
    }));
    setError('');
  };
  const square = () => {
    const size = Math.min(naturalWidth, naturalHeight);
    const width = size / naturalWidth;
    const height = size / naturalHeight;
    setEdit({
      ...edit,
      x: (1 - width) / 2,
      y: (1 - height) / 2,
      width,
      height,
    });
    setError('');
  };

  const apply = async () => {
    if (!ready || applying.current || drag.current) return;
    applying.current = true;
    setBusy(true);
    setError('');
    let photo: ChatPhotoExport | undefined;
    let accepted = false;
    try {
      if (edit.turns !== 0 || edit.width !== 1 || edit.height !== 1)
        photo = await exportEditedChatPhoto(id, edit);
      if (active.current) {
        accepted = onApply(edit, photo);
        if (!accepted)
          setError(t('当前无法保存编辑。', 'Could not keep this edit.'));
      }
    } catch {
      if (active.current)
        setError(
          t(
            '无法生成编辑后的照片，请检查相册权限后重试。',
            'Could not prepare the edited photo. Check photo access and retry.',
          ),
        );
    } finally {
      if (photo && !accepted)
        await releaseChatAlbumPhoto(photo.chatAlbumKey).catch(() => undefined);
      applying.current = false;
      if (active.current) setBusy(false);
    }
  };

  const cropLeft = edit.x * frameWidth;
  const cropTop = edit.y * frameHeight;
  const cropWidth = edit.width * frameWidth;
  const cropHeight = edit.height * frameHeight;
  const renderWidth = sideways ? frameHeight : frameWidth;
  const renderHeight = sideways ? frameWidth : frameHeight;
  return (
    <View testID="chat-photo-editor" style={styles.page}>
      {Platform.OS === 'android' ? (
        <StatusBar barStyle="light-content" />
      ) : null}
      <View style={styles.header}>
        <Pressable
          testID="chat-photo-editor-cancel"
          accessibilityRole="button"
          accessibilityLabel={t('取消编辑', 'Cancel edit')}
          onPress={() => {
            active.current = false;
            onCancel();
          }}
          style={styles.back}
        >
          <ArrowLeft color="#FFFFFF" size={22} />
        </Pressable>
        <Text style={styles.title}>{t('编辑照片', 'Edit photo')}</Text>
        <EditorButton
          testID="chat-photo-editor-apply"
          label={busy ? t('处理中…', 'Preparing…') : t('完成', 'Done')}
          disabled={!ready || busy}
          onPress={apply}
          primary
        />
      </View>
      <View
        style={styles.stage}
        onLayout={({ nativeEvent: { layout } }) =>
          setStage({ width: layout.width, height: layout.height })
        }
      >
        {!ready && !previewFailed ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : null}
        {uri && !previewFailed ? (
          <View style={{ width: frameWidth, height: frameHeight }}>
            <Image
              source={{ uri }}
              accessible={false}
              resizeMode="stretch"
              onLoad={({ nativeEvent: { source: loaded } }) => {
                if (loaded?.width > 0 && loaded?.height > 0)
                  setSource({ width: loaded.width, height: loaded.height });
                else setPreviewFailed(true);
              }}
              onError={() => setPreviewFailed(true)}
              style={[
                styles.image,
                {
                  width: Math.max(1, renderWidth),
                  height: Math.max(1, renderHeight),
                  left: (frameWidth - renderWidth) / 2,
                  top: (frameHeight - renderHeight) / 2,
                  transform: [{ rotate: `${edit.turns * 90}deg` }],
                },
              ]}
            />
            {ready ? (
              <View
                testID="chat-photo-editor-crop"
                style={StyleSheet.absoluteFill}
                onStartShouldSetResponder={() => !applying.current}
                onResponderGrant={startCrop}
                onResponderMove={moveCrop}
                onResponderRelease={() => {
                  drag.current = null;
                }}
                onResponderTerminate={cancelCrop}
              >
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <View style={[styles.shade, { height: cropTop }]} />
                  <View
                    style={[
                      styles.shade,
                      styles.bottomShade,
                      { top: cropTop + cropHeight },
                    ]}
                  />
                  <View
                    style={[
                      styles.shade,
                      {
                        top: cropTop,
                        width: cropLeft,
                        height: cropHeight,
                        right: undefined,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.shade,
                      {
                        top: cropTop,
                        left: cropLeft + cropWidth,
                        height: cropHeight,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.crop,
                      {
                        left: cropLeft,
                        top: cropTop,
                        width: cropWidth,
                        height: cropHeight,
                      },
                    ]}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
        {previewFailed ? (
          <EditorButton
            label={t(
              '照片读取失败，点击重试',
              'Photo unavailable. Tap to retry.',
            )}
            onPress={() => {
              setUri(undefined);
              setSource(undefined);
              setPreviewFailed(false);
              setPreviewAttempt(attempt => attempt + 1);
            }}
          />
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Text style={styles.hint}>
        {t(
          '在图上拖动，框选要保留的区域。',
          'Drag on the photo to keep the area you select.',
        )}
      </Text>
      <View style={styles.tools}>
        <EditorButton
          testID="chat-photo-editor-rotate"
          label={t('旋转', 'Rotate')}
          disabled={!ready || busy}
          onPress={rotate}
        />
        <EditorButton
          testID="chat-photo-editor-square"
          label={t('正方形', 'Square')}
          disabled={!ready || busy}
          onPress={square}
        />
        <EditorButton
          testID="chat-photo-editor-reset"
          label={t('重置', 'Reset')}
          disabled={!ready || busy}
          onPress={() => {
            setEdit(fullPhoto);
            setError('');
          }}
        />
      </View>
    </View>
  );
}

function EditorButton({
  label,
  disabled,
  onPress,
  primary,
  testID,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  primary?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        primary && styles.primary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
  },
  title: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  back: {
    minWidth: 44,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { position: 'absolute' },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: '#0000009C',
  },
  bottomShade: { bottom: 0 },
  crop: { position: 'absolute', borderWidth: 1, borderColor: '#FFFFFF' },
  hint: {
    color: '#CCCCCC',
    textAlign: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tools: { flexDirection: 'row', justifyContent: 'space-evenly', padding: 8 },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  primary: { borderRadius: 6, backgroundColor: '#087A45' },
  buttonText: { color: '#FFFFFF', fontWeight: '600' },
  disabled: { opacity: 0.42 },
  error: { color: '#FFB4BC', textAlign: 'center', paddingHorizontal: 12 },
});
