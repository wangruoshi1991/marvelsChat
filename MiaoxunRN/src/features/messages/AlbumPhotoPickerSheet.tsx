import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Language } from '../session/sessionTypes';
import type { Palette } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import {
  OwnedPhoto,
  stationContentApi,
} from '../../services/api/stationContentApi';
import { Action } from './ContentPreviewMessageCard';
import { PrivateReferenceImage } from './PrivateReferenceImage';

export function AlbumPhotoPickerSheet({
  token,
  userId,
  currentPhotoId,
  palette,
  language,
  onSelect,
  onClose,
  titleRef,
}: {
  token: string;
  userId: string;
  currentPhotoId?: string;
  palette: Palette;
  language: Language;
  onSelect: (photo: OwnedPhoto) => void;
  onClose: () => void;
  titleRef?: React.Ref<Text>;
}) {
  const [photos, setPhotos] = useState<OwnedPhoto[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState(currentPhotoId);
  const selected = photos.find(photo => photo.id === selectedId);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  useEffect(() => {
    let current = true;
    stationContentApi
      .listRecentOwnedPhotos(token, userId)
      .then(list => {
        if (!current) return;
        setPhotos(list);
        setState('ready');
      })
      .catch(() => {
        if (current) setState('error');
      });
    return () => {
      current = false;
    };
  }, [attempt, token, userId]);

  return (
    <View style={[s.screen, { backgroundColor: palette.background }]}>
      <View style={s.header}>
        <Action
          testID="album-photo-cancel"
          label={t('取消', 'Cancel')}
          palette={palette}
          onPress={onClose}
        />
        <Text
          ref={titleRef}
          accessibilityRole="header"
          style={[s.title, { color: palette.text }]}
        >
          {t('选择小站照片', 'Choose a Station photo')}
        </Text>
      </View>
      <Text style={[s.note, { color: palette.secondaryText }]}>
        {t(
          '这里显示本人最近上传的照片。较早的照片可在会话内查找并选择。',
          'Choose from your recent uploads. Find and select older photos in the chat.',
        )}
      </Text>
      <FlatList
        data={photos}
        keyExtractor={item => item.id}
        style={s.list}
        removeClippedSubviews={false}
        contentContainerStyle={s.body}
        renderItem={({ item }) => {
          const checked = selectedId === item.id;
          const filename =
            item.originalFilename || t('未命名照片', 'Unnamed photo');
          return (
            <Pressable
              testID={`album-photo-item-${item.id}`}
              accessibilityRole="radio"
              accessibilityLabel={filename}
              accessibilityState={{ checked }}
              onPress={() => setSelectedId(item.id)}
              style={[
                s.row,
                {
                  backgroundColor: checked ? palette.soft : palette.surface,
                  borderColor: checked ? palette.mint : palette.border,
                },
              ]}
            >
              <PrivateReferenceImage
                token={token}
                mediaAssetId={item.id}
                label={filename}
                palette={palette}
                language={language}
                style={s.thumbnail}
              />
              <Text style={[s.filename, { color: palette.text }]}>
                {filename}
              </Text>
              <Text accessible={false} style={{ color: palette.secondaryText }}>
                {checked ? '✓' : '○'}
              </Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={s.status}>
            <Text
              accessibilityLiveRegion="polite"
              style={{
                color: state === 'error' ? palette.rose : palette.secondaryText,
              }}
            >
              {state === 'loading'
                ? t('正在加载照片…', 'Loading photos…')
                : state === 'error'
                ? t('无法加载照片。', 'Could not load photos.')
                : t('近期没有已上传的照片。', 'No recent photo uploads.')}
            </Text>
            {state === 'error' ? (
              <Action
                testID="album-photo-retry"
                label={t('重试', 'Retry')}
                palette={palette}
                onPress={() => {
                  setState('loading');
                  setAttempt(value => value + 1);
                }}
              />
            ) : null}
          </View>
        }
      />
      <View
        style={[
          s.footer,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Action
          testID="album-photo-confirm"
          label={t('使用所选照片', 'Use selected photo')}
          palette={palette}
          primary
          disabled={!selected || state !== 'ready'}
          onPress={() => {
            if (selected && state === 'ready') onSelect(selected);
          }}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { padding: 12, gap: 12, flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontWeight: '600', fontSize: 20 },
  note: { marginHorizontal: 16, marginBottom: 8, lineHeight: 21 },
  list: { flex: 1 },
  body: { padding: 16, gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    gap: 12,
  },
  thumbnail: { width: 58, height: 58, borderRadius: 6 },
  filename: { flex: 1, fontWeight: '600' },
  status: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16 },
});
