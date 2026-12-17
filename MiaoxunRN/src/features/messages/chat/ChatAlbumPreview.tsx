import React from 'react';
import { View, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { supportsChatPhotoEditing } from '../../../services/chatPhotoLibrary';
import { albumStyles as styles } from './chatAlbumStyles';
import { AlbumTextButton } from './ChatAlbumTextButton';
import type { AlbumState } from './useChatAlbumState';
import { AlbumPhoto } from './ChatAlbumPhoto';
import type { useChatAlbumPreview } from './useChatAlbumPreview';

export function ChatAlbumPreview({
  album,
  preview,
  displayed,
  previewStyle,
  colors,
}: {
  album: AlbumState;
  preview: ReturnType<typeof useChatAlbumPreview>;
  displayed: string;
  previewStyle: ViewStyle;
  colors: {
    photo: string;
    edit: string;
    previous: string;
    toggleSelection: string;
    next: string;
  };
}) {
  const { edits, t, busy, selected, toggle, paging } = album;
  const {
    previewSwipe,
    beginEdit,
    previewIndex,
    movePreview,
    previewCount,
    previewHasMore,
  } = preview;
  return (
    <View style={previewStyle}>
      <GestureDetector gesture={previewSwipe}>
        <View style={styles.previewImage} collapsable={false}>
          <AlbumPhoto
            key={displayed}
            localUri={edits.current.get(displayed)?.photo.uri}
            id={displayed}
            preview
            color={colors.photo}
            retryLabel={t(
              '照片读取失败，点击重试',
              'Photo unavailable. Tap to retry.',
            )}
          />
        </View>
      </GestureDetector>
      <View style={styles.previewNavigation}>
        {supportsChatPhotoEditing() ? (
          <AlbumTextButton
            disabled={busy}
            color={colors.edit}
            testID="chat-album-edit"
            label={t('编辑', 'Edit')}
            onPress={() => beginEdit(displayed)}
          />
        ) : null}
        <AlbumTextButton
          disabled={previewIndex <= 0 || busy}
          color={colors.previous}
          label={t('上一张', 'Previous')}
          onPress={() => movePreview(-1)}
        />
        <AlbumTextButton
          disabled={busy}
          color={colors.toggleSelection}
          testID="chat-album-preview-toggle"
          label={
            selected.includes(displayed)
              ? t('取消选择', 'Deselect')
              : t('选择', 'Select')
          }
          onPress={() => toggle(displayed)}
        />
        <AlbumTextButton
          disabled={
            busy ||
            (previewIndex >= previewCount - 1 && (!previewHasMore || paging))
          }
          color={colors.next}
          label={
            paging && previewIndex === previewCount - 1
              ? t('加载中…', 'Loading…')
              : t('下一张', 'Next')
          }
          onPress={() => movePreview(1)}
        />
      </View>
    </View>
  );
}
