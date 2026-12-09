import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { choose } from '../../shared/dialog';
import type { ChatAttachmentDTO } from '../../models/api';
import { buildApiUrl, MiaoxunApiError } from '../../services/api/http';
import {
  messageApi,
  type ChatImageHistoryDirection,
  type ChatImageHistoryGroup,
} from '../../services/api/messageApi';
import { saveChatImageToLibrary } from '../../services/chatMediaLibrary';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { ChatAttachmentViewer } from './ChatAttachmentViewer';
import { ChatPageSurface } from './ChatPageSurface';

type Origin = {
  messageId: string;
  attachmentId: string;
  images: ChatAttachmentDTO[];
};

type More = {
  cursor: string | null;
  state: 'idle' | 'loading' | 'error';
};

type Archive = {
  state: 'loading' | 'error' | 'unavailable' | 'ready';
  items: ChatImageHistoryGroup[];
  older: More;
  newer: More;
};

function flattenImages(items: ChatImageHistoryGroup[]) {
  return items.flatMap(({ messageId, images }) => {
    const seen = new Set<string>();
    return images.flatMap(attachment => {
      if (seen.has(attachment.id)) return [];
      seen.add(attachment.id);
      return [
        {
          id: `${messageId}:${attachment.id}`,
          filename: attachment.filename,
          messageId,
          attachment,
        },
      ];
    });
  });
}

