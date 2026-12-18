import React from 'react';
import { Pressable, ScrollView, type ViewStyle } from 'react-native';
import { albumStyles as styles } from './chatAlbumStyles';
import type { AlbumState } from './useChatAlbumState';
import { AlbumPhoto } from './ChatAlbumPhoto';
import type { useChatAlbumPreview } from './useChatAlbumPreview';

export function ChatAlbumSelection({
  album,
  preview,
  strip,
  thumbnailColor,
}: {
  album: AlbumState;
  preview: ReturnType<typeof useChatAlbumPreview>;
  strip: {
    previewSelection: ViewStyle;
    selectedPhoto: ViewStyle;
    selectedPhotoActive: ViewStyle;
  };
  thumbnailColor: string;
}) {
  const { selected, t, busy, items, setPreview, edits } = album;
  const { displayed, previewItems, openSelectedPhoto } = preview;
  return (
    <ScrollView
      horizontal
      testID="chat-album-preview-selection"
      style={strip.previewSelection}
      contentContainerStyle={styles.previewSelectionContent}
      showsHorizontalScrollIndicator={false}
    >
      {selected.map((id, index) => (
        <Pressable
          key={id}
          accessibilityRole="imagebutton"
          accessibilityLabel={t(
            `预览已选照片 ${index + 1}`,
            `Preview selected photo ${index + 1}`,
          )}
          accessibilityState={{
            selected: id === displayed,
            disabled: busy,
          }}
          disabled={busy}
          onPress={() => {
            if (!previewItems && items.some(item => item.id === id)) {
              setPreview({ id });
            } else openSelectedPhoto(id);
          }}
          style={[
            strip.selectedPhoto,
            id === displayed && strip.selectedPhotoActive,
          ]}
        >
          <AlbumPhoto
            id={id}
            color={thumbnailColor}
            localUri={edits.current.get(id)?.photo.uri}
          />
        </Pressable>
      ))}
    </ScrollView>
  );
}
