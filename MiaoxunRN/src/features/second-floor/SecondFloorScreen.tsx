import { bottomBarTokens, spaces } from '../../shared/theme/tokens';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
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
import { GestureDetector } from 'react-native-gesture-handler';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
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
import { useTheme } from '../../shared/theme/ThemeProvider';
import { textFor } from '../../shared/i18n';
import type { Language } from '../../models/language';
import type { useMiaoxunSession } from '../session';
import { secondFloorTheme } from './secondFloorTheme';
import {
  secondFloorGestureMinimum,
  secondFloorSettleDuration,
} from '../../shared/gestures/secondFloorGesture';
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
import type { SecondFloorPageScrollProps } from './secondFloorScroll';
import {
  useSecondFloorExitGesture,
  useSecondFloorExitTouchObserver,
  type SecondFloorExitDirection,
  type SecondFloorExitMotion,
} from './useSecondFloorExitGesture';
import {
  componentUIPreference,
  gestureUIPreference,
  isUIModuleVisible,
  uiButtonSlot,
  uiFontSize,
  uiRowGap,
  orderedUIModules,
} from '../ui';

const AnimatedKeyboardAvoidingView =
  Animated.createAnimatedComponent(KeyboardAvoidingView);
const returnTapMovementTolerance = 4;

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
  hasFloatingBar = false,
  onNavigationBusyChange,
  active = true,
  progress: sharedProgress,
  viewport,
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
  hasFloatingBar?: boolean;
  onNavigationBusyChange?: (busy: boolean) => void;
  active?: boolean;
  progress?: SharedValue<number>;
  viewport?: { width: number; height: number };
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
  const floorWidth = viewport?.width || width;
  const floorHeight = viewport?.height || height;
  const { scheme, appearance } = useTheme();
  const theme = useMemo(
    () => secondFloorTheme(scheme, appearance),
    [scheme, appearance],
  );
  const { colors, v6, xun } = theme;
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
  const toolScroll = useSharedValue(0);
  const onToolScroll = useAnimatedScrollHandler(event => {
    toolScroll.value = event.contentOffset.x;
  });
  // V15 opens on the personal-space landing state; legacy themes retain the
  // existing direct-to-albums behavior.
  const [selected, setSelected] = useState<SecondFloorTool | null>(
    xun ? null : 'albums',
  );
  const [exitReady, setExitReady] = useState(false);
  const closing = useRef(false);
  const closingOnUI = useSharedValue(false);
  const exitTransition = useRef(0);
  const localProgress = useSharedValue(1);
  const progress = sharedProgress ?? localProgress;
  const motionDirection =
    useSharedValue<SecondFloorExitDirection>(exitGestureDirection);
  const returnTouchStart = useRef<{ x: number; y: number } | null>(null);
  const returnTapCancelled = useRef(false);
  const pending = useRef(false);
  const exitActive = useRef(active);
  exitActive.current = active;
  const hasBeenActive = useRef(active);
  const closeLatest = useRef(onClose);
  closeLatest.current = onClose;
  // Prototype `.xun-floor-panel` runs `xun-floor-panel-in .24s
  // cubic-bezier(.2,.8,.2,1)` — `opacity 0 → 1` with `translateY(12px) → 0`.
  const panelEntrance = useSharedValue(1);
  const reduceMotion = useReduceMotion();
  const exitMotion = useMemo<SecondFloorExitMotion>(
    () => ({
      direction: exitGestureDirection,
      extent:
        exitGestureDirection === 'left' || exitGestureDirection === 'right'
          ? floorWidth
          : floorHeight,
      duration: exitGesture.animationMs,
      reduceMotion,
    }),
    [
      exitGesture.animationMs,
      exitGestureDirection,
      floorHeight,
      floorWidth,
      reduceMotion,
    ],
  );
  const exitStyle = useAnimatedStyle(() => {
    const departure = active ? 1 - progress.value : 0;
    const direction = motionDirection.value;
    const fraction =
      direction === 'left' || direction === 'up' ? -departure : departure;
    return {
      transform: [
        direction === 'left' || direction === 'right'
          ? { translateX: fraction * floorWidth }
          : { translateY: fraction * floorHeight },
      ],
    };
  });
  useEffect(() => {
    cancelAnimation(panelEntrance);
    if (selected === null || reduceMotion) {
      panelEntrance.value = 1;
      return;
    }
    panelEntrance.value = 0;
    panelEntrance.value = withTiming(1, {
      duration: exitGesture.animationMs,
      easing: Easing.bezier(...entranceCurve),
      reduceMotion: ReduceMotion.Never,
    });
    return () => cancelAnimation(panelEntrance);
  }, [exitGesture.animationMs, selected, panelEntrance, reduceMotion]);
  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelEntrance.value,
    transform: [
      { translateY: interpolate(panelEntrance.value, [0, 1], [12, 0]) },
    ],
  }));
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
  const panelTheme = useMemo(
    () => ({
      ...theme,
      colors: {
        ...colors,
        background: v6 || xun ? colors.background : colors.surface,
        input: v6 ? colors.input : colors.surface,
      },
    }),
    [theme, colors, v6, xun],
  );
  const selectedContentThemeStyle = useMemo(
    () => ({
      backgroundColor: panelTheme.colors.background,
      borderColor: v6 || xun ? 'transparent' : colors.border,
    }),
    [colors.border, panelTheme.colors.background, v6, xun],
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
  const onBusyChange = useCallback(
    (value: boolean) => {
      pending.current = value;
      setBusy(value);
      onNavigationBusyChange?.(value);
    },
    [onNavigationBusyChange],
  );
  const completeExit = useCallback(
    (transition: number, finished: boolean) => {
      if (exitTransition.current !== transition || !exitActive.current) return;
      exitTransition.current += 1;
      if (finished) {
        // Keep the departed floor offscreen until the parent removes it.
        closeLatest.current();
        return;
      }
      closing.current = false;
      scheduleOnUI(() => {
        'worklet';
        closingOnUI.value = false;
        progress.value = 1;
      });
    },
    [closingOnUI, progress],
  );
  const startExit = useCallback(
    (motion: SecondFloorExitMotion) => {
      if (!exitActive.current || pending.current || closing.current)
        return false;
      setExitReady(false);
      Keyboard.dismiss();
      closing.current = true;
      if (motion.reduceMotion) {
        closing.current = false;
        closeLatest.current();
        return true;
      }
      const transition = ++exitTransition.current;
      scheduleOnUI(() => {
        'worklet';
        closingOnUI.value = true;
        motionDirection.value = motion.direction;
        cancelAnimation(progress);
        progress.value = withTiming(
          0,
          {
            duration: secondFloorSettleDuration(
              motion.duration,
              progress.value,
            ),
            easing: Easing.bezier(0.33, 0.66, 0.66, 1),
            reduceMotion: ReduceMotion.Never,
          },
          finished => {
            scheduleOnRN(completeExit, transition, finished === true);
          },
        );
      });
      return true;
    },
    [closingOnUI, completeExit, motionDirection, progress],
  );
  const closeFloor = useCallback(
    () => startExit(exitMotion),
    [exitMotion, startExit],
  );
  const closeBySwipe = (motion: SecondFloorExitMotion) => {
    const accepted = startExit(motion);
    if (accepted) triggerHaptic('hover');
    return accepted;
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
  useLayoutEffect(() => {
    if (active) {
      hasBeenActive.current = true;
      return;
    }
    setExitReady(false);
    closing.current = false;
    exitTransition.current += 1;
    // The shared value also drives the parent's passive entrance preview.
    // Reset only a floor that has already become interactive.
    if (!sharedProgress || hasBeenActive.current) {
      scheduleOnUI(() => {
        'worklet';
        closingOnUI.value = false;
        cancelAnimation(progress);
        progress.value = 1;
      });
    }
  }, [active, closingOnUI, progress, sharedProgress]);
  useLayoutEffect(
    () => () => {
      exitTransition.current += 1;
    },
    [],
  );
  const swipeEnabled = active && !busy && exitGesture.enabled;
  const { touchObserver, pointerGeneration } =
    useSecondFloorExitTouchObserver(swipeEnabled);
  useEffect(() => setExitReady(false), [selected, swipeEnabled]);
  const gestureOptions = {
    enabled: swipeEnabled,
    motion: exitMotion,
    distance: exitGestureDistance,
    progress,
    motionDirection,
    closing: closingOnUI,
    touchObserver,
    pointerGeneration,
    onReady: setExitReady,
    onCommit: closeBySwipe,
  };
  const { gesture: returnGesture } = useSecondFloorExitGesture(
    'second-floor-return-pan',
    {
      ...gestureOptions,
      onAcquire: () => {
        returnTapCancelled.current = true;
      },
    },
  );
  const pageScroll = (
    source: SecondFloorTool | null,
  ): SecondFloorPageScrollProps | undefined =>
    xun && (source === null || swipeReturnTools.has(source))
      ? {
          floorExit: {
            ...gestureOptions,
            enabled:
              gestureOptions.enabled &&
              exitGestureDirection === 'up' &&
              selected === source,
            distance: contentExitDistance,
          },
        }
      : undefined;
  const selectTool = (key: SecondFloorTool) => {
    if (!active || pending.current || closing.current) return;
    setExitReady(false);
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
  const floor = (
    <AnimatedKeyboardAvoidingView
      testID="second-floor"
      keyboardVerticalOffset={insets.top}
      style={[
        s.screen,
        {
          backgroundColor: colors.background,
          paddingBottom:
            insets.bottom +
            (hasFloatingBar
              ? bottomBarTokens.capsuleHeight + spaces.space12
              : 0),
        },
        exitStyle,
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
        <Animated.View style={[s.screen, panelStyle]}>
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
                theme={panelTheme}
                language={language}
                session={session}
                uploadPreference={albumUploadPreference}
                buttonScale={secondFloorButtonScale}
                onBusyChange={onBusyChange}
                scrollProps={pageScroll('albums')}
              />
            </View>
          ) : null}
          {selected === null && xun ? (
            <SecondFloorScrollView
              {...pageScroll(null)}
              testID="floor-landing-scroll"
              style={s.screen}
              contentContainerStyle={s.landingScroller}
              onLayout={event => {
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
                theme={panelTheme}
                language={language}
                session={session}
                uploadPreference={fileUploadPreference}
                buttonScale={secondFloorButtonScale}
                active={active && selected === 'files'}
                onBusyChange={onBusyChange}
                onOpenFileAgent={onOpenFileAgent}
                scrollProps={pageScroll('files')}
              />
            </View>
          ) : null}
          {selected === 'relationships' ? (
            <SecondFloorRelationships
              header={selected === 'relationships' ? pageHeader : null}
              theme={panelTheme}
              language={language}
              session={session}
              onOpenFriendThread={onOpenFriendThread}
              onOpenProfile={onOpenProfile}
              scrollProps={pageScroll('relationships')}
            />
          ) : null}
          {selected === 'assets' ? (
            <SecondFloorAssets
              header={selected === 'assets' ? pageHeader : null}
              theme={panelTheme}
              language={language}
              miaoPoints={session.profile.miaoPoints}
              onLoadEntries={session.listMiaoPointLedger}
              scrollProps={pageScroll('assets')}
            />
          ) : null}
          {selected === 'information' ? (
            <SecondFloorInformation
              header={selected === 'information' ? pageHeader : null}
              theme={panelTheme}
              language={language}
              notices={session.notices}
              unreadCount={session.unreadNoticeCount}
              onOpenNotices={onOpenNotices}
              scrollProps={pageScroll('information')}
            />
          ) : null}
          {selected === 'permissions' ? (
            <SecondFloorPermissions
              header={selected === 'permissions' ? pageHeader : null}
              theme={panelTheme}
              language={language}
              onOpenSettings={onOpenSettings}
              scrollProps={pageScroll('permissions')}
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
                theme={panelTheme}
                language={language}
                session={session}
                onOpenPostComposer={onOpenPostComposer}
                onBusyChange={onBusyChange}
                scrollProps={pageScroll('publish')}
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
                theme={panelTheme}
                language={language}
                session={session}
                onOpenDeleteAccount={onOpenDeleteAccount}
                scrollProps={pageScroll('settings')}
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
          onScroll={onToolScroll}
        >
          {visibleTools.map(({ key, label, icon: Icon, symbol }, index) => (
            <FloorToolMotion
              key={key}
              scroll={toolScroll}
              index={index}
              width={toolWidth}
              step={toolStep}
              scale={!xun}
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
            </FloorToolMotion>
          ))}
        </Animated.ScrollView>
      </View>
      <GestureDetector gesture={returnGesture}>
        <View testID="floor-return-swipe-area">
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
      </GestureDetector>
    </AnimatedKeyboardAvoidingView>
  );
  return <GestureDetector gesture={touchObserver}>{floor}</GestureDetector>;
}

function FloorToolMotion({
  children,
  scroll,
  index,
  width,
  step,
  scale,
}: {
  children: React.ReactNode;
  scroll: SharedValue<number>;
  index: number;
  width: number;
  step: number;
  scale: boolean;
}) {
  const motion = useAnimatedStyle(() => ({
    transform: [
      {
        scale: scale
          ? interpolate(
              scroll.value,
              [
                (index - 5) * step,
                (index - 4) * step,
                index * step,
                (index + 1) * step,
              ],
              [0.92, 1, 1, 0.92],
              Extrapolation.CLAMP,
            )
          : 1,
      },
    ],
  }));
  return <Animated.View style={[{ width }, motion]}>{children}</Animated.View>;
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