export function ChatConversationImageViewer({
  threadId,
  historyRevision,
  token,
  origin,
  language,
  reduceMotion,
  isUnavailable,
  onClose,
}: {
  threadId: string;
  historyRevision: number;
  token: string;
  origin: Origin;
  language: Language;
  reduceMotion: boolean;
  isUnavailable: (id: string) => boolean;
  onClose: () => void;
}) {
  const current = useCurrentScope(
    `${threadId}:${token}:${historyRevision}:${origin.messageId}:${origin.attachmentId}`,
  );
  const busy = useRef(new Set<ChatImageHistoryDirection | 'initial'>());
  const paging = useRef(false);
  const pendingPages = useRef<Array<(current: Archive) => Archive>>([]);
  const updatePages = useCallback((update: (current: Archive) => Archive) => {
    if (paging.current) pendingPages.current.push(update);
    else setArchive(update);
  }, []);
  const [archive, setArchive] = useState<Archive>(() => ({
    state: 'loading',
    items: [{ messageId: origin.messageId, images: origin.images }],
    older: { cursor: null, state: 'idle' },
    newer: { cursor: null, state: 'idle' },
  }));
  const [selection, setSelection] = useState(
    `${origin.messageId}:${origin.attachmentId}`,
  );
  const selected = useRef(selection);
  selected.current = selection;
  const invalid = useRef(isUnavailable);
  invalid.current = isUnavailable;
  const unavailable = (error: unknown) =>
    error instanceof MiaoxunApiError &&
    [401, 403, 404, 409].includes(error.status ?? 0);

  const fetchAround = useCallback(async () => {
    if (!current() || busy.current.has('initial')) return;
    busy.current.add('initial');
    setArchive(previous => ({ ...previous, state: 'loading' }));
    try {
      const page = await messageApi.imageHistoryAround(
        threadId,
        token,
        origin.messageId,
      );
      if (!current()) return;
      const attachmentExists = page.items
        .find(item => item.messageId === origin.messageId)
        ?.images.some(image => image.id === origin.attachmentId);
      const isAvailable =
        page.historyRevision === historyRevision && attachmentExists;
      const next: Archive = {
        state: isAvailable ? 'ready' : 'unavailable',
        items: page.items,
        older: { cursor: page.olderCursor, state: 'idle' },
        newer: { cursor: page.newerCursor, state: 'idle' },
      };
      if (isAvailable) updatePages(() => next);
      else setArchive(next);
    } catch (error) {
      if (current())
        setArchive(previous => ({
          ...previous,
          state: unavailable(error) ? 'unavailable' : 'error',
        }));
    } finally {
      busy.current.delete('initial');
    }
  }, [current, historyRevision, origin, threadId, token, updatePages]);

  useEffect(() => {
    fetchAround();
  }, [fetchAround]);

  const loadMore = useCallback(
    async (direction: ChatImageHistoryDirection, cursor: string) => {
      if (!current() || busy.current.has(direction)) return;
      busy.current.add(direction);
      setArchive(previous => ({
        ...previous,
        [direction]: { cursor, state: 'loading' },
      }));
      try {
        const page = await messageApi.imageHistoryPage(
          threadId,
          token,
          direction,
          cursor,
        );
        if (!current()) return;
        if (page.historyRevision !== historyRevision) {
          setArchive(previous => ({ ...previous, state: 'unavailable' }));
          return;
        }
        updatePages(previous => {
          if (previous.state !== 'ready') return previous;
          const loaded = new Set(previous.items.map(item => item.messageId));
          const additions = page.items.filter(
            item => !loaded.has(item.messageId),
          );
          return {
            ...previous,
            items:
              direction === 'older'
                ? [...additions, ...previous.items]
                : [...previous.items, ...additions],
            [direction]: { cursor: page.nextCursor, state: 'idle' },
          };
        });
      } catch (error) {
        if (current())
          setArchive(previous =>
            unavailable(error)
              ? { ...previous, state: 'unavailable' }
              : { ...previous, [direction]: { cursor, state: 'error' } },
          );
      } finally {
        busy.current.delete(direction);
      }
    },
    [current, historyRevision, threadId, token, updatePages],
  );

  const allPhotos = useMemo(
    () => flattenImages(archive.items),
    [archive.items],
  );
  const photos = allPhotos.filter(photo => !isUnavailable(photo.messageId));
  const index = photos.findIndex(photo => photo.id === selection);
  const isReady = archive.state === 'ready' && index >= 0;
  const count = photos.length;
  useEffect(() => {
    if (!isReady) return;
    if (index <= 2 && archive.older.cursor && archive.older.state === 'idle')
      loadMore('older', archive.older.cursor);
    if (
      count - index <= 3 &&
      archive.newer.cursor &&
      archive.newer.state === 'idle'
    )
      loadMore('newer', archive.newer.cursor);
  }, [archive.older, archive.newer, count, index, isReady, loadMore]);

  const [saving, setSaving] = useState<string[]>([]);
  const savingNow = useRef(new Set<string>());
  const [notice, setNotice] = useState<{ id: string; message: string }>();
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const save = async (photo: (typeof photos)[number]) => {
    if (
      !current() ||
      invalid.current(photo.messageId) ||
      savingNow.current.has(photo.attachment.id)
    )
      return;
    savingNow.current.add(photo.attachment.id);
    setSaving(Array.from(savingNow.current));
    setNotice(undefined);
    let message: string;
    try {
      await saveChatImageToLibrary({
        attachmentId: photo.attachment.id,
        token,
      });
      message = t(
        '图片已保存到系统相册。',
        'Image saved to your photo library.',
      );
    } catch (error) {
      message =
        error instanceof Error
          ? error.message
          : t('保存图片失败，请重试。', 'Unable to save the image. Try again.');
    } finally {
      savingNow.current.delete(photo.attachment.id);
      if (current()) setSaving(Array.from(savingNow.current));
    }
    if (
      current() &&
      selected.current === photo.id &&
      !invalid.current(photo.messageId)
    ) {
      setNotice({ id: photo.id, message });
      if (Platform.OS === 'ios')
        AccessibilityInfo.announceForAccessibility(message);
    }
  };
  const sourceFor = useCallback(
    ({ attachment }: (typeof photos)[number]) => ({
      uri: buildApiUrl(attachment.downloadPath!),
      headers: { Authorization: `Bearer ${token}` },
      cache: 'reload' as const,
    }),
    [token],
  );

  if (archive.state === 'unavailable' || index < 0) {
    return (
      <ChatPageSurface
        backgroundColor="#000000"
        reduceMotion={reduceMotion}
        onBack={onClose}
        testID="chat-image-history-unavailable"
      >
        <View style={s.empty}>
          <Text accessibilityRole="alert" style={s.text}>
            {t('这张照片已不可查看。', 'This photo is no longer available.')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={s.chip}
          >
            <Text style={s.text}>{t('返回聊天', 'Back to chat')}</Text>
          </Pressable>
        </View>
      </ChatPageSurface>
    );
  }

  const photo = photos[index];
  const status = (label: string, onRetry?: () => void) =>
    onRetry ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        onPress={onRetry}
        style={s.chip}
      >
        <Text style={s.text}>{label}</Text>
      </Pressable>
    ) : (
      <View style={s.chip} accessibilityLiveRegion="polite">
        <ActivityIndicator color="#FFFFFF" />
        <Text style={s.text}>{label}</Text>
      </View>
    );
  const pagingStatus = (
    <>
      {archive.state === 'loading'
        ? status(t('正在加载会话照片…', 'Loading conversation photos…'))
        : null}
      {archive.state === 'error'
        ? status(
            t(
              '照片记录读取失败，点此重试',
              'Could not load photo history. Retry.',
            ),
            fetchAround,
          )
        : null}
      {(['older', 'newer'] as const).map(direction => {
        const { state, cursor } = archive[direction];
        if (!cursor || state === 'idle') return null;
        const older = direction === 'older';
        return (
          <React.Fragment key={direction}>
            {state === 'loading'
              ? status(
                  older
                    ? t('正在加载更早照片…', 'Loading older photos…')
                    : t('正在加载更新照片…', 'Loading newer photos…'),
                )
              : status(
                  older
                    ? t(
                        '更早照片加载失败，点此重试',
                        'Could not load older photos. Retry.',
                      )
                    : t(
                        '更新照片加载失败，点此重试',
                        'Could not load newer photos. Retry.',
                      ),
                  () => loadMore(direction, cursor),
                )}
          </React.Fragment>
        );
      })}
    </>
  );
  return (
    <ChatAttachmentViewer
      {...{ language, reduceMotion, index, sourceFor, onClose, pagingStatus }}
      images={photos}
      saving={saving.includes(photo.attachment.id)}
      notice={notice?.id === photo.id ? notice.message : null}
      hasMorePhotos={
        archive.state !== 'ready' ||
        Boolean(archive.older.cursor || archive.newer.cursor)
      }
      onPagingChange={value => {
        paging.current = value;
        if (value) return;
        const pages = pendingPages.current.splice(0);
        if (pages.length)
          setArchive(previous =>
            pages.reduce((state, update) => update(state), previous),
          );
      }}
      onSelect={next => {
        if (!photos[next]) return;
        setNotice(undefined);
        setSelection(photos[next].id);
      }}
      onActions={() => {
        if (savingNow.current.has(photo.attachment.id)) return;
        choose({
          title: t('图片操作', 'Image actions'),
          buttons: [
            {
              text: t('保存到相册', 'Save to Photos'),
              onPress: () => save(photo),
            },
            { text: t('取消', 'Cancel'), style: 'cancel' },
          ],
          options: { cancelable: true },
        });
      }}
    />
  );
}

const s = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  text: { color: '#FFFFFF', fontSize: 14 },
  chip: {
    minHeight: 44,
    gap: 8,
    paddingHorizontal: 12,
    backgroundColor: '#242424',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
});
