import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, AppState, useWindowDimensions } from 'react-native';
import {
  chatPhotoAccess,
  listChatPhotoAlbums,
  listChatPhotos,
  manageChatPhotoAccess,
  releaseChatAlbumPhoto,
  supportsChatPhotoOriginals,
  type ChatPhoto,
  type ChatPhotoAlbumGroup,
  type ChatPhotoEdit,
  type ChatPhotoExport,
  type ChatPhotoPermission,
} from '../../../services/chatPhotoLibrary';
import { textFor } from '../../../shared/i18n';
import { columns, gap } from './chatAlbumStyles';
import type { AlbumPageProps } from './chatPhotoAlbumTypes';

type AlbumStatus = 'loading' | 'ready' | 'failed';
type PhotoPreview = { id: string; selection?: string[] };
type PhotoEditDraft = { edit: ChatPhotoEdit; photo: ChatPhotoExport };

export function useChatAlbumState({
  language,
  limit,
  originalEnabled = false,
  callOwnsBack = false,
  onClose,
  embeddedBack,
  routeBack,
}: AlbumPageProps) {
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

  return {
    t,
    tileWidth,
    setFrameWidth,
    permission,
    status,
    items,
    selected,
    selectedRef,
    setSelected,
    preview,
    setPreview,
    editing,
    setEditing,
    editingRef,
    edits,
    closeEditor,
    groups,
    group,
    choosingGroup,
    setChoosingGroup,
    hasMore,
    busy,
    setBusy,
    original,
    setOriginal,
    canSendOriginal,
    paging,
    error,
    setError,
    listBusy,
    exportBusy,
    sendEpoch,
    mounted,
    managing,
    refresh,
    chooseGroup,
    loadMore,
    managePermission,
    toggle,
    close,
  };
}

export type AlbumState = ReturnType<typeof useChatAlbumState>;
