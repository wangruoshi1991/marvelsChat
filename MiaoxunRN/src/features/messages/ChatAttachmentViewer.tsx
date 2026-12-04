import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  ImageSourcePropType,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ellipsis, RotateCcw, X } from 'lucide-react-native';
import { textFor } from '../../shared/i18n';
import type { Language } from '../session/sessionTypes';
import { ChatPageModal } from './ChatPageModal';

type ViewerPhotoItem = { id: string; filename: string };

type ViewerProps<Photo extends ViewerPhotoItem> = {
  images: Photo[];
  index: number;
  language: Language;
  reduceMotion: boolean;
  saving: boolean;
  notice: string | null;
  sourceFor: (image: Photo) => ImageSourcePropType;
  onSelect: (index: number) => void;
  onActions: () => void;
  onClose: () => void;
  onImageError?: (image: Photo) => void;
  pagingStatus?: React.ReactNode;
  hasMorePhotos?: boolean;
  onPagingChange?: (paging: boolean) => void;
};

const white = '#FFFFFF';
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));
const noZoom = { scale: 1, x: 0, y: 0 };

export function ChatAttachmentViewer<Photo extends ViewerPhotoItem>({
  images,
  index,
  language,
  reduceMotion,
  saving,
  notice,
  sourceFor,
  onSelect,
  onActions,
  onClose,
  onImageError,
  pagingStatus,
  hasMorePhotos,
  onPagingChange,
}: ViewerProps<Photo>) {
  const window = useWindowDimensions();
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const width = layout.width || window.width;
  const height = layout.height || window.height;
  const pager = useRef<ScrollView>(null);
  const initialOffset = useRef({ x: index * width, y: 0 }).current;
  const settledIndex = useRef(index);
  const previousWidth = useRef(width);
  const laidOutWidth = useRef<number | null>(null);
  const deferredReposition = useRef<number | null>(null);
  const [pagingLocked, setPagingLocked] = useState(false);
  const scrolling = useRef(false);
  const dragEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearDragEnd = useCallback(() => {
    if (dragEnd.current !== null) clearTimeout(dragEnd.current);
    dragEnd.current = null;
  }, []);
  useEffect(() => clearDragEnd, [clearDragEnd]);
  const offset = useRef(index * width);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const count = hasMorePhotos ? '' : `${index + 1}/${images.length}`;
  const firstRendered = Math.max(0, index - 4);
  const endRendered = Math.min(images.length, index + 5);
  const isSettled = () =>
    !scrolling.current && Math.abs(offset.current - index * width) < 2;
  const openActions = () => {
    if (isSettled()) onActions();
  };
  useLayoutEffect(() => {
    setPagingLocked(false);
  }, [height, index, width]);
  useLayoutEffect(() => {
    if (settledIndex.current === index && previousWidth.current === width)
      return;
    settledIndex.current = index;
    previousWidth.current = width;
    if (
      laidOutWidth.current === null ||
      index * width > laidOutWidth.current - width + 1
    )
      deferredReposition.current = index * width;
    else deferredReposition.current = null;
    offset.current = index * width;
    pager.current?.scrollTo({ x: offset.current, animated: false });
  }, [index, width]);
  const selectVisiblePage = (x: number) => {
    clearDragEnd();
    const nextIndex = clamp(Math.round(x / width), 0, images.length - 1);
    offset.current = x;
    settledIndex.current = nextIndex;
    scrolling.current = false;
    if (nextIndex !== index) onSelect(nextIndex);
    onPagingChange?.(false);
  };

  return (
    <ChatPageModal
      backgroundColor="#000000"
      reduceMotion={reduceMotion}
      onBack={onClose}
      testID="chat-attachment-viewer"
      backGestureEnabled={false}
      statusBarStyle="light"
    >
      {Platform.OS === 'android' ? (
        <StatusBar barStyle="light-content" />
      ) : null}
      <View
        style={s.viewport}
        onLayout={({ nativeEvent: { layout: next } }) =>
          setLayout(current =>
            current.width === next.width && current.height === next.height
              ? current
              : { width: next.width, height: next.height },
          )
        }
      >
        <ScrollView
          ref={pager}
          testID="chat-attachment-viewer-pager"
          style={s.viewport}
          horizontal
          pagingEnabled
          disableIntervalMomentum
          directionalLockEnabled
          scrollEnabled={images.length > 1 && !pagingLocked}
          showsHorizontalScrollIndicator={false}
          contentOffset={initialOffset}
          contentInsetAdjustmentBehavior="never"
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          onContentSizeChange={contentWidth => {
            // A nonzero initial offset can be clamped before native layout.
            if (Math.abs(contentWidth - images.length * width) < 2) {
              const x =
                deferredReposition.current ??
                (laidOutWidth.current === null ? index * width : null);
              laidOutWidth.current = contentWidth;
              deferredReposition.current = null;
              if (x !== null) pager.current?.scrollTo({ x, animated: false });
            }
          }}
          onScroll={event => {
            offset.current = event.nativeEvent.contentOffset.x;
          }}
          onScrollBeginDrag={() => {
            clearDragEnd();
            scrolling.current = true;
            onPagingChange?.(true);
          }}
          onScrollEndDrag={({ nativeEvent }) => {
            const { contentOffset, targetContentOffset, velocity } =
              nativeEvent;
            const x = contentOffset.x;
            offset.current = x;
            if (
              Math.abs((targetContentOffset?.x ?? x) - x) < 2 &&
              Math.abs(velocity?.x ?? 0) < 0.03 &&
              Math.abs(x - Math.round(x / width) * width) < 2
            )
              selectVisiblePage(x);
            // Momentum takes ownership when it begins. Without it, settle using the last native offset.
            else
              dragEnd.current = setTimeout(
                () => selectVisiblePage(offset.current),
                180,
              );
          }}
          onMomentumScrollBegin={() => {
            clearDragEnd();
            scrolling.current = true;
            onPagingChange?.(true);
          }}
          onMomentumScrollEnd={event =>
            selectVisiblePage(event.nativeEvent.contentOffset.x)
          }
        >
          <View style={{ width: firstRendered * width }} accessible={false} />
          {images.slice(firstRendered, endRendered).map((image, entry) => {
            const page = firstRendered + entry;
            const active = page === index;
            return (
              <View
                key={image.id}
                style={[s.page, { width, height }]}
                accessibilityElementsHidden={!active}
                importantForAccessibility={
                  active ? 'auto' : 'no-hide-descendants'
                }
              >
                {Math.abs(page - index) <= 1 ? (
                  <ViewerPhoto
                    {...{ active, width, height, language, reduceMotion }}
                    filename={image.filename}
                    source={sourceFor(image)}
                    canInteract={isSettled}
                    onPagingLock={setPagingLocked}
                    onClose={onClose}
                    onActions={openActions}
                    onImageError={
                      onImageError && active
                        ? () => onImageError(image)
                        : undefined
                    }
                    onPrevious={page > 0 ? () => onSelect(page - 1) : undefined}
                    onNext={
                      page < images.length - 1
                        ? () => onSelect(page + 1)
                        : undefined
                    }
                  />
                ) : null}
              </View>
            );
          })}
          <View
            style={{ width: (images.length - endRendered) * width }}
            accessible={false}
          />
        </ScrollView>
        <View pointerEvents="box-none" style={s.header}>
          <Pressable
            testID="chat-attachment-viewer-close"
            accessibilityRole="button"
            accessibilityLabel={t('关闭图片', 'Close image')}
            onPress={onClose}
            style={s.button}
          >
            <X color={white} size={22} />
          </Pressable>
          <Text
            testID="chat-attachment-viewer-page"
            accessibilityLabel={count}
            style={[s.counter, images.length === 1 && s.single]}
          >
            {count}
          </Text>
        </View>
        {pagingStatus ? (
          <View pointerEvents="box-none" style={s.pagingStatus}>
            {pagingStatus}
          </View>
        ) : null}
        <View pointerEvents="box-none" style={s.footer}>
          {notice ? (
            <Text accessibilityLiveRegion="polite" style={s.notice}>
              {notice}
            </Text>
          ) : null}
          <Pressable
            testID="chat-attachment-viewer-actions"
            accessibilityRole="button"
            accessibilityLabel={t('图片操作', 'Image actions')}
            accessibilityState={{ busy: saving, disabled: saving }}
            disabled={saving}
            onPress={openActions}
            style={s.button}
          >
            {saving ? (
              <ActivityIndicator color={white} />
            ) : (
              <Ellipsis color={white} size={22} />
            )}
          </Pressable>
        </View>
      </View>
    </ChatPageModal>
  );
}

