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
  Image,
  ImageSourcePropType,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  GestureStateManager,
  type TouchData,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { Ellipsis, RotateCcw, X } from 'lucide-react-native';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { ChatPageModal, ChatPageSurface } from './ChatPageModal';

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
  nativePage?: boolean;
};

const white = '#FFFFFF';
const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.max(min, Math.min(value, max));
};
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
  nativePage = false,
}: ViewerProps<Photo>) {
  const window = useWindowDimensions();
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const width = layout.width || window.width;
  const height = layout.height || window.height;
  const pager = useRef<ScrollView>(null);
  const isAndroid = Platform.OS === 'android';
  // Android can replay contentOffset when scrollEnabled changes for zoom.
  const initialOffset = useRef(
    isAndroid ? undefined : { x: index * width, y: 0 },
  ).current;
  const settledIndex = useRef(index);
  const previousWidth = useRef(width);
  const laidOutWidth = useRef<number | null>(null);
  const deferredReposition = useRef<number | null>(null);
  const repositionFrame = useRef<number | null>(null);
  const [pagingLocked, setPagingLocked] = useState(false);
  const selectedPhotoId = images[index]?.id;
  const canPage = images.length > 1 && !pagingLocked;
  const scrolling = useSharedValue(false);
  const dragEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearDragEnd = useCallback(() => {
    if (dragEnd.current !== null) clearTimeout(dragEnd.current);
    dragEnd.current = null;
  }, []);
  const clearRepositionFrame = useCallback(() => {
    if (repositionFrame.current !== null)
      cancelAnimationFrame(repositionFrame.current);
    repositionFrame.current = null;
  }, []);
  useEffect(() => clearDragEnd, [clearDragEnd]);
  useLayoutEffect(() => clearRepositionFrame, [clearRepositionFrame]);
  const offset = useSharedValue(index * width);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const count = hasMorePhotos ? '' : `${index + 1}/${images.length}`;
  const firstRendered = Math.max(0, index - 4);
  const endRendered = Math.min(images.length, index + 5);
  const pageOffset = index * width;
  const isSettled = () => {
    'worklet';
    return !scrolling.value && Math.abs(offset.value - pageOffset) < 2;
  };
  const openActions = () => {
    if (isSettled()) onActions();
  };
  useLayoutEffect(() => {
    setPagingLocked(false);
  }, [height, selectedPhotoId, width]);
  useLayoutEffect(() => {
    if (settledIndex.current === index && previousWidth.current === width)
      return;
    clearRepositionFrame();
    settledIndex.current = index;
    previousWidth.current = width;
    if (
      laidOutWidth.current === null ||
      index * width > laidOutWidth.current - width + 1
    )
      deferredReposition.current = index * width;
    else deferredReposition.current = null;
    offset.value = pageOffset;
    pager.current?.scrollTo({ x: pageOffset, animated: false });
    // A page selection and a history prepend can land in the same render.
    // The selected photo can change while its final numeric index stays put.
  }, [clearRepositionFrame, index, offset, pageOffset, selectedPhotoId, width]);
  const selectVisiblePage = (x: number) => {
    clearDragEnd();
    const nextIndex = clamp(Math.round(x / width), 0, images.length - 1);
    offset.value = x;
    settledIndex.current = nextIndex;
    scrolling.value = false;
    if (nextIndex !== index) onSelect(nextIndex);
    onPagingChange?.(false);
  };

  const Viewport = isAndroid ? GestureHandlerRootView : View;
  const Page = nativePage ? ChatPageSurface : ChatPageModal;
  return (
    <Page
      backgroundColor="#000000"
      reduceMotion={reduceMotion}
      onBack={onClose}
      testID="chat-attachment-viewer"
      backGestureEnabled={false}
      {...(!nativePage && { statusBarStyle: 'light' as const })}
    >
      {isAndroid ? <StatusBar barStyle="light-content" /> : null}
      <Viewport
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
          scrollEnabled={canPage}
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
              if (x === null) return;
              if (isAndroid) {
                // Fabric reports layout before Android mounts the new width.
                // A command in this callback can be clamped to the old width.
                clearRepositionFrame();
                repositionFrame.current = requestAnimationFrame(() => {
                  repositionFrame.current = null;
                  pager.current?.scrollTo({ x, animated: false });
                });
              } else pager.current?.scrollTo({ x, animated: false });
            }
          }}
          onScroll={event => {
            offset.value = event.nativeEvent.contentOffset.x;
          }}
          onScrollBeginDrag={() => {
            clearDragEnd();
            clearRepositionFrame();
            scrolling.value = true;
            onPagingChange?.(true);
          }}
          onScrollEndDrag={({ nativeEvent }) => {
            const { contentOffset, targetContentOffset, velocity } =
              nativeEvent;
            const x = contentOffset.x;
            offset.value = x;
            if (
              Math.abs((targetContentOffset?.x ?? x) - x) < 2 &&
              Math.abs(velocity?.x ?? 0) < 0.03 &&
              Math.abs(x - Math.round(x / width) * width) < 2
            )
              selectVisiblePage(x);
            // Momentum takes ownership when it begins. Without it, settle using the last native offset.
            else
              dragEnd.current = setTimeout(
                () => selectVisiblePage(offset.value),
                180,
              );
          }}
          onMomentumScrollBegin={() => {
            clearDragEnd();
            scrolling.value = true;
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
                    {...{
                      active,
                      width,
                      height,
                      language,
                      reduceMotion,
                      canPage,
                    }}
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
      </Viewport>
    </Page>
  );
}

