import {
  GestureStateManager,
  type TouchData,
  usePanGesture,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  releaseChatAlbumPhoto,
  type ChatPhotoEdit,
  type ChatPhotoExport,
} from '../../../services/chatPhotoLibrary';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import type { AlbumState } from './useChatAlbumState';

const previewSwipeStart = 12;
const previewSwipeDistance = 42;
const previewSwipeAxisRatio = 1.4;
type PreviewDrag = {
  touches: TouchData[];
  dx: number;
  dy: number;
  active: boolean;
};

export function useChatAlbumPreview(
  {
    preview,
    items,
    exportBusy,
    managing,
    listBusy,
    original,
    setError,
    t,
    selectedRef,
    editingRef,
    setEditing,
    mounted,
    editing,
    edits,
    setSelected,
    closeEditor,
    hasMore,
    setPreview,
    loadMore,
    busy,
  }: AlbumState,
  limit: number,
) {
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

  return {
    displayed,
    previewIndex,
    previewCount,
    previewHasMore,
    previewItems,
    beginEdit,
    applyEdit,
    movePreview,
    openSelectedPhoto,
    previewSwipe,
  };
}
