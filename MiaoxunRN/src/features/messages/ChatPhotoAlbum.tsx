import { isXunScheme } from '../../shared/theme/schemes';
import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type ParamListBase,
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AccessibilityInfo,
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  GestureStateManager,
  type TouchData,
  usePanGesture,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ArrowLeft, Check, ChevronDown, ImageOff } from 'lucide-react-native';
import {
  chatPhotoAccess,
  exportChatPhoto,
  listChatPhotoAlbums,
  listChatPhotos,
  manageChatPhotoAccess,
  readChatPhoto,
  releaseChatAlbumPhoto,
  requestChatPhotoOriginalAccess,
  supportsChatPhotoEditing,
  supportsChatPhotoOriginals,
  type ChatPhoto,
  type ChatPhotoAlbumGroup,
  type ChatPhotoEdit,
  type ChatPhotoExport,
  type ChatPhotoPermission,
} from '../../services/chatPhotoLibrary';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { ChatHeader } from '../../shared/ui';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import type { Language } from '../session/sessionTypes';
import {
  ChatPageStatusBar,
  ChatPageSurface,
  useChatPageStatusBarOverride,
} from './ChatPageSurface';
import { ChatPhotoEditor } from './ChatPhotoEditor';

const columns = 3;
const gap = 3;
const previewSwipeStart = 12;
const previewSwipeDistance = 42;
const previewSwipeAxisRatio = 1.4;
type PreviewDrag = {
  touches: TouchData[];
  dx: number;
  dy: number;
  active: boolean;
};
export type ChatPhotoAlbumProps = {
  palette: ThemeColors;
  language: Language;
  limit: number;
  originalEnabled?: boolean;
  onClose: () => void;
  // A true result transfers responsibility for releasing the exported photos.
  onSend: (photos: ChatPhotoExport[]) => boolean;
};
type AlbumStatus = 'loading' | 'ready' | 'failed';
type PhotoPreview = { id: string; selection?: string[] };
type PhotoEditDraft = { edit: ChatPhotoEdit; photo: ChatPhotoExport };