type PhotoTransform = typeof noZoom;
type Point = { x: number; y: number };
type Pinch = Point & { distance: number };
type PhotoDrag =
  | { kind: 'dismiss' | 'pan'; start: PhotoTransform; origin: Point }
  | { kind: 'pinch'; start: PhotoTransform; pinch: Pinch };

function getPinch(touches: readonly TouchData[]) {
  'worklet';
  if (touches.length !== 2) return null;
  const [first, second] = touches;
  const distance = Math.hypot(
    second.absoluteX - first.absoluteX,
    second.absoluteY - first.absoluteY,
  );
  if (distance <= 0) return null;
  return {
    distance,
    x: (first.absoluteX + second.absoluteX) / 2,
    y: (first.absoluteY + second.absoluteY) / 2,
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
  canPage,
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
  canPage: boolean;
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
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transform = useSharedValue<PhotoTransform>(noZoom);
  const drag = useSharedValue<PhotoDrag | null>(null);
  const tracking = useSharedValue(false);
  const touchStart = useSharedValue<Point | null>(null);
  const dismissY = useSharedValue(0);
  const dismissStart = useSharedValue(0);
  const displacement = useSharedValue<Point>({ x: 0, y: 0 });
  const releaseSpeed = useSharedValue(0);
  const clearTap = useCallback(() => {
    if (tap.current) clearTimeout(tap.current);
    tap.current = null;
  }, []);
  const scope = useMemo(
    () => ({ active, width, height }),
    [active, width, height],
  );
  const isCurrent = useCurrentScope(scope);
  useLayoutEffect(() => {
    clearTap();
    drag.value = null;
    tracking.value = false;
    touchStart.value = null;
    transform.value = noZoom;
    dismissY.value = 0;
  }, [clearTap, dismissY, drag, scope, touchStart, tracking, transform]);
  useEffect(() => clearTap, [clearTap]);

  const latest = useRef({ active, canInteract, onClose });
  latest.current = { active, canInteract, onClose };
  const reportPagingLock = (locked: boolean) => {
    if (active && isCurrent()) onPagingLock(locked);
  };
  const reportDismiss = () => {
    if (active && isCurrent() && latest.current.canInteract())
      latest.current.onClose();
  };
  const applyZoom = (next: PhotoTransform) => {
    'worklet';
    const maxX = Math.max(0, (imageWidth * next.scale - width) / 2);
    const maxY = Math.max(0, (imageHeight * next.scale - height) / 2);
    transform.value = {
      scale: next.scale,
      x: clamp(next.x, -maxX, maxX),
      y: clamp(next.y, -maxY, maxY),
    };
  };
  const activatePinch = (pinch: Pinch, tag: number) => {
    'worklet';
    dismissY.value = 0;
    drag.value = { kind: 'pinch', pinch, start: transform.value };
    if (!tracking.value) GestureStateManager.activate(tag);
  };
  const gesture = usePanGesture({
    testID: active ? 'chat-attachment-viewer-gesture' : undefined,
    enabled: active,
    manualActivation: true,
    activeOffsetY: 10,
    onTouchesDown: event => {
      'worklet';
      if (!canInteract() && !tracking.value) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (event.numberOfTouches === 1) {
        const touch = event.allTouches[0];
        if (touch)
          touchStart.value = { x: touch.absoluteX, y: touch.absoluteY };
      }
      const pinch = ready ? getPinch(event.allTouches) : null;
      if (pinch && !drag.value) activatePinch(pinch, event.handlerTag);
    },
    onTouchesMove: event => {
      'worklet';
      if (!tracking.value && !canInteract()) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const current = drag.value;
      const pinch = ready ? getPinch(event.allTouches) : null;
      if (pinch) {
        if (current?.kind !== 'pinch') activatePinch(pinch, event.handlerTag);
        else if (tracking.value)
          applyZoom({
            scale: clamp(
              current.start.scale * (pinch.distance / current.pinch.distance),
              1,
              4,
            ),
            x: current.start.x + pinch.x - current.pinch.x,
            y: current.start.y + pinch.y - current.pinch.y,
          });
        return;
      }
      const touch = event.allTouches[0];
      if (!touch || event.numberOfTouches !== 1 || current?.kind === 'pinch')
        return;
      const point = { x: touch.absoluteX, y: touch.absoluteY };
      if (!current) {
        const origin = touchStart.value;
        if (!origin) return;
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        const zoomed = transform.value.scale > 1;
        // At original size the native pager owns a horizontal pull.
        if (
          !zoomed &&
          canPage &&
          Math.abs(dx) > 10 &&
          Math.abs(dx) >= Math.abs(dy)
        ) {
          GestureStateManager.fail(event.handlerTag);
          return;
        }
        const canStart = zoomed
          ? Math.hypot(dx, dy) > 8
          : dy > 10 && dy > Math.abs(dx) * 1.3;
        if (canStart) {
          drag.value = {
            kind: zoomed ? 'pan' : 'dismiss',
            origin: point,
            start: transform.value,
          };
          GestureStateManager.activate(event.handlerTag);
        }
        return;
      }
      if (!tracking.value) return;
      const dx = point.x - current.origin.x;
      const dy = point.y - current.origin.y;
      displacement.value = { x: dx, y: dy };
      if (current.kind === 'pan')
        applyZoom({
          ...current.start,
          x: current.start.x + dx,
          y: current.start.y + dy,
        });
      else if (!reduceMotion)
        dismissY.value = Math.max(0, dismissStart.value + dy);
    },
    onActivate: () => {
      'worklet';
      if (!drag.value) return;
      tracking.value = true;
      cancelAnimation(dismissY);
      dismissStart.value = dismissY.value;
      displacement.value = { x: 0, y: 0 };
      releaseSpeed.value = 0;
      scheduleOnRN(clearTap);
      scheduleOnRN(reportPagingLock, true);
    },
    onUpdate: event => {
      'worklet';
      releaseSpeed.value = event.velocityY;
    },
    onDeactivate: event => {
      'worklet';
      if (!tracking.value) return;
      const { x, y } = displacement.value;
      const dismiss =
        !event.canceled &&
        drag.value?.kind === 'dismiss' &&
        y > Math.abs(x) * 1.2 &&
        (y > 96 || (y > 44 && releaseSpeed.value > 650));
      if (transform.value.scale < 1.04) applyZoom(noZoom);
      scheduleOnRN(reportPagingLock, transform.value.scale > 1);
      dismissY.value = reduceMotion
        ? 0
        : withTiming(0, { duration: 170, easing: Easing.inOut(Easing.ease) });
      if (dismiss) scheduleOnRN(reportDismiss);
    },
    onFinalize: () => {
      'worklet';
      drag.value = null;
      tracking.value = false;
      touchStart.value = null;
    },
  });

  const toggleZoom = () => {
    'worklet';
    applyZoom(transform.value.scale > 1 ? noZoom : { ...noZoom, scale: 2.5 });
    scheduleOnRN(reportPagingLock, transform.value.scale > 1);
  };
  const imageTransform = useAnimatedStyle(() => ({
    transform: [
      { translateX: transform.value.x },
      { translateY: transform.value.y },
      { scale: transform.value.scale },
    ],
  }));
  const dismissTransform = useAnimatedStyle(() => ({
    transform: [{ translateY: dismissY.value }],
  }));
  const openActions = () => {
    clearTap();
    onActions();
  };
  const imageError = t(
    '图片读取失败，请重试。',
    'Image unavailable. Try again.',
  );
  const content = (
    <View style={s.viewport} collapsable={false}>
      <Animated.View
        testID={active ? 'chat-attachment-viewer-dismiss-transform' : undefined}
        pointerEvents="none"
        style={[s.visual, dismissTransform]}
      >
        {load.status !== 'error' ? (
          <Animated.View
            testID={active ? 'chat-attachment-viewer-transform' : undefined}
            style={imageTransform}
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
              if (ready) scheduleOnUI(toggleZoom);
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
            scheduleOnUI(toggleZoom);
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
  return <GestureDetector gesture={gesture}>{content}</GestureDetector>;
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