type PhotoTransform = typeof noZoom;
type Point = { x: number; y: number };
type Pinch = Point & { distance: number };
type PhotoDrag =
  | { kind: 'dismiss' }
  | { kind: 'pan'; start: PhotoTransform }
  | { kind: 'pinch'; start: PhotoTransform; pinch: Pinch };

function getPinch(touches: readonly { pageX: number; pageY: number }[]) {
  if (touches.length !== 2) return null;
  const [first, second] = touches;
  const distance = Math.hypot(
    second.pageX - first.pageX,
    second.pageY - first.pageY,
  );
  if (distance <= 0) return null;
  return {
    distance,
    x: (first.pageX + second.pageX) / 2,
    y: (first.pageY + second.pageY) / 2,
  };
}

function ViewerPhoto({
  active,
  width,
  height,
  filename,
  source,
  language,
  reduceMotion,
  canInteract,
  onPagingLock,
  onClose,
  onActions,
  onImageError,
  onPrevious,
  onNext,
}: {
  active: boolean;
  width: number;
  height: number;
  filename: string;
  source: ImageSourcePropType;
  language: Language;
  reduceMotion: boolean;
  canInteract: () => boolean;
  onPagingLock: (locked: boolean) => void;
  onClose: () => void;
  onActions: () => void;
  onImageError?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const [load, setLoad] = useState<
    | { status: 'loading' | 'error' }
    | { status: 'ready'; width: number; height: number }
  >({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const attemptRef = useRef(0);
  const ready = load.status === 'ready';
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const fit =
    load.status === 'ready'
      ? Math.min(width / load.width, height / load.height)
      : 1;
  const imageWidth = load.status === 'ready' ? load.width * fit : width;
  const imageHeight = load.status === 'ready' ? load.height * fit : height;
  const transform = useRef(noZoom);
  const drag = useRef<PhotoDrag | null>(null);
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const dismissY = useRef(new Animated.Value(0)).current;
  const clearTap = useCallback(() => {
    if (tap.current) clearTimeout(tap.current);
    tap.current = null;
  }, []);
  const reset = useCallback(() => {
    clearTap();
    drag.current = null;
    transform.current = noZoom;
    x.setValue(0);
    y.setValue(0);
    scale.setValue(1);
    dismissY.setValue(0);
  }, [clearTap, dismissY, scale, x, y]);
  useLayoutEffect(() => {
    reset();
  }, [active, height, reset, width]);
  useEffect(() => clearTap, [clearTap]);

  const gestureContext = {
    active,
    ready,
    imageWidth,
    imageHeight,
    reduceMotion,
    canInteract,
    onPagingLock,
    onClose,
  };
  const latest = useRef(gestureContext);
  latest.current = gestureContext;
  const applyZoom = useCallback(
    (next: PhotoTransform) => {
      const frame = latest.current;
      const maxX = Math.max(0, (frame.imageWidth * next.scale - width) / 2);
      const maxY = Math.max(0, (frame.imageHeight * next.scale - height) / 2);
      transform.current = {
        scale: next.scale,
        x: clamp(next.x, -maxX, maxX),
        y: clamp(next.y, -maxY, maxY),
      };
      x.setValue(transform.current.x);
      y.setValue(transform.current.y);
      scale.setValue(next.scale);
    },
    [height, scale, width, x, y],
  );
  const responder = useMemo(() => {
    const settle = () => {
      const config = latest.current;
      drag.current = null;
      if (transform.current.scale < 1.04) applyZoom(noZoom);
      config.onPagingLock(transform.current.scale > 1);
      if (config.reduceMotion) dismissY.setValue(0);
      else
        Animated.timing(dismissY, {
          toValue: 0,
          duration: 170,
          useNativeDriver: true,
        }).start();
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: event => {
        const config = latest.current;
        return (
          config.active &&
          config.ready &&
          config.canInteract() &&
          event.nativeEvent.touches.length === 2
        );
      },
      onMoveShouldSetPanResponderCapture: (event, gesture) => {
        const config = latest.current;
        if (!config.active || !config.canInteract()) return false;
        if (config.ready && event.nativeEvent.touches.length === 2) return true;
        if (event.nativeEvent.touches.length !== 1) return false;
        return transform.current.scale > 1
          ? Math.hypot(gesture.dx, gesture.dy) > 8
          : gesture.dy > 10 && gesture.dy > Math.abs(gesture.dx) * 1.3;
      },
      onPanResponderGrant: event => {
        clearTap();
        dismissY.stopAnimation();
        const config = latest.current;
        config.onPagingLock(true);
        const pinch = config.ready ? getPinch(event.nativeEvent.touches) : null;
        const start = transform.current;
        drag.current = pinch
          ? { kind: 'pinch', pinch, start }
          : start.scale > 1
          ? { kind: 'pan', start }
          : { kind: 'dismiss' };
      },
      onPanResponderMove: (event, gesture) => {
        const config = latest.current;
        const current = drag.current;
        if (!current) return;
        const touches = event.nativeEvent.touches;
        const pinch = config.ready ? getPinch(touches) : null;
        if (pinch && current.kind !== 'pinch') {
          dismissY.setValue(0);
          drag.current = { kind: 'pinch', pinch, start: transform.current };
          return;
        }
        if (current.kind === 'pinch') {
          if (pinch) {
            applyZoom({
              scale: clamp(
                current.start.scale * (pinch.distance / current.pinch.distance),
                1,
                4,
              ),
              x: current.start.x + pinch.x - current.pinch.x,
              y: current.start.y + pinch.y - current.pinch.y,
            });
          }
        } else if (touches.length === 1) {
          if (current.kind === 'pan') {
            applyZoom({
              scale: current.start.scale,
              x: current.start.x + gesture.dx,
              y: current.start.y + gesture.dy,
            });
          } else if (!config.reduceMotion) {
            dismissY.setValue(Math.max(0, gesture.dy));
          }
        }
      },
      onPanResponderRelease: (_event, { dy, dx, vy }) => {
        const config = latest.current;
        const dismiss =
          drag.current?.kind === 'dismiss' &&
          dy > Math.abs(dx) * 1.2 &&
          (dy > 96 || (dy > 44 && vy > 0.65));
        settle();
        if (dismiss) config.onClose();
      },
      onPanResponderTerminate: settle,
      onPanResponderTerminationRequest: () => false,
    });
  }, [applyZoom, clearTap, dismissY]);

  const toggleZoom = () => {
    applyZoom(transform.current.scale > 1 ? noZoom : { ...noZoom, scale: 2.5 });
    onPagingLock(transform.current.scale > 1);
  };
  const openActions = () => {
    clearTap();
    onActions();
  };
  const imageError = t(
    '图片读取失败，请重试。',
    'Image unavailable. Try again.',
  );
  return (
    <View {...responder.panHandlers} style={s.viewport}>
      <Animated.View
        pointerEvents="none"
        style={[s.visual, { transform: [{ translateY: dismissY }] }]}
      >
        {load.status !== 'error' ? (
          <Animated.View
            style={{
              transform: [{ translateX: x }, { translateY: y }, { scale }],
            }}
          >
            <Image
              accessibilityIgnoresInvertColors
              key={attempt}
              testID={active ? 'chat-attachment-viewer-image' : undefined}
              source={source}
              resizeMode="contain"
              style={{ width, height }}
              onLoad={({ nativeEvent: { source: loaded } }) => {
                if (attemptRef.current !== attempt) return;
                const image = { width: loaded?.width, height: loaded?.height };
                if (
                  !Number.isFinite(image.width) ||
                  !Number.isFinite(image.height) ||
                  image.width <= 0 ||
                  image.height <= 0
                ) {
                  setLoad({ status: 'error' });
                  return;
                }
                setLoad({ status: 'ready', ...image });
              }}
              onError={() => {
                if (attemptRef.current !== attempt) return;
                setLoad({ status: 'error' });
                onImageError?.();
              }}
            />
          </Animated.View>
        ) : null}
      </Animated.View>
      <Pressable
        testID={active ? 'chat-attachment-viewer-photo' : undefined}
        accessibilityRole="imagebutton"
        accessibilityLabel={filename}
        accessibilityHint={t(
          '点按关闭，长按显示图片操作',
          'Tap to close. Touch and hold for image actions.',
        )}
        accessibilityActions={[
          { name: 'image-actions', label: t('图片操作', 'Image actions') },
          ...(ready
            ? [{ name: 'zoom', label: t('切换缩放', 'Toggle zoom') }]
            : []),
          ...(onPrevious
            ? [{ name: 'previous', label: t('上一张', 'Previous image') }]
            : []),
          ...(onNext
            ? [{ name: 'next', label: t('下一张', 'Next image') }]
            : []),
        ]}
        onAccessibilityAction={event => {
          if (!active || !canInteract()) return;
          switch (event.nativeEvent.actionName) {
            case 'image-actions':
              openActions();
              break;
            case 'zoom':
              if (ready) toggleZoom();
              break;
            case 'previous':
              onPrevious?.();
              break;
            case 'next':
              onNext?.();
              break;
          }
        }}
        onPress={() => {
          if (!active || !canInteract()) return;
          if (tap.current) {
            clearTap();
            toggleZoom();
          } else if (!ready) {
            onClose();
          } else {
            tap.current = setTimeout(() => {
              tap.current = null;
              if (latest.current.active && latest.current.canInteract())
                latest.current.onClose();
            }, 220);
          }
        }}
        onLongPress={openActions}
        style={StyleSheet.absoluteFill}
      />
      {active && load.status === 'loading' ? (
        <View pointerEvents="none" style={s.visual}>
          <ActivityIndicator
            accessibilityLabel={t('图片加载中', 'Loading image')}
            color={white}
          />
        </View>
      ) : null}
      {active && load.status === 'error' ? (
        <View style={s.visual} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={imageError}
            onPress={() => {
              attemptRef.current += 1;
              setLoad({ status: 'loading' });
              setAttempt(attemptRef.current);
            }}
            testID="chat-attachment-viewer-retry"
            style={s.retry}
          >
            <RotateCcw color={white} size={18} />
            <Text style={s.text}>{imageError}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  viewport: { flex: 1 },
  page: { overflow: 'hidden' },
  visual: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    position: 'absolute',
    top: 4,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 8,
    right: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  pagingStatus: {
    position: 'absolute',
    bottom: 58,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.60)',
  },
  text: { color: white },
  counter: {
    position: 'absolute',
    alignSelf: 'center',
    left: '50%',
    marginLeft: -30,
    width: 60,
    textAlign: 'center',
    color: white,
    fontVariant: ['tabular-nums'],
    textShadowColor: '#000000',
    textShadowRadius: 4,
  },
  single: { opacity: 0 },
  notice: {
    flexShrink: 1,
    color: white,
    backgroundColor: 'rgba(0, 0, 0, 0.70)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retry: {
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
});
