import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  GestureResponderEvent,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import {
  FileText,
  Images,
  ListFilter,
  Settings,
  ShieldCheck,
  Send,
  Users,
  Wallet,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Palette } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import { Language, useMiaoxunSession } from '../session/useMiaoxunSession';
import { secondFloorPalette } from './secondFloorTheme';
import { singleTouch } from '../../shared/gestures/singleTouch';
import {
  isDirectedDrag,
  secondFloorGestureMinimum,
} from '../../shared/gestures/secondFloorGesture';
import { useStablePanResponder } from '../../shared/gestures/useStablePanResponder';
import { isV6Palette } from '../../shared/v6Palette';
import { isXunPalette } from '../../shared/xunPalette';
import { triggerHaptic } from '../../shared/haptics';
import { entranceCurve, useReduceMotion } from '../../shared/useReduceMotion';
import { SecondFloorAlbums } from './SecondFloorAlbums';
import { SecondFloorFiles } from './SecondFloorFiles';
import { SecondFloorRelationships } from './SecondFloorRelationships';
import { SecondFloorAssets } from './SecondFloorAssets';
import { SecondFloorInformation } from './SecondFloorInformation';
import { SecondFloorPermissions } from './SecondFloorPermissions';
import { SecondFloorPublish } from './SecondFloorPublish';
import { SecondFloorSettings } from './SecondFloorSettings';
import { SecondFloorScrollView } from './SecondFloorScrollView';
import {
  SecondFloorPageScrollEvent,
  SecondFloorPageScrollProps,
} from './secondFloorScroll';
import {
  componentUIPreference,
  gestureUIPreference,
  isUIModuleVisible,
  uiButtonSlot,
  uiFontSize,
  uiRowGap,
  orderedUIModules,
} from '../ui/uiPreferences';

const AnimatedKeyboardAvoidingView =
  Animated.createAnimatedComponent(KeyboardAvoidingView);
const returnTapMovementTolerance = 4;
const scrollEndTolerance = 3;
type ExitDrag = { base: number | null; movement: number };

/**
 * The prototype's floor holds six tools. `publish` and `settings` are the
 * user's own additions — publishing was moved here from the 我 page, and the
 * personal-settings entry was moved off that page's profile card. Both are
 * marked so they stay easy to trace back to that decision.
 */
const tools = [
  { key: 'albums', label: ['相册', 'Albums'], icon: Images, symbol: '▧' },
  { key: 'files', label: ['文件', 'Files'], icon: FileText, symbol: '▤' },
  { key: 'relationships', label: ['关系', 'People'], icon: Users, symbol: '♧' },
  { key: 'assets', label: ['资产', 'Assets'], icon: Wallet, symbol: '◈' },
  {
    key: 'information',
    label: ['信息海', 'Inbox'],
    icon: ListFilter,
    symbol: '≋',
  },
  {
    key: 'permissions',
    label: ['权限', 'Permissions'],
    icon: ShieldCheck,
    symbol: '⚿',
  },
  { key: 'publish', label: ['发布', 'Publish'], icon: Send, symbol: null },
  {
    key: 'settings',
    label: ['设置', 'Settings'],
    icon: Settings,
    symbol: null,
  },
] as const;
export type SecondFloorTool = (typeof tools)[number]['key'];

const swipeReturnTools: ReadonlySet<SecondFloorTool> = new Set([
  'albums',
  'files',
  'relationships',
  'assets',
  'information',
  'permissions',
  'publish',
  'settings',
]);

