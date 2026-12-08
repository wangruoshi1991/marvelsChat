import { isXunScheme } from '../../shared/theme/schemes';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  stationContentApi,
  type OwnedAlbumListItem,
} from '../../services/api/stationContentApi';
import { textFor } from '../../shared/i18n';
import { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import { Action } from './ContentPreviewMessageCard';

export function AlbumScopePickerSheet({
  token,
  userId,
  currentAlbumId,
  withPhoto = false,
  palette,
  language,
  onSelect,
  onClose,
  titleRef,
}: {
  token: string;
  userId: string;
  currentAlbumId?: string;
  withPhoto?: boolean;
  palette: ThemeColors;
  language: Language;
  onSelect: (album: OwnedAlbumListItem) => void;
  onClose: () => void;
  titleRef?: React.Ref<Text>;
}) {
  const [requestPage, setRequestPage] = useState({
    after: null as string | null,
    revision: 0,
  });
  const [albums, setAlbums] = useState<OwnedAlbumListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedId, setSelectedId] = useState(currentAlbumId);
  const selected = albums.find(album => album.id === selectedId);
  const selectable =
    selected && (!withPhoto || selected.visibility === 'private');
  const t = (zh: string, en: string) => textFor(language, zh, en);

  useEffect(() => {
    let active = true;
    stationContentApi
      .listOwnedAlbums(token, userId, requestPage.after)
      .then(page => {
        if (!active) return;
        setAlbums(previous => {
          if (!requestPage.after) return page.albums;
          const seen = new Set(previous.map(album => album.id));
          return [
            ...previous,
            ...page.albums.filter(album => !seen.has(album.id)),
          ];
        });
        setNextCursor(page.nextCursor);
        setState('ready');
      })
      .catch(() => {
        if (active) setState('error');
      });
    return () => {
      active = false;
    };
  }, [requestPage, token, userId]);

  const load = (after: string | null) => {
    setState('loading');
    if (!after) {
      setAlbums([]);
      setNextCursor(null);
    }
    setRequestPage(previous => ({ after, revision: previous.revision + 1 }));
  };

  return (
    <View style={[s.screen, { backgroundColor: palette.background }]}>
      <View style={s.header}>
        <Action
          testID="album-scope-cancel"
          label={t('取消', 'Cancel')}
          palette={palette}
          onPress={onClose}
        />
        <Text
          ref={titleRef}
          accessibilityRole="header"
          style={[s.title, { color: palette.text }]}
        >
          {t('选择小站相册', 'Choose a Station album')}
        </Text>
      </View>
      <Text style={[s.note, { color: palette.secondaryText }]}>
        {withPhoto
          ? t(
              '移动照片可选择一个私密相册。若只追加标签，请仅保留照片引用。',
              'Choose a private destination to move the photo. To add tags, keep only the photo selected.',
            )
          : t(
              '选定一册后，在聊天中发送需求。选择相册不会修改内容。',
              'Choose an album, then send your request in chat.',
            )}
      </Text>
      <ScrollView contentContainerStyle={s.body}>
        {albums.map(album => {
          const checked = selectedId === album.id;
          const disabled = withPhoto && album.visibility !== 'private';
          const visibility =
            album.visibility === 'private'
              ? t('仅自己', 'Only me')
              : album.visibility === 'friends'
              ? t('好友可见', 'Friends')
              : t('公开', 'Public');
          return (
            <Pressable
              key={album.id}
              testID={`album-scope-item-${album.id}`}
              accessibilityRole="radio"
              accessibilityLabel={`${album.title} · ${visibility} · ${new Date(
                album.createdAt,
              ).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US')}`}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => setSelectedId(album.id)}
              style={[
                s.row,
                disabled && s.disabled,
                {
                  backgroundColor: checked ? palette.soft : palette.surface,
                  borderColor: checked ? palette.mint : palette.border,
                },
              ]}
            >
              <View style={s.rowContent}>
                <Text style={[s.albumTitle, { color: palette.text }]}>
                  {album.title}
                </Text>
                <Text style={{ color: palette.secondaryText }}>
                  {new Date(album.createdAt).toLocaleString(
                    language === 'zh' ? 'zh-CN' : 'en-US',
                  )}{' '}
                  · {visibility}
                </Text>
              </View>
              <Text
                style={[
                  s.check,
                  { color: checked ? palette.text : palette.secondaryText },
                ]}
              >
                {checked ? '✓' : '○'}
              </Text>
            </Pressable>
          );
        })}
        {state === 'loading' ? (
          <View accessibilityLiveRegion="polite" style={s.status}>
            <ActivityIndicator color={palette.mint} />
            <Text style={{ color: palette.secondaryText }}>
              {t('正在加载相册…', 'Loading albums…')}
            </Text>
          </View>
        ) : state === 'error' ? (
          <View style={s.status}>
            <Text accessibilityRole="alert" style={{ color: palette.rose }}>
              {t('无法加载相册，请重试。', 'Unable to load albums. Try again.')}
            </Text>
            <Action
              testID="album-scope-retry"
              label={t('重试', 'Retry')}
              palette={palette}
              onPress={() => load(requestPage.after)}
            />
            {requestPage.after ? (
              <Action
                label={t('重新加载列表', 'Reload list')}
                palette={palette}
                onPress={() => load(null)}
              />
            ) : null}
          </View>
        ) : !albums.length ? (
          <Text style={{ color: palette.secondaryText }}>
            {t('还没有相册。', 'You have no albums yet.')}
          </Text>
        ) : nextCursor ? (
          <Action
            testID="album-scope-more"
            label={t('加载更多相册', 'Load more albums')}
            palette={palette}
            onPress={() => load(nextCursor)}
          />
        ) : null}
      </ScrollView>
      <View
        style={[
          s.footer,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Action
          testID="album-scope-confirm"
          label={t('使用所选相册', 'Use selected album')}
          palette={palette}
          primary={!isXunScheme(palette.scheme)}
          disabled={!selectable || state === 'loading'}
          onPress={() => {
            if (selected && selectable) onSelect(selected);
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
  body: { padding: 16, gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    gap: 12,
    minHeight: 64,
  },
  rowContent: { flex: 1, minWidth: 0, gap: 5 },
  disabled: { opacity: 0.55 },
  albumTitle: { fontWeight: '600', fontSize: 16 },
  check: { fontSize: 22 },
  status: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16 },
});
