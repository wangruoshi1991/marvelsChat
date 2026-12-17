import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { Check } from 'lucide-react-native';
import { albumStyles as styles } from './chatAlbumStyles';
import type { AlbumPageProps } from './chatPhotoAlbumTypes';
import { AlbumTextButton } from './ChatAlbumTextButton';
import type { AlbumState } from './useChatAlbumState';
import type { useChatAlbumPreview } from './useChatAlbumPreview';
import { sendChatAlbumPhotos } from './sendChatAlbumPhotos';

export function ChatAlbumFooter({
  album,
  preview,
  options,
  footerTextColor,
  controls,
  originalCheckColor,
  sendingColor,
  sendIconColor,
}: {
  album: AlbumState;
  preview: ReturnType<typeof useChatAlbumPreview>;
  options: AlbumPageProps;
  footerTextColor: string;
  controls: {
    previewFooter: ViewStyle;
    badgeSelected: ViewStyle;
    send: ViewStyle;
    sendText: TextStyle;
  };
  originalCheckColor: string;
  sendingColor: string;
  sendIconColor: string;
}) {
  const { palette, routeBack } = options;
  const {
    t,
    selected,
    busy,
    canSendOriginal,
    original,
    exportBusy,
    edits,
    setError,
    setOriginal,
  } = album;
  const { displayed, openSelectedPhoto } = preview;
  const send = () => sendChatAlbumPhotos(options, album);
  // Recreate the standalone Android footer when leaving the dark preview.
  const footerKey =
    Platform.OS === 'android' && routeBack
      ? displayed
        ? 'preview'
        : 'grid'
      : undefined;
  return (
    <View
      key={footerKey}
      style={[
        styles.footer,
        displayed
          ? controls.previewFooter
          : {
              borderColor: palette.border,
              backgroundColor: palette.background,
            },
      ]}
    >
      <View style={styles.footerActions}>
        {displayed ? null : (
          <AlbumTextButton
            disabled={!selected.length || busy}
            color={palette.text}
            label={t('预览所选', 'Preview selection')}
            onPress={() => openSelectedPhoto(selected[0])}
          />
        )}
        {canSendOriginal || original ? (
          <Pressable
            testID="chat-album-original"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: original, disabled: busy }}
            disabled={busy}
            onPress={() => {
              if (exportBusy.current) return;
              if (!original && edits.current.size > 0) {
                setError(
                  t(
                    '已编辑的照片按普通图片发送。请重置编辑或取消选择后再选原图。',
                    'Edited photos use normal send. Reset or deselect them to use Original.',
                  ),
                );
                return;
              }
              setOriginal(value => !value);
              setError('');
            }}
            style={[styles.originalOption, busy && styles.disabled]}
          >
            <View
              style={[
                styles.originalCheck,
                { borderColor: footerTextColor },
                original && controls.badgeSelected,
              ]}
            >
              {original ? <Check color={originalCheckColor} size={12} /> : null}
            </View>
            <Text style={[styles.buttonCopy, { color: footerTextColor }]}>
              {t('原图', 'Original')}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="chat-album-send"
          accessibilityRole="button"
          accessibilityState={{ disabled: !selected.length || busy, busy }}
          disabled={!selected.length || busy}
          onPress={send}
          style={[controls.send, (!selected.length || busy) && styles.disabled]}
        >
          {busy ? (
            <ActivityIndicator color={sendingColor} />
          ) : (
            <Check color={sendIconColor} size={16} />
          )}
          <Text style={controls.sendText}>
            {busy
              ? t('正在准备照片', 'Preparing photos')
              : selected.length
              ? t(`发送（${selected.length}）`, `Send (${selected.length})`)
              : t('发送', 'Send')}
          </Text>
        </Pressable>
      </View>
      {original ? (
        <Text
          testID="chat-album-original-disclosure"
          style={[styles.originalDisclosure, { color: footerTextColor }]}
        >
          {t(
            '原图仅支持 JPEG，可能包含拍摄位置等照片信息。',
            'Originals must be JPEG and may include details like where the photo was taken.',
          )}
        </Text>
      ) : null}
    </View>
  );
}
