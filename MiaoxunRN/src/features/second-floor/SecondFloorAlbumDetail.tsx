import React, { useMemo, useRef, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check } from 'lucide-react-native';
import type { StationAlbumDTO, StationMediaAssetDTO } from '../../models/api';
import { confirm } from '../../shared/dialog';
import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import type { ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { StationContentEditorHeader } from '../station/StationContentEditorUi';
import { StationContentDetailHero } from '../station/StationContentManageViews';
import { StationMediaGridImage } from '../station/StationMediaGridImage';

const columns = 3;
type PhotoRow = {
  id: string;
  photos: Array<StationMediaAssetDTO | null>;
};
const titleMaxLength = 120;

export function SecondFloorAlbumDetail({
  album,
  photos,
  loading,
  loadError,
  busy,
  token,
  language,
  palette,
  onBack,
  onEdit,
  onReload,
  onRename,
  onDeletePhotos,
  onActionError,
}: {
  album: StationAlbumDTO;
  photos: StationMediaAssetDTO[];
  loading: boolean;
  loadError: boolean;
  busy: boolean;
  token: string;
  language: Language;
  palette: ThemeColors;
  onBack: () => void;
  onEdit: () => void;
  onReload: () => void;
  onRename: (title: string) => Promise<void>;
  onDeletePhotos: (ids: string[]) => Promise<string[]>;
  onActionError: (error: unknown) => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const isCurrent = useCurrentScope(album.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const draftText = useRef('');
  const titleEditing = useRef(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [deleting, setDeleting] = useState(false);
  const deletePending = useRef(false);
  const actionsDisabled = busy || deleting;
  const selectedIds = photos
    .filter(photo => selected.has(photo.id))
    .map(photo => photo.id);
  const selecting = selectedIds.length > 0;

  const finishTitle = (save: boolean) => {
    if (!titleEditing.current) return;
    titleEditing.current = false;
    setEditing(false);
    const next = draftText.current.trim();
    if (save && next && next !== album.title) {
      onRename(next).catch(error => {
        if (isCurrent()) onActionError(error);
      });
    }
  };

  const startTitle = () => {
    if (actionsDisabled) return;
    if (selecting) {
      setSelected(new Set());
      return;
    }
    titleEditing.current = true;
    draftText.current = album.title;
    setDraft(album.title);
    setEditing(true);
  };

  const toggle = (id: string) =>
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const cancelSelection = () => {
    if (!deletePending.current) setSelected(new Set());
  };

  const deleteSelected = async () => {
    if (busy || deletePending.current || !selectedIds.length) return;
    deletePending.current = true;
    setDeleting(true);
    try {
      if (
        !(await confirm({
          title: t('删除照片', 'Delete photos'),
          message: t(
            `删除 ${selectedIds.length} 张照片？此操作不可撤销`,
            `Delete ${selectedIds.length} photos? This action cannot be undone.`,
          ),
          cancel: { text: t('取消', 'Cancel') },
          accept: { text: t('删除', 'Delete') },
          destructive: true,
        })) ||
        !isCurrent()
      ) {
        return;
      }
      const failed = await onDeletePhotos(selectedIds);
      if (isCurrent()) setSelected(new Set(failed));
    } catch (error) {
      if (isCurrent()) onActionError(error);
    } finally {
      deletePending.current = false;
      if (isCurrent()) setDeleting(false);
    }
  };

  const rows = useMemo(() => {
    const result: PhotoRow[] = [];
    for (let start = 0; start < photos.length; start += columns) {
      result.push({
        id: photos[start].id,
        photos: Array.from(
          { length: columns },
          (_, column) => photos[start + column] ?? null,
        ),
      });
    }
    return result;
  }, [photos]);

  return (
    <View
      style={[
        styles.stationEditorScreen,
        { backgroundColor: palette.background },
      ]}
    >
      <StationContentEditorHeader
        action={t('编辑', 'Edit')}
        actionDisabled={actionsDisabled || selecting || editing}
        onAction={onEdit}
        onBack={() => {
          if (!deletePending.current) onBack();
        }}
        palette={palette}
        title={t('相册详情', 'Album')}
      />
      <FlashList
        data={rows}
        extraData={selected}
        keyExtractor={row => row.id}
        onScrollBeginDrag={cancelSelection}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.stationEditorBody}
        ListHeaderComponent={
          <>
            <StationContentDetailHero
              item={album}
              body={album.description}
              language={language}
              palette={palette}
              title={
                editing ? (
                  <>
                    <TextInput
                      accessibilityLabel={t('相册名称', 'Album name')}
                      autoFocus
                      maxLength={titleMaxLength}
                      onBlur={() => finishTitle(true)}
                      onSubmitEditing={() => finishTitle(true)}
                      onChangeText={value => {
                        draftText.current = value;
                        setDraft(value);
                      }}
                      returnKeyType="done"
                      style={[
                        styles.stationContentDetailTitle,
                        albumStyles.titleInput,
                        { color: palette.text },
                      ]}
                      value={draft}
                    />
                    <View style={albumStyles.titleActions}>
                      <Text
                        style={[
                          styles.stationContentDetailMeta,
                          { color: palette.secondaryText },
                        ]}
                      >
                        {draft.length}/{titleMaxLength}
                      </Text>
                      <Pressable
                        accessibilityLabel={t('取消改名', 'Cancel rename')}
                        accessibilityRole="button"
                        onPress={() => finishTitle(false)}
                      >
                        <Text
                          style={[
                            styles.stationContentDetailMeta,
                            { color: palette.text },
                          ]}
                        >
                          {t('取消', 'Cancel')}
                        </Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <Pressable
                    accessibilityLabel={t('编辑相册名称', 'Edit album name')}
                    accessibilityValue={{ text: album.title }}
                    accessibilityRole="button"
                    disabled={actionsDisabled}
                    onPress={startTitle}
                  >
                    <Text
                      style={[
                        styles.stationContentDetailTitle,
                        { color: palette.text },
                      ]}
                    >
                      {album.title}
                    </Text>
                  </Pressable>
                )
              }
            />
            <View
              style={[
                styles.stationEditorSection,
                {
                  backgroundColor: palette.surface,
                  borderBottomColor: palette.border,
                },
              ]}
            >
              <Pressable
                accessible={false}
                onPress={selecting ? cancelSelection : undefined}
              >
                <Text
                  style={[
                    styles.stationEditorSectionTitle,
                    { color: palette.text },
                  ]}
                >
                  {t(
                    loading || loadError ? '照片' : `照片 ${photos.length}`,
                    loading || loadError ? 'Photos' : `Photos ${photos.length}`,
                  )}
                </Text>
              </Pressable>
              {loading ? (
                <ActivityIndicator
                  accessibilityLabel={t('正在加载照片', 'Loading photos')}
                  color={palette.secondaryText}
                />
              ) : loadError ? (
                <Pressable accessibilityRole="button" onPress={onReload}>
                  <Text
                    style={[styles.relationshipEmpty, { color: palette.rose }]}
                  >
                    {t(
                      '照片加载失败，点按重试',
                      'Could not load photos. Tap to retry.',
                    )}
                  </Text>
                </Pressable>
              ) : photos.length === 0 ? (
                <Text
                  style={[
                    styles.relationshipEmpty,
                    { color: palette.secondaryText },
                  ]}
                >
                  {t('暂无照片', 'No photos yet')}
                </Text>
              ) : null}
            </View>
          </>
        }
        ListFooterComponent={
          <Pressable
            accessible={false}
            style={albumStyles.blank}
            testID="album-photo-grid-blank"
            onPress={selecting ? cancelSelection : undefined}
          />
        }
        ListFooterComponentStyle={albumStyles.footer}
        renderItem={({ item: row, target }) => (
          <View style={albumStyles.row}>
            {row.photos.map((photo, column) => {
              if (!photo) {
                return (
                  <Pressable
                    accessible={false}
                    key={column}
                    onPress={selecting ? cancelSelection : undefined}
                    style={albumStyles.tile}
                  />
                );
              }
              const checked = selected.has(photo.id);
              const selectPhoto = () => {
                if (!editing && !actionsDisabled) toggle(photo.id);
              };
              return (
                <Pressable
                  key={photo.id}
                  accessibilityLabel={
                    photo.originalFilename || t('照片', 'Photo')
                  }
                  accessibilityRole="button"
                  accessibilityState={{ selected: checked }}
                  disabled={actionsDisabled}
                  onLongPress={selectPhoto}
                  onPress={selecting ? () => toggle(photo.id) : undefined}
                  accessibilityActions={[
                    { name: 'longpress', label: t('选择照片', 'Select photo') },
                  ]}
                  onAccessibilityAction={event => {
                    if (event.nativeEvent.actionName === 'longpress') {
                      selectPhoto();
                    }
                  }}
                  style={[
                    styles.stationManageMediaItem,
                    albumStyles.tile,
                    { backgroundColor: palette.soft },
                  ]}
                >
                  {target !== 'Measurement' &&
                    (photo.status === 'uploaded' ? (
                      <StationMediaGridImage
                        key={photo.id}
                        assetId={photo.id}
                        token={token}
                        language={language}
                        color={palette.text}
                        style={styles.stationManageMediaImage}
                        retryInteractive={!selecting && !actionsDisabled}
                        onRetryLongPress={selectPhoto}
                      />
                    ) : (
                      <Text
                        style={[
                          styles.stationAlbumCoverText,
                          { color: palette.secondaryText },
                        ]}
                      >
                        {photo.status === 'rejected'
                          ? t('上传失败', 'Upload failed')
                          : t('上传中', 'Uploading')}
                      </Text>
                    ))}
                  {checked ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.stationManageMediaDelete,
                        albumStyles.checked,
                        { backgroundColor: palette.surface },
                      ]}
                    >
                      <Check size={16} color={palette.mint} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
      />
      {selecting ? (
        <View
          style={[
            styles.stationEditorSection,
            {
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            disabled={actionsDisabled}
            onPress={deleteSelected}
            style={[
              styles.stationEditorDeleteButton,
              { borderColor: palette.rose },
              actionsDisabled && styles.disabledButton,
            ]}
          >
            <Text
              style={[styles.stationEditorDeleteText, { color: palette.rose }]}
            >
              {t(
                `删除（${selectedIds.length}）`,
                `Delete (${selectedIds.length})`,
              )}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const albumStyles = StyleSheet.create({
  titleInput: { padding: 0 },
  titleActions: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', gap: 2, marginBottom: 2, paddingHorizontal: 18 },
  tile: { flex: 1, width: undefined },
  checked: { bottom: undefined, top: 6 },
  footer: { flexGrow: 1 },
  blank: { flex: 1, minHeight: 40 },
});