export function SecondFloorScreen({
  active = true,
  palette,
  language,
  session,
  onClose,
  onToolChange,
  onOpenFriendThread,
  onOpenProfile,
  onOpenSettings,
  onOpenDeleteAccount,
  onOpenNotices,
  onOpenPostComposer,
  onOpenFileAgent,
}: {
  active?: boolean;
  palette: Palette;
  language: Language;
  session: ReturnType<typeof useMiaoxunSession>;
  onClose: () => void;
  onToolChange?: (tool: SecondFloorTool | null) => void;
  onOpenFriendThread: (id: string) => void;
  onOpenProfile: (aiId: string) => void;
  onOpenSettings: () => void;
  /** Account deletion keeps its own confirmation screen in the app shell. */
  onOpenDeleteAccount: () => void;
  onOpenNotices: () => void;
  /** Opens the app-shell post composer from the floor's publish panel. */
  onOpenPostComposer: () => void;
  onOpenFileAgent?: (
    reference: import('../../models/aiTask').AIContextReference,
  ) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const colors = useMemo(() => secondFloorPalette(palette), [palette]);
  const v6 = isV6Palette(colors);
  const xun = isXunPalette(colors);
  const exitGesture = gestureUIPreference(
    session.uiPreferences,
    'secondFloor.swipeToExit',
  );
  const albumUploadPreference = componentUIPreference(
    session.uiPreferences,
    'secondFloor',
    'secondFloor.album.upload',
  );
  const fileUploadPreference = componentUIPreference(
    session.uiPreferences,
    'secondFloor',
    'secondFloor.file.upload',
  );
  const secondFloorButtonScale =
    session.uiPreferences?.surfaces.secondFloor.buttonScale ?? 1;
  const secondFloorRowGap = uiRowGap(session.uiPreferences, 'secondFloor', 6);
  const backButtonSlot = uiButtonSlot(
    session.uiPreferences,
    'secondFloor',
    'backAction',
  );
  const exitGestureDistance = Math.max(
    secondFloorGestureMinimum.exitHandle,
    exitGesture.distance,
  );
  const contentExitDistance = Math.max(
    secondFloorGestureMinimum.exitContent,
    exitGestureDistance,
  );
  const exitGestureDirection = exitGesture?.direction ?? 'up';
  const visibleTools = useMemo(() => {
    const available = tools.filter(tool =>
      isUIModuleVisible(session.uiPreferences, 'secondFloor', tool.key),
    );
    const order = orderedUIModules(
      session.uiPreferences,
      'secondFloor',
      available.map(tool => tool.key),
    );
    return order
      .map(key => available.find(tool => tool.key === key))
      .filter((tool): tool is (typeof tools)[number] => Boolean(tool));
  }, [session.uiPreferences]);
  const [toolsWidth, setToolsWidth] = useState(width);
  const [landingViewportHeight, setLandingViewportHeight] = useState(0);
  const toolLabelSize = uiFontSize(session.uiPreferences, xun ? 10 : 12);
  const scaledToolLabelSize = toolLabelSize * fontScale;
  const largeToolLabels = xun && scaledToolLabelSize > 12;
  const toolHorizontalPadding = v6 || xun ? 12 : 24;
  const toolGap =
    v6 || xun
      ? Math.max(3, Math.min(10, Math.round(secondFloorRowGap * 0.45)))
      : Math.max(6, Math.min(12, Math.round(secondFloorRowGap * 0.75)));
  // Reserve space for a three-character label, its side bearings and padding.
  const minimumToolWidth = Math.ceil(scaledToolLabelSize * 3.4) + 12;
  const defaultToolSlots = xun ? 6 : 5;
  const toolSlots = largeToolLabels
    ? Math.max(
        1,
        Math.min(
          defaultToolSlots,
          Math.floor(
            (toolsWidth - toolHorizontalPadding + toolGap) /
              (minimumToolWidth + toolGap),
          ),
        ),
      )
    : defaultToolSlots;
  const toolWidth =
    (toolsWidth - toolHorizontalPadding - toolGap * (toolSlots - 1)) /
    toolSlots;
  const toolStep = toolWidth + toolGap;
  const trailingToolOffset = Math.max(
    0,
    (visibleTools.length - toolSlots) * toolStep,
  );
  const toolListRef = useRef<ScrollView>(null);
  const toolScroll = useRef(new Animated.Value(0)).current;
  // V15 opens on the personal-space landing state; legacy themes retain the
  // existing direct-to-albums behavior.
  const [selected, setSelected] = useState<SecondFloorTool | null>(
    xun ? null : 'albums',
  );
  const [exitReady, setExitReady] = useState(false);
  const closing = useRef(false);
  const exitTransition = useRef<object | null>(null);
  const exitProgress = useRef(new Animated.Value(0)).current;
  const exitDrag = useRef<ExitDrag | null>(null);
  const exitOrigin = useRef<ReturnType<typeof singleTouch>>(null);
  const returnTouchStart = useRef<{ x: number; y: number } | null>(null);
  const returnTapCancelled = useRef(false);
  const pending = useRef(false);
  const exitActive = useRef(active);
  exitActive.current = active;
  // Prototype `.xun-floor-panel` runs `xun-floor-panel-in .24s
  // cubic-bezier(.2,.8,.2,1)` — `opacity 0 → 1` with `translateY(12px) → 0`.
  const panelEntrance = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const horizontalExit =
    exitGestureDirection === 'left' || exitGestureDirection === 'right';
  const reverseExit =
    exitGestureDirection === 'up' || exitGestureDirection === 'left';
  const exitExtent = horizontalExit ? width : height;
  const moveExit = useCallback(
    (touch: ExitDrag) => {
      if (
        touch.base === null ||
        reduceMotion ||
        closing.current ||
        pending.current
      )
        return;
      const directed = reverseExit ? -touch.movement : touch.movement;
      exitProgress.setValue(
        Math.max(0, Math.min(0.4, touch.base + (directed * 0.9) / exitExtent)),
      );
    },
    [exitExtent, exitProgress, reduceMotion, reverseExit],
  );
  const restoreExitProgress = useCallback(() => {
    if (reduceMotionRef.current) {
      exitProgress.setValue(0);
      return;
    }
    Animated.spring(exitProgress, {
      toValue: 0,
      useNativeDriver: true,
      speed: 22,
      bounciness: 3,
    }).start();
  }, [exitProgress]);
  useEffect(() => {
    if (selected === null) {
      // Closing during the entrance animation must restore the landing state.
      panelEntrance.stopAnimation();
      panelEntrance.setValue(1);
      return;
    }
    panelEntrance.stopAnimation();
    if (reduceMotion) {
      panelEntrance.setValue(1);
      return;
    }
    panelEntrance.setValue(0);
    const animation = Animated.timing(panelEntrance, {
      toValue: 1,
      duration: exitGesture?.animationMs ?? 240,
      easing: Easing.bezier(...entranceCurve),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [exitGesture?.animationMs, selected, panelEntrance, reduceMotion]);
  useEffect(() => {
    onToolChange?.(selected);
  }, [selected, onToolChange]);
  useEffect(() => {
    if (selected && !visibleTools.some(tool => tool.key === selected)) {
      setSelected(xun ? null : visibleTools[0]?.key || null);
    }
  }, [selected, visibleTools, xun]);
  const [visited, setVisited] = useState<SecondFloorTool[]>(['albums']);
  const [busy, setBusy] = useState(false);
  // Observe the scroller's own touch stream: after native scrolling starts,
  // ScrollView refuses responder termination, so a parent PanResponder cannot
  // reliably take over a bottom-edge swipe on a device.
  const android = Platform.OS === 'android';
  const pageStartAtBottom = useRef<boolean | null>(null);
  const measuredPage = useMemo(() => ({ selected, xun }), [selected, xun]);
  const pageScrollScope = useMemo(
    () => ({ active, measuredPage }),
    [active, measuredPage],
  );
  const currentPageScrollScope = useRef(pageScrollScope);
  currentPageScrollScope.current = pageScrollScope;
  const pageTouch = useRef<{
    scope: typeof pageScrollScope;
    x: number;
    y: number;
    distance: number;
    identifier?: NonNullable<ReturnType<typeof singleTouch>>['identifier'];
    preview: ExitDrag | null;
  } | null>(null);
  const pageNativeDragging = useRef(false);
  const pageContentHeight = useRef(0);
  const pageViewportHeight = useRef(0);
  const pageOffsetY = useRef(0);
  const clearPageScrollState = useCallback(
    (restore = true) => {
      const hadPreview = Boolean(pageTouch.current?.preview);
      pageStartAtBottom.current = null;
      setExitReady(false);
      pageTouch.current = null;
      pageNativeDragging.current = false;
      if (restore && hadPreview && !closing.current) restoreExitProgress();
    },
    [restoreExitProgress],
  );
  useEffect(() => {
    clearPageScrollState();
  }, [pageScrollScope, clearPageScrollState]);
  // The landing scroll view may finish layout while the floor is still a
  // passive entrance preview. Keep those measurements when it becomes active.
  useEffect(() => {
    pageContentHeight.current = 0;
    pageViewportHeight.current = 0;
    pageOffsetY.current = 0;
  }, [measuredPage]);
  const ownsPageScroll = useCallback(
    (source: SecondFloorTool | null, scope: typeof pageScrollScope) =>
      currentPageScrollScope.current === scope &&
      scope.active &&
      scope.measuredPage.xun &&
      scope.measuredPage.selected === source &&
      (source === null || swipeReturnTools.has(source)),
    [],
  );
  const readPageBottom = useCallback(
    () =>
      pageContentHeight.current > 0 && pageViewportHeight.current > 0
        ? pageOffsetY.current >=
          pageContentHeight.current -
            pageViewportHeight.current -
            scrollEndTolerance
        : null,
    [],
  );
  const updatePageScrollPosition = useCallback(
    (event: SecondFloorPageScrollEvent) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      const offsetY = Math.max(0, contentOffset?.y ?? 0);
      const contentHeight = contentSize?.height ?? 0;
      const viewportHeight = layoutMeasurement?.height ?? 0;
      pageOffsetY.current = offsetY;
      if (contentHeight > 0) pageContentHeight.current = contentHeight;
      if (viewportHeight > 0) pageViewportHeight.current = viewportHeight;
    },
    [],
  );
  const panelPalette = useMemo(
    () => ({
      ...colors,
      background: v6 || xun ? colors.background : colors.surface,
      input: v6 ? colors.input : colors.surface,
    }),
    [colors, v6, xun],
  );
  const selectedContentThemeStyle = useMemo(
    () => ({
      backgroundColor: panelPalette.background,
      borderColor: v6 || xun ? 'transparent' : colors.border,
    }),
    [colors.border, panelPalette.background, v6, xun],
  );
  const toolThemeStyle = useCallback(
    (key: SecondFloorTool) => ({
      backgroundColor: xun
        ? selected === key
          ? colors.mint
          : 'transparent'
        : selected === key
        ? v6
          ? colors.mint
          : colors.text
        : colors.surface,
      borderColor:
        (v6 || xun) && selected === key
          ? colors.mint
          : xun
          ? 'transparent'
          : colors.border,
    }),
    [
      colors.border,
      colors.mint,
      colors.surface,
      colors.text,
      selected,
      v6,
      xun,
    ],
  );
  const onBusyChange = useCallback((value: boolean) => {
    pending.current = value;
    setBusy(value);
  }, []);
  const closeFloor = useCallback(() => {
    if (!active || pending.current || closing.current) return false;
    clearPageScrollState(false);
    Keyboard.dismiss();
    closing.current = true;
    exitDrag.current = null;
    if (reduceMotion) {
      closing.current = false;
      onClose();
      return true;
    }
    exitProgress.stopAnimation();
    const transition = {};
    exitTransition.current = transition;
    Animated.timing(exitProgress, {
      toValue: 1,
      duration: exitGesture.animationMs,
      easing: Easing.bezier(...entranceCurve),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (exitTransition.current !== transition || !exitActive.current) return;
      exitTransition.current = null;
      if (finished) {
        // Keep the departed floor offscreen until its parent removes it.
        onClose();
      } else {
        closing.current = false;
        exitProgress.setValue(0);
      }
    });
    return true;
  }, [
    active,
    clearPageScrollState,
    exitGesture.animationMs,
    exitProgress,
    onClose,
    reduceMotion,
  ]);
  const closeBySwipe = useCallback(() => {
    if (!closeFloor()) return false;
    triggerHaptic('hover');
    return true;
  }, [closeFloor]);
  const resetExitDrag = () => {
    exitDrag.current = null;
    exitOrigin.current = null;
    setExitReady(false);
    restoreExitProgress();
  };
  const trackReturnTapMovement = useCallback(
    (event: GestureResponderEvent, release = false) => {
      const origin = returnTouchStart.current;
      if (!origin) return;
      const { touches, changedTouches, pageX, pageY } = event.nativeEvent;
      if (!release && touches.length !== 1) {
        returnTapCancelled.current = true;
        return;
      }
      const touch = release ? changedTouches[0] : touches[0];
      const x = touch?.pageX ?? pageX;
      const y = touch?.pageY ?? pageY;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        Math.hypot(x - origin.x, y - origin.y) > returnTapMovementTolerance
      )
        returnTapCancelled.current = true;
    },
    [],
  );
  const closeFromReturnTap = useCallback(
    (event?: GestureResponderEvent) => {
      if (event) trackReturnTapMovement(event, true);
      const cancelled = returnTapCancelled.current;
      returnTouchStart.current = null;
      returnTapCancelled.current = false;
      if (!cancelled) closeFloor();
    },
    [closeFloor, trackReturnTapMovement],
  );
  useEffect(() => {
    if (active) return;
    setExitReady(false);
    exitDrag.current = null;
    closing.current = false;
    exitTransition.current = null;
    exitProgress.stopAnimation();
    exitProgress.setValue(0);
  }, [active, exitProgress]);
  useEffect(
    () => () => {
      exitDrag.current = null;
      exitTransition.current = null;
      exitProgress.stopAnimation();
    },
    [exitProgress],
  );
  type PageTouch = NonNullable<typeof pageTouch.current>;
  const movePageExit = useCallback(
    (origin: PageTouch, dx: number, dy: number, atBottom: boolean) => {
      const moved = Math.hypot(dx, dy) >= 12;
      if (moved && !isDirectedDrag('up', dx, dy, 10)) {
        clearPageScrollState();
        return;
      }
      setExitReady(atBottom && isDirectedDrag('up', dx, dy, origin.distance));
      if (!atBottom) {
        if (origin.preview) {
          origin.preview = null;
          restoreExitProgress();
        }
        return;
      }
      if (reduceMotion || (!moved && !origin.preview)) return;
      if (origin.preview) {
        origin.preview.movement = dy;
        moveExit(origin.preview);
        return;
      }
      const preview: ExitDrag = { base: null, movement: dy };
      origin.preview = preview;
      exitProgress.stopAnimation(value => {
        if (
          !exitActive.current ||
          pageTouch.current !== origin ||
          origin.preview !== preview
        )
          return;
        preview.base = value;
        moveExit(preview);
      });
    },
    [
      clearPageScrollState,
      exitProgress,
      moveExit,
      reduceMotion,
      restoreExitProgress,
    ],
  );
  const finishPageExit = useCallback(
    (origin: PageTouch, dx: number, dy: number, atBottom: boolean) => {
      if (atBottom && isDirectedDrag('up', dx, dy, origin.distance)) {
        if (origin.preview) {
          origin.preview.movement = dy;
          moveExit(origin.preview);
        }
        if (closeBySwipe()) return;
      }
      clearPageScrollState();
    },
    [clearPageScrollState, closeBySwipe, moveExit],
  );
  const pageScrollProps = useMemo(() => {
    if (!xun) return undefined;
    const sources: (SecondFloorTool | null)[] = [
      null,
      ...visibleTools.map(tool => tool.key),
    ];
    return Object.fromEntries(
      sources.map(source => {
        const isCurrent = () => ownsPageScroll(source, pageScrollScope);
        const measuresCurrent = () =>
          currentPageScrollScope.current.measuredPage === measuredPage &&
          measuredPage.selected === source;
        const props: SecondFloorPageScrollProps = {
          alwaysBounceVertical: true,
          onContentSizeChange: (_width, contentHeight) => {
            if (measuresCurrent()) pageContentHeight.current = contentHeight;
          },
          onLayout: event => {
            if (measuresCurrent())
              pageViewportHeight.current = event.nativeEvent.layout.height;
          },
          onScroll: event => {
            if (isCurrent()) updatePageScrollPosition(event);
          },
          onScrollBeginDrag: event => {
            if (!isCurrent()) return;
            pageNativeDragging.current = true;
            updatePageScrollPosition(event);
            // Native drag metrics may be the first available layout. They
            // cannot turn a touch that started up-page into an exit swipe.
            if (pageTouch.current && pageStartAtBottom.current !== false)
              pageStartAtBottom.current = readPageBottom();
          },
          onScrollEndDrag: _event => {
            if (!isCurrent()) return;
            pageNativeDragging.current = false;
            // iOS may emit this before touchEnd. Keep the same touch's origin
            // and bottom latch until its release instead of losing the swipe.
            if (!pageTouch.current) clearPageScrollState();
          },
          onMomentumScrollEnd: _event => {
            if (!isCurrent() || pageNativeDragging.current || pageTouch.current)
              return;
            clearPageScrollState();
          },
          onTouchStart: event => {
            if (
              !isCurrent() ||
              pending.current ||
              closing.current ||
              !exitGesture.enabled ||
              exitGestureDirection !== 'up'
            )
              return;
            const touch = singleTouch(event);
            if (!touch) {
              clearPageScrollState();
              return;
            }
            clearPageScrollState();
            pageTouch.current = {
              scope: pageScrollScope,
              x: touch.pageX,
              y: touch.pageY,
              identifier: touch.identifier,
              distance: contentExitDistance,
              preview: null,
            };
            pageStartAtBottom.current = readPageBottom();
          },
          onTouchMove: event => {
            if (!isCurrent()) return;
            const origin = pageTouch.current;
            if (!origin) return;
            const touch = singleTouch(event);
            if (!touch || touch.identifier !== origin.identifier) {
              clearPageScrollState();
              return;
            }
            movePageExit(
              origin,
              touch.pageX - origin.x,
              touch.pageY - origin.y,
              pageStartAtBottom.current === true && readPageBottom() === true,
            );
          },
          onTouchStartCapture: event => {
            props.onTouchStart?.(event);
          },
          onTouchEnd: event => {
            if (!isCurrent()) return;
            const origin = pageTouch.current;
            const touch = singleTouch(event, true);
            if (
              !origin ||
              origin.scope !== pageScrollScope ||
              !touch ||
              touch.identifier !== origin.identifier ||
              !exitGesture.enabled ||
              exitGestureDirection !== 'up'
            ) {
              clearPageScrollState();
              return;
            }
            finishPageExit(
              origin,
              touch.pageX - origin.x,
              touch.pageY - origin.y,
              pageStartAtBottom.current === true && readPageBottom() === true,
            );
          },
          onTouchEndCapture: event => {
            props.onTouchEnd?.(event);
          },
          onTouchCancel: _event => {
            if (isCurrent()) clearPageScrollState();
          },
          scrollEventThrottle: 16,
        };
        if (android) {
          return [
            source ?? 'landing',
            {
              onFloorTouch: ({ phase, x, y, atBottom }) => {
                if (!isCurrent()) return;
                if (phase === 'start') {
                  clearPageScrollState();
                  if (
                    !atBottom ||
                    pending.current ||
                    closing.current ||
                    !exitGesture.enabled ||
                    exitGestureDirection !== 'up'
                  )
                    return;
                  pageTouch.current = {
                    scope: pageScrollScope,
                    x,
                    y,
                    distance: contentExitDistance,
                    preview: null,
                  };
                  return;
                }
                const origin = pageTouch.current;
                if (!origin || origin.scope !== pageScrollScope) return;
                if (phase === 'cancel') {
                  clearPageScrollState();
                  return;
                }
                const dx = x - origin.x;
                const dy = y - origin.y;
                if (phase === 'end') {
                  if (exitGesture.enabled && exitGestureDirection === 'up')
                    finishPageExit(origin, dx, dy, atBottom);
                  else clearPageScrollState();
                  return;
                }
                movePageExit(origin, dx, dy, atBottom);
              },
            } satisfies SecondFloorPageScrollProps,
          ];
        }
        return [source ?? 'landing', props];
      }),
    ) as Record<SecondFloorTool | 'landing', SecondFloorPageScrollProps>;
  }, [
    android,
    clearPageScrollState,
    finishPageExit,
    measuredPage,
    movePageExit,
    ownsPageScroll,
    pageScrollScope,
    readPageBottom,
    updatePageScrollPosition,
    visibleTools,
    exitGesture,
    exitGestureDirection,
    xun,
    contentExitDistance,
  ]);
  const selectTool = (key: SecondFloorTool) => {
    if (!active || pending.current || closing.current) return;
    clearPageScrollState();
    Keyboard.dismiss();
    setVisited(current =>
      current.includes(key) ? current : [...current, key],
    );
    // V15 keeps the current panel open when its entrance is tapped again;
    // legacy themes retain their existing toggle behavior.
    setSelected(current => (xun ? key : current === key ? null : key));
  };
  useEffect(() => {
    if (!xun || largeToolLabels) return;
    const selectedIndex = selected
      ? visibleTools.findIndex(tool => tool.key === selected)
      : 0;
    toolListRef.current?.scrollTo({
      x: selectedIndex < toolSlots ? 0 : trailingToolOffset,
      animated: false,
    });
  }, [
    largeToolLabels,
    selected,
    toolSlots,
    trailingToolOffset,
    visibleTools,
    xun,
  ]);
  useEffect(() => {
    if (!active) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFloor();
      return true;
    });
    return () => listener.remove();
  }, [active, closeFloor]);
  const canStartReturnSwipe = (event: GestureResponderEvent) => {
    const origin = exitOrigin.current;
    const point = singleTouch(event);
    if (
      closing.current ||
      pending.current ||
      !origin ||
      !point ||
      point.identifier !== origin.identifier
    )
      return false;
    const dx = point.pageX - origin.pageX;
    const dy = point.pageY - origin.pageY;
    if (Math.hypot(dx, dy) < 12) return false;
    const directed = isDirectedDrag(exitGestureDirection, dx, dy, 10);
    if (!directed) exitOrigin.current = null;
    return directed;
  };
  const responder = useStablePanResponder(
    {
      onStartShouldSetPanResponderCapture: event => {
        exitOrigin.current = singleTouch(event);
        return false;
      },
      onMoveShouldSetPanResponderCapture: canStartReturnSwipe,
      onMoveShouldSetPanResponder: canStartReturnSwipe,
      onPanResponderGrant: () => {
        returnTapCancelled.current = true;
        const touch = { base: null as number | null, movement: 0 };
        exitDrag.current = touch;
        exitProgress.stopAnimation(value => {
          if (!exitActive.current || exitDrag.current !== touch) return;
          touch.base = value;
          moveExit(touch);
        });
      },
      onPanResponderMove: event => {
        const origin = exitOrigin.current;
        const point = singleTouch(event);
        const touch = exitDrag.current;
        if (
          !origin ||
          !point ||
          !touch ||
          point.identifier !== origin.identifier
        )
          return;
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        const horizontal =
          exitGestureDirection === 'left' || exitGestureDirection === 'right';
        touch.movement = horizontal ? dx : dy;
        moveExit(touch);
        setExitReady(
          isDirectedDrag(exitGestureDirection, dx, dy, exitGestureDistance),
        );
      },
      onPanResponderTerminate: resetExitDrag,
      onPanResponderRelease: event => {
        const origin = exitOrigin.current;
        const point = singleTouch(event, true);
        exitOrigin.current = null;
        if (
          exitDrag.current &&
          origin &&
          point &&
          point.identifier === origin.identifier &&
          isDirectedDrag(
            exitGestureDirection,
            point.pageX - origin.pageX,
            point.pageY - origin.pageY,
            exitGestureDistance,
          )
        )
          closeBySwipe();
        else resetExitDrag();
      },
    },
    active && !busy && exitGesture.enabled,
  );
  // In V15 the floor header belongs to the page's scroller, while the tool
  // tray and return gesture stay fixed below it.
  const pageHeader = xun ? (
    <View
      testID="floor-header-layout"
      style={[
        s.floorHeaderXun,
        backButtonSlot === 'headerRight' && s.floorHeaderRightLayout,
      ]}
    >
      <Pressable
        testID="floor-header-back"
        accessibilityRole="button"
        accessibilityLabel={textFor(
          language,
          '返回对话',
          'Back to conversations',
        )}
        accessibilityState={{ disabled: busy || !active, busy }}
        disabled={busy || !active}
        onPress={closeFloor}
        style={s.floorHeaderBack}
      >
        <Svg height={21} viewBox="0 0 24 24" width={21}>
          <Path
            d="m14 5-7 7 7 7"
            fill="none"
            stroke="#526577"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.9}
          />
        </Svg>
      </Pressable>
      <Text
        style={[
          s.floorHeaderTitle,
          {
            color: colors.text,
            fontSize: uiFontSize(session.uiPreferences, 17),
          },
        ]}
      >
        {textFor(language, '二楼 · 个人空间', 'SECOND FLOOR · YOUR SPACE')}
      </Text>
      <View style={s.floorHeaderSpacer} />
    </View>
  ) : null;
  return (
    <AnimatedKeyboardAvoidingView
      testID="second-floor"
      keyboardVerticalOffset={insets.top}
      style={[
        s.screen,
        { backgroundColor: colors.background, paddingBottom: insets.bottom },
        {
          opacity: exitProgress.interpolate({
            inputRange: [0, 0.75, 1],
            outputRange: [1, 1, 0],
          }),
          transform: [
            exitGestureDirection === 'left' || exitGestureDirection === 'right'
              ? {
                  translateX: exitProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [
                      0,
                      exitGestureDirection === 'left' ? -width : width,
                    ],
                  }),
                }
              : {
                  translateY: exitProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [
                      0,
                      exitGestureDirection === 'down' ? height : -height,
                    ],
                  }),
                },
          ],
        },
      ]}
      behavior={
        Platform.OS === 'ios' && selected === 'files' ? 'padding' : undefined
      }
    >
      <View
        testID="floor-content"
        style={[
          s.content,
          !v6 && !xun && selected !== null && s.selectedContent,
          (v6 || xun) && s.contentV6,
          selected !== null && selectedContentThemeStyle,
        ]}
      >
        <Animated.View
          style={[
            s.screen,
            {
              opacity: panelEntrance,
              transform: [
                {
                  translateY: panelEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            },
          ]}
        >
          {visited.includes('albums') ? (
            <View
              style={[s.screen, selected !== 'albums' && s.hidden]}
              pointerEvents={selected === 'albums' ? 'auto' : 'none'}
              accessibilityElementsHidden={selected !== 'albums'}
              importantForAccessibility={
                selected === 'albums' ? 'auto' : 'no-hide-descendants'
              }
            >
              <SecondFloorAlbums
                header={selected === 'albums' ? pageHeader : null}
                palette={panelPalette}
                language={language}
                session={session}
                uploadPreference={albumUploadPreference}
                buttonScale={secondFloorButtonScale}
                onBusyChange={onBusyChange}
                scrollProps={pageScrollProps?.albums}
              />
            </View>
          ) : null}
          {selected === null && xun ? (
            <SecondFloorScrollView
              {...pageScrollProps?.landing}
              testID="floor-landing-scroll"
              style={s.screen}
              contentContainerStyle={s.landingScroller}
              onLayout={event => {
                pageScrollProps?.landing?.onLayout?.(event);
                setLandingViewportHeight(event.nativeEvent.layout.height);
              }}
              showsVerticalScrollIndicator={false}
            >
              {pageHeader}
              <View
                style={[
                  s.landing,
                  { minHeight: Math.max(300, landingViewportHeight * 0.6) },
                ]}
                accessibilityRole="summary"
              >
                <View style={s.landingOrb}>
                  <Svg
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                    viewBox="0 0 90 90"
                  >
                    <Defs>
                      <RadialGradient
                        id="secondFloorOrb"
                        cx="32%"
                        cy="27%"
                        rx="76%"
                        ry="76%"
                      >
                        <Stop offset="0" stopColor="#cafbf6" />
                        <Stop offset="0.35" stopColor="#64cbd5" />
                        <Stop offset="0.68" stopColor="#404e83" />
                        <Stop offset="1" stopColor="#171b31" />
                      </RadialGradient>
                    </Defs>
                    <Rect
                      fill="url(#secondFloorOrb)"
                      height="90"
                      rx="31.5"
                      width="90"
                    />
                  </Svg>
                  <Text accessibilityElementsHidden style={s.landingSymbol}>
                    {/* Keep the orb mark monochrome like the V15 prototype. */}
                    ✳︎
                  </Text>
                </View>
                <Text style={s.landingTitle}>
                  {textFor(
                    language,
                    '你的生活，有序安放。',
                    'A PLACE FOR YOUR LIFE.',
                  )}
                </Text>
                <Text style={s.landingCopy}>
                  {textFor(
                    language,
                    '记忆、关系与资产\n都在这片属于你的空间',
                    'Memories, relationships, and assets\nshare this space with you.',
                  )}
                </Text>
                <Text style={s.landingHint}>
                  {textFor(
                    language,
                    '选择下方功能，开始探索',
                    'Choose a tool below to explore',
                  )}
                </Text>
              </View>
            </SecondFloorScrollView>
          ) : null}
          {visited.includes('files') ? (
            <View
              style={[s.screen, selected !== 'files' && s.hidden]}
              pointerEvents={selected === 'files' ? 'auto' : 'none'}
              accessibilityElementsHidden={selected !== 'files'}
              importantForAccessibility={
                selected === 'files' ? 'auto' : 'no-hide-descendants'
              }
            >
              <SecondFloorFiles
                header={selected === 'files' ? pageHeader : null}
                palette={panelPalette}
                language={language}
                session={session}
                uploadPreference={fileUploadPreference}
                buttonScale={secondFloorButtonScale}
                active={active && selected === 'files'}
                onBusyChange={onBusyChange}
                onOpenFileAgent={onOpenFileAgent}
                scrollProps={pageScrollProps?.files}
              />
            </View>
          ) : null}
          {selected === 'relationships' ? (
            <SecondFloorRelationships
              header={selected === 'relationships' ? pageHeader : null}
              palette={panelPalette}
              language={language}
              session={session}
              onOpenFriendThread={onOpenFriendThread}
              onOpenProfile={onOpenProfile}
              scrollProps={pageScrollProps?.relationships}
            />
          ) : null}
          {selected === 'assets' ? (
            <SecondFloorAssets
              header={selected === 'assets' ? pageHeader : null}
              palette={panelPalette}
              language={language}
              miaoPoints={session.profile.miaoPoints}
              onLoadEntries={session.listMiaoPointLedger}
              scrollProps={pageScrollProps?.assets}
            />
          ) : null}
          {selected === 'information' ? (
            <SecondFloorInformation
              header={selected === 'information' ? pageHeader : null}
              palette={panelPalette}
              language={language}
              notices={session.notices}
              unreadCount={session.unreadNoticeCount}
              onOpenNotices={onOpenNotices}
              scrollProps={pageScrollProps?.information}
            />
          ) : null}
          {selected === 'permissions' ? (
            <SecondFloorPermissions
              header={selected === 'permissions' ? pageHeader : null}
              palette={panelPalette}
              language={language}
              onOpenSettings={onOpenSettings}
              scrollProps={pageScrollProps?.permissions}
            />
          ) : null}
          {visited.includes('publish') ? (
            <View
              style={[s.screen, selected !== 'publish' && s.hidden]}
              pointerEvents={selected === 'publish' ? 'auto' : 'none'}
              accessibilityElementsHidden={selected !== 'publish'}
              importantForAccessibility={
                selected === 'publish' ? 'auto' : 'no-hide-descendants'
              }
            >
              <SecondFloorPublish
                header={selected === 'publish' ? pageHeader : null}
                palette={panelPalette}
                language={language}
                session={session}
                onOpenPostComposer={onOpenPostComposer}
                onBusyChange={onBusyChange}
                scrollProps={pageScrollProps?.publish}
              />
            </View>
          ) : null}
          {visited.includes('settings') ? (
            <View
              style={[s.screen, selected !== 'settings' && s.hidden]}
              pointerEvents={selected === 'settings' ? 'auto' : 'none'}
              accessibilityElementsHidden={selected !== 'settings'}
              importantForAccessibility={
                selected === 'settings' ? 'auto' : 'no-hide-descendants'
              }
            >
              <SecondFloorSettings
                header={selected === 'settings' ? pageHeader : null}
                palette={panelPalette}
                language={language}
                session={session}
                onOpenDeleteAccount={onOpenDeleteAccount}
                scrollProps={pageScrollProps?.settings}
              />
            </View>
          ) : null}
        </Animated.View>
      </View>
      <View
        style={v6 ? s.toolsViewportV6 : xun ? s.toolsViewportXun : undefined}
        onLayout={event => {
          const measured = event.nativeEvent.layout.width;
          if (measured > 48) setToolsWidth(measured);
        }}
        testID="floor-tools-viewport"
      >
        <Animated.ScrollView
          ref={toolListRef}
          testID="floor-tools"
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={largeToolLabels}
          contentContainerStyle={[
            s.tools,
            (v6 || xun) && s.toolsV6,
            { gap: toolGap },
          ]}
          decelerationRate="fast"
          snapToInterval={xun && !largeToolLabels ? undefined : toolStep}
          snapToOffsets={
            xun && !largeToolLabels ? [0, trailingToolOffset] : undefined
          }
          snapToAlignment="start"
          bounces={false}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: toolScroll } } }],
            { useNativeDriver: true },
          )}
        >
          {visibleTools.map(({ key, label, icon: Icon, symbol }, index) => (
            <Animated.View
              key={key}
              style={{
                width: toolWidth,
                transform: [
                  {
                    scale: toolScroll.interpolate({
                      inputRange: [
                        (index - 5) * toolStep,
                        (index - 4) * toolStep,
                        index * toolStep,
                        (index + 1) * toolStep,
                      ],
                      outputRange: xun ? [1, 1, 1, 1] : [0.92, 1, 1, 0.92],
                      extrapolate: 'clamp',
                    }),
                  },
                ],
              }}
            >
              <Pressable
                testID={`floor-tool-${key}`}
                accessibilityRole="tab"
                accessibilityState={{
                  selected: selected === key,
                  disabled: busy || !active,
                }}
                accessibilityLabel={textFor(language, label[0], label[1])}
                disabled={busy || !active}
                onPress={() => selectTool(key)}
                style={[
                  s.tool,
                  xun && s.toolXun,
                  largeToolLabels && s.toolLargeLabels,
                  busy && selected !== key && s.disabled,
                  toolThemeStyle(key),
                  session.uiPreferences && {
                    borderRadius:
                      session.uiPreferences.surfaces.secondFloor.buttonRadius,
                  },
                ]}
              >
                {xun && symbol ? (
                  <Text
                    allowFontScaling={false}
                    accessibilityElementsHidden
                    style={[
                      s.toolSymbol,
                      selected === key
                        ? s.toolSymbolSelected
                        : s.toolSymbolIdle,
                    ]}
                  >
                    {symbol}
                  </Text>
                ) : (
                  <Icon
                    size={xun ? 19 : 22}
                    color={
                      selected === key
                        ? v6
                          ? '#093337'
                          : xun
                          ? '#073b3d'
                          : colors.surface
                        : colors.secondaryText
                    }
                  />
                )}
                <Text
                  numberOfLines={largeToolLabels ? undefined : 2}
                  style={[
                    s.toolLabel,
                    xun && s.toolLabelXun,
                    {
                      color:
                        selected === key
                          ? v6
                            ? '#093337'
                            : xun
                            ? '#073b3d'
                            : colors.surface
                          : colors.secondaryText,
                      fontSize: toolLabelSize,
                    },
                  ]}
                >
                  {textFor(language, label[0], label[1])}
                </Text>
              </Pressable>
            </Animated.View>
          ))}
        </Animated.ScrollView>
      </View>
      <View {...responder.panHandlers} testID="floor-return-swipe-area">
        <Pressable
          testID="floor-return-gesture"
          accessible
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !active, busy }}
          accessibilityLabel={textFor(
            language,
            '返回对话',
            'Back to conversations',
          )}
          accessibilityHint={textFor(
            language,
            busy
              ? '正在保存，完成后可返回对话'
              : exitGesture.enabled
              ? {
                  up: '向上滑动返回',
                  down: '向下滑动返回',
                  left: '向左滑动返回',
                  right: '向右滑动返回',
                }[exitGestureDirection]
              : '轻点返回对话',
            busy
              ? 'Saving. Return after it completes.'
              : exitGesture.enabled
              ? `Swipe ${exitGestureDirection} to return`
              : 'Tap to return to conversations',
          )}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={event => {
            if (event.nativeEvent.actionName === 'activate') closeFloor();
          }}
          onTouchStart={event => {
            const { touches } = event.nativeEvent;
            const touch = touches[0];
            const valid =
              touches.length === 1 &&
              Number.isFinite(touch?.pageX) &&
              Number.isFinite(touch?.pageY);
            returnTapCancelled.current = !valid;
            returnTouchStart.current = valid
              ? { x: touch.pageX, y: touch.pageY }
              : null;
          }}
          onTouchMove={trackReturnTapMovement}
          onTouchEnd={event => trackReturnTapMovement(event, true)}
          onTouchCancel={() => {
            returnTouchStart.current = null;
            returnTapCancelled.current = true;
          }}
          // Pressability can retain a press after a small drag. Only a still
          // touch may use tap-to-return; movement uses the swipe thresholds.
          onPress={xun ? closeFromReturnTap : undefined}
          onAccessibilityTap={closeFloor}
          onAccessibilityEscape={closeFloor}
          style={[s.return, xun && s.returnXun]}
        >
          {!xun ? (
            <View
              style={[s.handle, { backgroundColor: colors.secondaryText }]}
            />
          ) : null}
          {xun ? (
            <Text style={s.returnText}>
              {textFor(
                language,
                exitReady
                  ? '松开返回讯'
                  : exitGesture.enabled
                  ? {
                      up: '⌃  上滑返回讯',
                      down: '⌄  下滑返回讯',
                      left: '‹  左滑返回讯',
                      right: '›  右滑返回讯',
                    }[exitGestureDirection]
                  : '返回讯',
                exitReady
                  ? 'Release to return'
                  : exitGesture.enabled
                  ? `Swipe ${exitGestureDirection} to return`
                  : 'Back to conversations',
              )}
            </Text>
          ) : null}
        </Pressable>
      </View>
    </AnimatedKeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  floorHeaderXun: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  floorHeaderBack: {
    minWidth: 44,
    minHeight: 44,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#e6edf3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floorHeaderRightLayout: { flexDirection: 'row-reverse' },
  floorHeaderTitle: { fontSize: 17, fontWeight: '700' },
  floorHeaderSpacer: { width: 34, height: 34 },
  hidden: { display: 'none' },
  landingScroller: { paddingTop: 8, paddingHorizontal: 17 },
  landing: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 12,
  },
  landingOrb: {
    alignItems: 'center',
    borderRadius: 32,
    height: 90,
    justifyContent: 'center',
    shadowColor: '#00c7cb',
    shadowOffset: { height: 0, width: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    transform: [{ rotate: '-8deg' }],
    width: 90,
  },
  landingTitle: {
    color: '#294458',
    fontSize: 23,
    lineHeight: 32,
    fontWeight: '700',
    marginTop: 30,
    textAlign: 'center',
  },
  landingSymbol: {
    alignSelf: 'center',
    color: '#152839',
    fontSize: 34,
    fontWeight: '400',
    lineHeight: 40,
  },
  landingCopy: {
    color: '#7c8598',
    fontSize: 13,
    lineHeight: 22,
    marginTop: 31,
    textAlign: 'center',
  },
  landingHint: {
    color: '#7c8598',
    fontSize: 11,
    lineHeight: 19,
    marginTop: 13,
    textAlign: 'center',
  },
  selectedContent: { borderWidth: 1 },
  contentV6: {
    marginHorizontal: 0,
    marginTop: 0,
    borderRadius: 0,
  },
  disabled: { opacity: 0.45 },
  content: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 12,
  },
  tools: { paddingHorizontal: 12, paddingVertical: 7, gap: 6 },
  toolsViewportV6: {
    marginHorizontal: 13,
    borderRadius: 17,
    backgroundColor: '#242a3a',
  },
  toolsViewportXun: {
    marginHorizontal: 13,
    borderRadius: 17,
    backgroundColor: '#e5ecf3',
    shadowColor: '#25394d',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.055,
    shadowRadius: 13,
    elevation: 1,
  },
  toolsV6: { paddingHorizontal: 6, paddingVertical: 6, gap: 3 },
  toolLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  toolLabelXun: { fontSize: 10, fontWeight: '400' },
  toolSymbol: { fontSize: 19, lineHeight: 22, fontWeight: '400' },
  toolSymbolSelected: { color: '#073b3d' },
  toolSymbolIdle: { color: '#718295' },
  tool: {
    width: '100%',
    minHeight: 72,
    padding: 6,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  toolXun: { gap: 7, height: 67, minHeight: 67, paddingVertical: 10 },
  toolLargeLabels: { height: 'auto' },
  return: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnXun: { height: 40 },
  handle: { width: 32, height: 4, borderRadius: 2, opacity: 0.5 },
  returnText: { color: '#6a7f92', fontSize: 11, marginTop: 3 },
});