export function ChatPhotoAlbumScreen({
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
  reduceMotion,
  onClose,
  ...props
}: ChatPhotoAlbumProps & {
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const focused = useIsFocused();
  const closing = useRef(false);
  const back = useRef<(() => void) | undefined>(undefined);
  const baseStatusBar = isXunScheme(props.palette.scheme) ? 'dark' : 'light';
  const setStatusBar = useCallback(
    (style?: 'dark' | 'light') => {
      if (Platform.OS === 'ios')
        navigation.setOptions({ statusBarStyle: style ?? baseStatusBar });
    },
    [baseStatusBar, navigation],
  );
  const close = () => {
    if (closing.current || !navigation.isFocused()) return;
    closing.current = true;
    onClose();
    if (navigation.isFocused()) navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else if (navigation.isFocused() && !callOwnsBack) back.current?.();
  });
  useAndroidEscape(focused && !callOwnsBack, () => back.current?.());
  return (
    <SafeAreaProvider>
      <ChatPageStatusBar.Provider value={setStatusBar}>
        <ChatPhotoAlbum
          {...props}
          onClose={close}
          routeBack={back}
          reduceMotion={reduceMotion}
          callOwnsBack={callOwnsBack}
        />
      </ChatPageStatusBar.Provider>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function ChatPhotoAlbum({
  palette,
  language,
  limit,
  originalEnabled = false,
  onClose,
  embeddedBack,
  routeBack,
  reduceMotion = true,
  callOwnsBack = false,
  onSend,
}: ChatPhotoAlbumProps & {
  embeddedBack?: React.RefObject<(() => void) | undefined>;
  routeBack?: React.RefObject<(() => void) | undefined>;
  reduceMotion?: boolean;
  callOwnsBack?: boolean;
}) {
  const { width } = useWindowDimensions();
  const [frameWidth, setFrameWidth] = useState(0);
  const tileWidth = Math.max(
    1,
    Math.floor(((frameWidth || width) - gap * (columns - 1)) / columns),
  );
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [permission, setPermission] = useState<ChatPhotoPermission>();
  const [status, setStatus] = useState<AlbumStatus>('loading');
  const [items, setItems] = useState<ChatPhoto[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<PhotoPreview>();
  const [editing, setEditing] = useState<string>();
  const editingRef = useRef<string | undefined>(undefined);
  const edits = useRef(new Map<string, PhotoEditDraft>());
  const [groups, setGroups] = useState<ChatPhotoAlbumGroup[]>([]);
  const [group, setGroup] = useState<ChatPhotoAlbumGroup | null>(null);
  const groupRef = useRef<ChatPhotoAlbumGroup | null>(null);
  const [choosingGroup, setChoosingGroup] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState(false);
  const canSendOriginal = originalEnabled && supportsChatPhotoOriginals();
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState('');
  const cursor = useRef(0);
  const generation = useRef(0);
  const listBusy = useRef(false);
  const exportBusy = useRef(false);
  const sendEpoch = useRef(0);
  const mounted = useRef(true);
  const managing = useRef(false);
  const currentPermission = useRef<ChatPhotoPermission | undefined>(undefined);
  const selectedRef = useRef<string[]>([]);
  const closeEditor = useCallback(() => {
    editingRef.current = undefined;
    setEditing(undefined);
  }, []);
  const releaseEdits = useCallback(() => {
    for (const { photo } of edits.current.values()) {
      releaseChatAlbumPhoto(photo.chatAlbumKey).catch(() => undefined);
    }
    edits.current.clear();
  }, []);
  const invalidateRequests = useCallback(() => {
    generation.current++;
    sendEpoch.current++;
  }, []);

  const loadFirstPage = useCallback(
    async (album: ChatPhotoAlbumGroup | null, request: boolean | null) => {
      const version = ++generation.current;
      const current = () => mounted.current && generation.current === version;
      listBusy.current = true;
      groupRef.current = album;
      setGroup(album);
      setChoosingGroup(false);
      setStatus('loading');
      setPaging(false);
      setError('');
      setHasMore(false);
      setItems([]);
      setPreview(undefined);
      cursor.current = 0;
      if (request !== null) {
        closeEditor();
        releaseEdits();
        selectedRef.current = [];
        setSelected([]);
        setGroups([]);
      }
      try {
        if (request !== null) {
          const access = await chatPhotoAccess(request);
          if (!current()) return;
          currentPermission.current = access;
          setPermission(access);
          if (access !== 'denied') {
            const directory = await listChatPhotoAlbums();
            if (!current()) return;
            currentPermission.current = directory.access;
            setPermission(directory.access);
            setGroups(directory.albums);
            const latestGroup = directory.albums.find(
              item => item.id === album?.id,
            );
            if (latestGroup) {
              groupRef.current = latestGroup;
              setGroup(latestGroup);
            }
          }
        }
        if (currentPermission.current !== 'denied') {
          const page = await listChatPhotos(0, album?.id ?? null);
          if (!current()) return;
          cursor.current = page.items.length;
          setItems(page.items);
          setHasMore(page.hasMore);
        }
        if (current()) setStatus('ready');
      } catch {
        if (current()) setStatus('failed');
      } finally {
        if (current()) listBusy.current = false;
      }
    },
    [closeEditor, releaseEdits],
  );
  const refresh = useCallback(
    (request: boolean) => loadFirstPage(groupRef.current, request),
    [loadFirstPage],
  );

  const chooseGroup = (album: ChatPhotoAlbumGroup | null) => {
    if (exportBusy.current || managing.current) return;
    if (album?.id === groupRef.current?.id) {
      setChoosingGroup(false);
      return;
    }
    loadFirstPage(album, null).catch(() => undefined);
  };

  useEffect(() => {
    mounted.current = true;
    refresh(true).catch(() => undefined);
    const appState = AppState.addEventListener('change', state => {
      if (
        state !== 'active' ||
        managing.current ||
        exportBusy.current ||
        listBusy.current
      )
        return;
      // Permissions can change while the app is in Settings. Limited access
      // can change without the authorization level changing.
      chatPhotoAccess(false)
        .then(next => {
          if (
            mounted.current &&
            !exportBusy.current &&
            !managing.current &&
            !listBusy.current &&
            (next !== currentPermission.current || next === 'limited')
          )
            return refresh(false);
        })
        .catch(() => undefined);
    });
    return () => {
      mounted.current = false;
      invalidateRequests();
      releaseEdits();
      appState.remove();
    };
  }, [invalidateRequests, refresh, releaseEdits]);

  const loadMore = async () => {
    if (!hasMore || choosingGroup || listBusy.current || exportBusy.current)
      return;
    listBusy.current = true;
    setPaging(true);
    setError('');
    const version = generation.current;
    const current = () => mounted.current && generation.current === version;
    try {
      const page = await listChatPhotos(
        cursor.current,
        groupRef.current?.id ?? null,
      );
      if (!current()) return;
      cursor.current += page.items.length;
      const seen = new Set(items.map(item => item.id));
      const additions = page.items.filter(item => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      setItems([...items, ...additions]);
      setHasMore(page.hasMore);
      return additions[0]?.id;
    } catch {
      if (current()) {
        setError(
          t(
            '无法加载更多照片，请点击重试。',
            'Could not load more photos. Tap to retry.',
          ),
        );
      }
    } finally {
      if (current()) {
        listBusy.current = false;
        setPaging(false);
      }
    }
  };

  const managePermission = async () => {
    if (
      !permission ||
      managing.current ||
      exportBusy.current ||
      listBusy.current
    )
      return;
    managing.current = true;
    setError('');
    try {
      await manageChatPhotoAccess(permission);
      if (mounted.current && permission === 'limited') await refresh(false);
    } catch {
      if (mounted.current)
        setError(
          t('无法打开照片权限设置。', 'Could not open photo permissions.'),
        );
    } finally {
      managing.current = false;
    }
  };

  const toggle = (id: string) => {
    if (exportBusy.current) return;
    const selection = selectedRef.current;
    if (selection.includes(id)) {
      selectedRef.current = selection.filter(item => item !== id);
      const draft = edits.current.get(id);
      edits.current.delete(id);
      if (draft)
        releaseChatAlbumPhoto(draft.photo.chatAlbumKey).catch(() => undefined);
    } else if (selection.length < limit)
      selectedRef.current = [...selection, id];
    else {
      AccessibilityInfo.announceForAccessibility(
        t(`最多可选 ${limit} 张`, `Select up to ${limit} photos`),
      );
      return;
    }
    setSelected(selectedRef.current);
    setError('');
  };

  const close = () => {
    if (callOwnsBack) return;
    if (editingRef.current) {
      closeEditor();
    } else if (exportBusy.current) {
      sendEpoch.current++;
      onClose();
    } else if (preview) {
      setPreview(undefined);
    } else if (choosingGroup) {
      setChoosingGroup(false);
    } else onClose();
  };
  useLayoutEffect(() => {
    const back = embeddedBack ?? routeBack;
    if (!back) return;
    back.current = close;
    return () => {
      back.current = undefined;
    };
  });

  const send = async () => {
    if (!selectedRef.current.length || exportBusy.current || managing.current)
      return;
    exportBusy.current = true;
    const attempt = ++sendEpoch.current;
    const current = () => mounted.current && sendEpoch.current === attempt;
    setBusy(true);
    setError('');
    const photos: ChatPhotoExport[] = [];
    const exported: ChatPhotoExport[] = [];
    const sendingOriginal = original;
    let transferred = false;
    try {
      if (sendingOriginal && !canSendOriginal) {
        if (current())
          setError(
            t(
              '当前无法发送原图。请重试，或取消原图后发送。',
              'Original photos are unavailable. Try again or turn off Original.',
            ),
          );
        return;
      }
      if (sendingOriginal && !(await requestChatPhotoOriginalAccess())) {
        if (current()) setError(originalPermissionError(language));
        return;
      }
      for (const id of selectedRef.current) {
        if (!current()) return;
        const edited = edits.current.get(id);
        if (edited) {
          photos.push(edited.photo);
        } else {
          const photo = sendingOriginal
            ? await exportChatPhoto(id, 'original')
            : await exportChatPhoto(id);
          exported.push(photo);
          photos.push(photo);
        }
      }
      if (!current()) return;
      transferred = onSend(photos);
      if (transferred) {
        edits.current.clear();
      } else if (current()) {
        setError(
          t(
            '当前聊天无法发送照片，请返回后重试。',
            'Photos cannot be sent in this chat. Go back and try again.',
          ),
        );
      }
    } catch (issue) {
      if (current()) setError(photoSendError(language, sendingOriginal, issue));
    } finally {
      if (!transferred)
        await Promise.allSettled(
          exported.map(photo => releaseChatAlbumPhoto(photo.chatAlbumKey)),
        );
      exportBusy.current = false;
      if (current()) setBusy(false);
    }
  };

  const permissionAction =
    permission === 'limited'
      ? t('管理可访问的照片', 'Manage allowed photos')
      : t('打开系统设置', 'Open Settings');
  const previewItems = preview?.selection;
  const previewIndex = preview
    ? previewItems
      ? previewItems.indexOf(preview.id)
      : items.findIndex(item => item.id === preview.id)
    : -1;
  const displayed = previewIndex >= 0 ? preview?.id : undefined;
  const beginEdit = (id: string) => {
    if (exportBusy.current || managing.current || listBusy.current) return;
    if (original) {
      setError(
        t(
          '请先取消原图，再编辑照片。',
          'Turn off Original to edit this photo.',
        ),
      );
      return;
    }
    if (
      !selectedRef.current.includes(id) &&
      selectedRef.current.length >= limit
    ) {
      setError(
        t(
          `最多可选 ${limit} 张，请先取消选择一张照片。`,
          `Select up to ${limit} photos. Deselect a photo first.`,
        ),
      );
      return;
    }
    setError('');
    editingRef.current = id;
    setEditing(id);
  };

  const applyEdit = (edit: ChatPhotoEdit, photo?: ChatPhotoExport) => {
    if (!mounted.current || !editing || editingRef.current !== editing)
      return false;
    const prior = edits.current.get(editing);
    if (photo) {
      edits.current.set(editing, { edit, photo });
      if (!selectedRef.current.includes(editing)) {
        selectedRef.current = [...selectedRef.current, editing];
        setSelected(selectedRef.current);
      }
    } else {
      edits.current.delete(editing);
    }
    if (prior)
      releaseChatAlbumPhoto(prior.photo.chatAlbumKey).catch(() => undefined);
    closeEditor();
    return true;
  };

  const footerTextColor = displayed ? '#FFFFFF' : palette.text;
  // Recreate the standalone Android footer when leaving the dark preview.
  const footerKey =
    Platform.OS === 'android' && routeBack
      ? displayed
        ? 'preview'
        : 'grid'
      : undefined;
  const previewHasMore = !previewItems && hasMore;
  const previewCount = previewItems?.length ?? items.length;
  const movePreview = async (step: number) => {
    if (exportBusy.current || !displayed || !preview) return;
    const next = previewItems
      ? previewItems[previewIndex + step]
      : items[previewIndex + step]?.id;
    if (next) {
      setPreview({ ...preview, id: next });
    } else if (step > 0 && previewHasMore) {
      const nextId = await loadMore();
      if (nextId && !exportBusy.current)
        setPreview(current => (current === preview ? { id: nextId } : current));
    }
  };
  const openSelectedPhoto = (id: string) => {
    const selection = preview?.selection ?? selectedRef.current;
    setPreview({
      id,
      selection: selection.includes(id) ? selection : selectedRef.current,
    });
  };
  const currentPreview = useCurrentScope(preview);
  const movePreviewFromSwipe = (step: number) => {
    if (currentPreview() && !editingRef.current) movePreview(step);
  };
  const previewDrag = useSharedValue<PreviewDrag | null>(null);
  const previewSwipe = usePanGesture({
    testID: 'chat-album-preview-swipe',
    enabled: Boolean(displayed && !editing && !busy),
    activeOffsetX: [-previewSwipeStart, previewSwipeStart],
    manualActivation: true,
    onTouchesDown: event => {
      'worklet';
      const previous = previewDrag.value;
      previewDrag.value = {
        touches: event.allTouches,
        dx: previous?.dx ?? 0,
        dy: previous?.dy ?? 0,
        active: previous?.active ?? false,
      };
    },
    onTouchesMove: event => {
      'worklet';
      const previous = previewDrag.value;
      if (!previous) return;
      let deltaX = 0;
      let deltaY = 0;
      let moved = 0;
      for (const touch of event.changedTouches) {
        const before = previous.touches.find(point => point.id === touch.id);
        if (!before) continue;
        const x = touch.absoluteX - before.absoluteX;
        const y = touch.absoluteY - before.absoluteY;
        if (!x && !y) continue;
        deltaX += x;
        deltaY += y;
        moved++;
      }
      // The old responder used the movement of changed touches. An unmoving
      // finger or a finger joining or leaving cannot dilute or add travel.
      const dx = previous.dx + (moved ? deltaX / moved : 0);
      const dy = previous.dy + (moved ? deltaY / moved : 0);
      const touches = event.allTouches;
      if (
        !previous.active &&
        Math.abs(dx) > previewSwipeStart &&
        Math.abs(dx) > Math.abs(dy) * previewSwipeAxisRatio
      ) {
        // PanResponder used to reset its measured distance on acquisition.
        previewDrag.value = { touches, dx: 0, dy: 0, active: true };
        GestureStateManager.activate(event.handlerTag);
      } else {
        previewDrag.value = { touches, dx, dy, active: previous.active };
      }
    },
    onDeactivate: event => {
      'worklet';
      const drag = previewDrag.value;
      if (
        !event.canceled &&
        drag?.active &&
        Math.abs(drag.dx) > previewSwipeDistance
      )
        scheduleOnRN(movePreviewFromSwipe, drag.dx < 0 ? 1 : -1);
    },
    onFinalize: () => {
      'worklet';
      previewDrag.value = null;
    },
  });
  const darkChrome = Boolean(displayed || editing);
  useChatPageStatusBarOverride(darkChrome ? 'light' : undefined);
  const initialError = status === 'failed';
  const content = editing ? (
    <ChatPhotoEditor
      key={editing}
      id={editing}
      initialEdit={edits.current.get(editing)?.edit}
      language={language}
      onCancel={closeEditor}
      onApply={applyEdit}
    />
  ) : (
    <>
      {displayed ? (
        <View style={styles.previewHeader}>
          {Platform.OS === 'android' ? (
            <StatusBar barStyle="light-content" />
          ) : null}
          <Pressable
            testID="chat-photo-album-back"
            accessibilityRole="button"
            accessibilityLabel={t('返回', 'Back')}
            onPress={close}
            style={styles.previewBack}
          >
            <ArrowLeft size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.previewTitle}>
            {t('照片预览', 'Photo preview')}
          </Text>
        </View>
      ) : (
        <ChatHeader
          palette={palette}
          language={language}
          title={t('照片', 'Photos')}
          onBack={close}
          backTestID="chat-photo-album-back"
        />
      )}
      <View style={styles.fill}>
        <View
          style={styles.fill}
          accessibilityElementsHidden={!!displayed}
          importantForAccessibility={displayed ? 'no-hide-descendants' : 'auto'}
          pointerEvents={displayed ? 'none' : 'auto'}
          onLayout={event => setFrameWidth(event.nativeEvent.layout.width)}
        >
          {permission && permission !== 'denied' && status !== 'loading' ? (
            <Pressable
              testID="chat-photo-album-groups"
              accessibilityRole="button"
              accessibilityLabel={t('切换相册', 'Switch album')}
              accessibilityValue={{
                text: group?.title ?? t('全部照片', 'All photos'),
              }}
              accessibilityState={{ expanded: choosingGroup, disabled: busy }}
              disabled={busy}
              onPress={() => setChoosingGroup(current => !current)}
              style={[styles.groupControl, { borderColor: palette.border }]}
            >
              <Text
                numberOfLines={1}
                style={[styles.groupTitle, { color: palette.text }]}
              >
                {group?.title ?? t('全部照片', 'All photos')}
              </Text>
              <ChevronDown
                color={palette.secondaryText}
                size={17}
                style={choosingGroup ? styles.expandedChevron : undefined}
              />
            </Pressable>
          ) : null}
          {permission === 'limited' ? (
            <View
              style={[styles.permission, { backgroundColor: palette.soft }]}
            >
              <Text style={[styles.permissionCopy, { color: palette.text }]}>
                {t(
                  '只显示你允许访问的照片。',
                  'Showing only the photos you allowed.',
                )}
              </Text>
              <AlbumTextButton
                color={palette.text}
                label={permissionAction}
                onPress={managePermission}
              />
            </View>
          ) : null}
          {choosingGroup ? (
            <FlatList<ChatPhotoAlbumGroup | null>
              data={[null, ...groups]}
              keyboardShouldPersistTaps="handled"
              keyExtractor={item => (item ? `album:${item.id}` : 'all')}
              renderItem={({ item }) => {
                const active = item?.id === group?.id;
                const label = item?.title ?? t('全部照片', 'All photos');
                return (
                  <Pressable
                    testID={
                      item
                        ? `chat-photo-group-${item.id}`
                        : 'chat-photo-group-all'
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: active }}
                    onPress={() => chooseGroup(item)}
                    style={[
                      styles.groupRow,
                      {
                        backgroundColor: active
                          ? palette.soft
                          : palette.background,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Text style={[styles.groupTitle, { color: palette.text }]}>
                      {label}
                    </Text>
                    {active ? <Check color={palette.mint} size={18} /> : null}
                  </Pressable>
                );
              }}
            />
          ) : status === 'loading' ? (
            <View style={styles.center}>
              <ActivityIndicator
                color={palette.mint}
                accessibilityLabel={t('正在读取相册', 'Loading photos')}
              />
            </View>
          ) : initialError || permission === 'denied' ? (
            <View style={styles.center}>
              <Text style={[styles.centerText, { color: palette.text }]}>
                {initialError
                  ? t('相册加载失败。', 'Could not load photos.')
                  : t(
                      '请允许妙讯读取你要发送的照片。',
                      'Allow Miaoxun to read photos you want to send.',
                    )}
              </Text>
              <AlbumTextButton
                color={palette.text}
                label={initialError ? t('重试', 'Retry') : permissionAction}
                onPress={initialError ? () => refresh(true) : managePermission}
              />
            </View>
          ) : (
            <FlatList
              key={group ? `album:${group.id}` : 'all'}
              data={items}
              extraData={selected}
              keyExtractor={item => item.id}
              numColumns={columns}
              initialNumToRender={18}
              maxToRenderPerBatch={12}
              windowSize={5}
              onEndReached={() => {
                if (!error && !displayed) loadMore().catch(() => undefined);
              }}
              onEndReachedThreshold={0.35}
              columnWrapperStyle={styles.row}
              ListEmptyComponent={
                <Text style={[styles.empty, { color: palette.text }]}>
                  {group
                    ? t(
                        '这个相册没有可访问的照片。',
                        'No accessible photos in this album.',
                      )
                    : t('没有可访问的照片。', 'No accessible photos.')}
                </Text>
              }
              ListFooterComponent={
                paging ? (
                  <ActivityIndicator
                    style={styles.paging}
                    color={palette.mint}
                  />
                ) : hasMore ? (
                  <AlbumTextButton
                    color={palette.text}
                    label={
                      error ? t('重试', 'Retry') : t('加载更多', 'Load more')
                    }
                    onPress={loadMore}
                  />
                ) : null
              }
              renderItem={({ item, index }) => {
                const order = selected.indexOf(item.id) + 1;
                return (
                  <View
                    style={[
                      styles.tile,
                      {
                        width: tileWidth,
                        height: tileWidth,
                        backgroundColor: palette.soft,
                      },
                    ]}
                  >
                    <Pressable
                      style={StyleSheet.absoluteFill}
                      accessibilityRole="imagebutton"
                      accessibilityLabel={t(
                        `预览照片 ${index + 1}`,
                        `Preview photo ${index + 1}`,
                      )}
                      onPress={() => {
                        if (!exportBusy.current) setPreview({ id: item.id });
                      }}
                    >
                      <AlbumPhoto id={item.id} color={palette.secondaryText} />
                    </Pressable>
                    <Pressable
                      testID={`chat-album-select-${index}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: !!order, disabled: busy }}
                      accessibilityLabel={t(
                        `选择照片 ${index + 1}`,
                        `Select photo ${index + 1}`,
                      )}
                      disabled={busy}
                      onPress={() => toggle(item.id)}
                      style={styles.checkbox}
                    >
                      <View
                        style={[
                          styles.badge,
                          order ? styles.badgeSelected : undefined,
                        ]}
                      >
                        {order ? (
                          <Text style={styles.badgeText}>{order}</Text>
                        ) : null}
                      </View>
                    </Pressable>
                  </View>
                );
              }}
            />
          )}
        </View>
        {displayed ? (
          <View style={styles.preview}>
            <GestureDetector gesture={previewSwipe}>
              <View style={styles.previewImage} collapsable={false}>
                <AlbumPhoto
                  key={displayed}
                  localUri={edits.current.get(displayed)?.photo.uri}
                  id={displayed}
                  preview
                  color="#FFFFFF"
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
                  color="#FFFFFF"
                  testID="chat-album-edit"
                  label={t('编辑', 'Edit')}
                  onPress={() => beginEdit(displayed)}
                />
              ) : null}
              <AlbumTextButton
                disabled={previewIndex <= 0 || busy}
                color="#FFFFFF"
                label={t('上一张', 'Previous')}
                onPress={() => movePreview(-1)}
              />
              <AlbumTextButton
                disabled={busy}
                color="#FFFFFF"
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
                  (previewIndex >= previewCount - 1 &&
                    (!previewHasMore || paging))
                }
                color="#FFFFFF"
                label={
                  paging && previewIndex === previewCount - 1
                    ? t('加载中…', 'Loading…')
                    : t('下一张', 'Next')
                }
                onPress={() => movePreview(1)}
              />
            </View>
          </View>
        ) : null}
      </View>
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[
            styles.error,
            { color: palette.rose },
            displayed ? styles.previewChrome : undefined,
          ]}
        >
          {error}
        </Text>
      )}
      {displayed && selected.length ? (
        <ScrollView
          horizontal
          testID="chat-album-preview-selection"
          style={styles.previewSelection}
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
                styles.selectedPhoto,
                id === displayed && styles.selectedPhotoActive,
              ]}
            >
              <AlbumPhoto
                id={id}
                color="#FFFFFF"
                localUri={edits.current.get(id)?.photo.uri}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {choosingGroup ? null : (
        <View
          key={footerKey}
          style={[
            styles.footer,
            displayed
              ? styles.previewFooter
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
                    original && styles.badgeSelected,
                  ]}
                >
                  {original ? <Check color="#FFFFFF" size={12} /> : null}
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
              style={[
                styles.send,
                (!selected.length || busy) && styles.disabled,
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Check color="#FFFFFF" size={16} />
              )}
              <Text style={styles.sendText}>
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
      )}
    </>
  );
  const gestureContent =
    Platform.OS === 'android' ? (
      <GestureHandlerRootView style={styles.fill}>
        {content}
      </GestureHandlerRootView>
    ) : (
      content
    );
  return embeddedBack ? (
    <View
      testID="chat-photo-album"
      accessibilityViewIsModal
      onAccessibilityEscape={close}
      style={[
        StyleSheet.absoluteFill,
        displayed || editing
          ? styles.previewChrome
          : { backgroundColor: palette.background },
      ]}
    >
      {gestureContent}
    </View>
  ) : (
    <ChatPageSurface
      backgroundColor={displayed || editing ? '#000000' : palette.background}
      backGestureEnabled={!editing && !callOwnsBack}
      reduceMotion={reduceMotion}
      onBack={close}
      testID="chat-photo-album"
    >
      {gestureContent}
    </ChatPageSurface>
  );
}

function originalPermissionError(language: Language) {
  return textFor(
    language,
    '系统未授权读取原图。请在系统设置中授权，或取消原图后发送。',
    'Allow access to original photos in Settings, or turn off Original.',
  );
}

function photoSendError(language: Language, original: boolean, issue: unknown) {
  if (original && issue && typeof issue === 'object' && 'code' in issue) {
    switch (issue.code) {
      case 'chat_photo_original_unsupported':
        return textFor(
          language,
          '所选照片中有不支持的格式。原图仅支持 JPEG，请重新选择或取消原图。',
          'An original is not JPEG. Choose a JPEG photo or turn off Original.',
        );
      case 'chat_photo_original_too_large':
        return textFor(
          language,
          '所选照片中有原图超过 8 MiB，请重新选择或取消原图。',
          'An original exceeds 8 MiB. Choose another photo or turn off Original.',
        );
      case 'chat_photo_original_dimensions':
        return textFor(
          language,
          '所选照片中有原图尺寸无效或超过 2500 万像素，请重新选择或取消原图。',
          'An original has invalid dimensions or exceeds 25 megapixels. Choose another photo or turn off Original.',
        );
      case 'chat_photo_original_permission':
        return originalPermissionError(language);
    }
  }
  return textFor(
    language,
    '无法读取所选照片。请检查照片权限和网络后重试。',
    'Could not read the selected photos. Check permissions and network, then retry.',
  );
}

function AlbumTextButton({
  label,
  color,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  color: string;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[styles.textButton, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonCopy, { color }]}>{label}</Text>
    </Pressable>
  );
}

const AlbumPhoto = memo(function RenderAlbumPhoto({
  id,
  preview = false,
  localUri,
  color,
  retryLabel,
}: {
  id: string;
  preview?: boolean;
  localUri?: string;
  color: string;
  retryLabel?: string;
}) {
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (localUri) return;
    let active = true;
    readChatPhoto(id, preview)
      .then(result => {
        if (active) setUri(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, preview, localUri, attempt]);
  if (localUri || uri)
    return (
      <Image
        source={{ uri: localUri || uri }}
        resizeMode={preview ? 'contain' : 'cover'}
        style={StyleSheet.absoluteFill}
        accessible={false}
      />
    );
  if (failed && preview)
    return (
      <AlbumTextButton
        color={color}
        label={retryLabel ?? 'Retry'}
        onPress={() => {
          setFailed(false);
          setAttempt(value => value + 1);
        }}
      />
    );
  return failed ? (
    <View style={styles.center} accessible={false}>
      <ImageOff color={color} size={23} />
    </View>
  ) : (
    <ActivityIndicator color={color} style={StyleSheet.absoluteFill} />
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  buttonCopy: { fontWeight: '600' },
  groupControl: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  groupTitle: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  groupRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  expandedChevron: { transform: [{ rotate: '180deg' }] },
  row: { gap, marginBottom: gap },
  tile: { overflow: 'hidden' },
  checkbox: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    padding: 7,
  },
  badge: {
    minWidth: 25,
    minHeight: 25,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    backgroundColor: '#00000055',
  },
  badgeSelected: { backgroundColor: '#087A45', borderColor: '#087A45' },
  badgeText: { fontWeight: '700', color: '#FFFFFF', fontSize: 12 },
  footer: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  originalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 6,
    gap: 5,
    flexShrink: 1,
  },
  originalCheck: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  originalDisclosure: { paddingHorizontal: 6, paddingBottom: 3, fontSize: 12 },
  textButton: {
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
  },
  send: {
    marginLeft: 'auto',
    minHeight: 44,
    borderRadius: 6,
    paddingHorizontal: 14,
    gap: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#087A45',
  },
  sendText: { color: '#FFFFFF', fontWeight: '700' },
  disabled: { opacity: 0.42 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 15,
    gap: 8,
  },
  centerText: { textAlign: 'center' },
  permission: {
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  permissionCopy: { flexGrow: 1, flexShrink: 1, paddingVertical: 8 },
  empty: { textAlign: 'center', padding: 24 },
  paging: { height: 44 },
  error: { paddingHorizontal: 14, paddingVertical: 8 },
  preview: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  previewImage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewNavigation: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  previewChrome: { backgroundColor: '#000000' },
  previewHeader: {
    flexDirection: 'row',
    minHeight: 48,
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
    backgroundColor: '#000000',
  },
  previewBack: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  previewFooter: {
    backgroundColor: '#000000',
    borderColor: '#262626',
  },
  previewSelection: {
    flexGrow: 0,
    flexShrink: 0,
    height: 62,
    backgroundColor: '#000000',
  },
  previewSelectionContent: {
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 6,
  },
  selectedPhoto: {
    backgroundColor: '#222222',
    width: 48,
    height: 48,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  selectedPhotoActive: { borderColor: '#41D698' },
});
