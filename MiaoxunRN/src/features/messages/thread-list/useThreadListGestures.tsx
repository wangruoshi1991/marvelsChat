import React, {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
} from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  Text,
  type ScrollViewProps,
} from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  type NativeGesture,
  useManualGesture,
  useNativeGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Reanimated, {
  type SharedValue,
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
} from 'react-native-reanimated';
import { ChevronDown } from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { secondFloorGestureMinimum } from '../../../shared/gestures/secondFloorGesture';
import { useReduceMotion } from '../../../shared/useReduceMotion';
import { useAIAssist } from '../../assist';
import { useSecondFloorEntranceGesture } from '../../second-floor';
import { gestureUIPreference } from '../../ui';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadListScreenProps } from './threadListTypes';
import type { ThreadListState } from './useThreadListState';

export type ListTouchState = { generation: number; blocked: boolean };

export function useThreadListGestures(
  {
    uiPreferences,
    messageActionsOpen = false,
    selectedMessageTab,
    onOpenSecondFloor,
    onSecondFloorPreviewChange,
    secondFloorProgress,
    secondFloorViewport,
  }: ThreadListScreenProps,
  { active, scope, revealedThread, sheet }: ThreadListState,
  { width, height }: { width: number; height: number },
) {
  const assist = useAIAssist();
  const reduceMotion = useReduceMotion();
  const listTouches = useSharedValue<ListTouchState>({
    generation: 0,
    blocked: false,
  });
  const swipeOwner = useSharedValue<string | null>(null);
  // A row's native recognizer can only see fingers that land on that row.
  // Observe the surface without taking the gesture away from its children.
  const touchObserver = useManualGesture({
    testID: 'conversation-list-touches',
    enabled: active && selectedMessageTab === 'chat',
    cancelsJSResponder: false,
    cancelsTouchesInView: false,
    shouldCancelWhenOutside: false,
    onTouchesDown: event => {
      'worklet';
      if (event.numberOfTouches > 1 && !listTouches.value.blocked) {
        listTouches.value = {
          generation: listTouches.value.generation + 1,
          blocked: true,
        };
      }
    },
    onTouchesUp: event => {
      'worklet';
      if (event.numberOfTouches !== 0) return;
      if (listTouches.value.blocked)
        listTouches.value = { ...listTouches.value, blocked: false };
      GestureStateManager.fail(event.handlerTag);
    },
    onTouchesCancel: () => {
      'worklet';
      listTouches.value = {
        generation: listTouches.value.generation + 1,
        blocked: false,
      };
    },
    onFinalize: () => {
      'worklet';
      if (listTouches.value.blocked)
        listTouches.value = { ...listTouches.value, blocked: false };
    },
  });

  const pullGesture = gestureUIPreference(
    uiPreferences,
    'messages.pullToSecondFloor',
  );
  const entranceDirection =
    pullGesture.direction === 'down' || pullGesture.direction === 'right'
      ? pullGesture.direction
      : null;
  const supportedEntranceGesture = pullGesture.enabled && entranceDirection;
  const horizontalPull = entranceDirection === 'right';
  const entranceDistance = Math.max(
    secondFloorGestureMinimum.enter,
    pullGesture.distance,
  );
  const entranceEnabled =
    Boolean(supportedEntranceGesture) &&
    active &&
    Boolean(onOpenSecondFloor) &&
    !messageActionsOpen &&
    !assist.isActive &&
    !sheet &&
    !revealedThread &&
    selectedMessageTab === 'chat';

  const scrollOffset = useSharedValue(0);
  const recyclerOffset = useSharedValue(0);
  const onAtTopChange = useCallback(
    (atTop: boolean) => {
      // The second-floor gesture only needs the boundary, not every pixel.
      const offset = atTop ? 0 : Number.POSITIVE_INFINITY;
      scrollOffset.value = offset;
      recyclerOffset.value = offset;
    },
    [recyclerOffset, scrollOffset],
  );
  const localProgress = useSharedValue(0);
  const progress = secondFloorProgress ?? localProgress;
  const scrollGesture = useNativeGesture();
  const onListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      recyclerOffset.value = event.nativeEvent.contentOffset.y;
    },
    [recyclerOffset],
  );
  const renderScroll = useCallback(
    (props: ScrollViewProps) => (
      <ThreadListScrollView
        {...props}
        gesture={scrollGesture}
        scrollOffset={scrollOffset}
        recyclerOffset={recyclerOffset}
      />
    ),
    [recyclerOffset, scrollGesture, scrollOffset],
  );
  const { pan, shifted, cue, pullStatus, openFromControl } =
    useSecondFloorEntranceGesture({
      active,
      enabled: entranceEnabled,
      scope,
      direction: entranceDirection,
      distance: entranceDistance,
      duration: pullGesture.animationMs,
      extent: Math.max(
        1,
        horizontalPull
          ? secondFloorViewport?.width || width
          : secondFloorViewport?.height || height,
      ),
      reduceMotion,
      progress,
      scrollOffset,
      recyclerOffset,
      scrollGesture,
      touchObserver,
      onOpen: onOpenSecondFloor,
      onPreview: onSecondFloorPreviewChange,
    });
  const pageGesture = useSimultaneousGestures(touchObserver, pan);

  return {
    reduceMotion,
    listTouches,
    swipeOwner,
    touchObserver,
    pageGesture,
    scrollGesture,
    onAtTopChange,
    renderScroll,
    onListScroll,
    shifted,
    cue,
    pullStatus,
    horizontalPull,
    supportedEntranceGesture,
    openFromControl,
  };
}

export type ThreadListGestures = ReturnType<typeof useThreadListGestures>;

const ThreadListScrollView = React.forwardRef<
  ScrollView,
  ScrollViewProps & {
    gesture: NativeGesture;
    scrollOffset: SharedValue<number>;
    recyclerOffset: SharedValue<number>;
  }
>(function ThreadListNativeScrollView(
  { gesture, scrollOffset, recyclerOffset, ...props },
  ref,
) {
  const nativeScroll = useAnimatedRef<ScrollView>();
  // FlashList consumes native scroll events for its recycler. Observe the same
  // view directly so the second-floor pan reads the offset on the UI thread.
  useScrollOffset(nativeScroll, scrollOffset);
  useImperativeHandle(ref, () => nativeScroll.current!, [nativeScroll]);
  useLayoutEffect(() => {
    scrollOffset.value = 0;
    recyclerOffset.value = 0;
  }, [recyclerOffset, scrollOffset]);
  return (
    <GestureDetector gesture={gesture}>
      <ScrollView
        {...props}
        ref={nativeScroll}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
      />
    </GestureDetector>
  );
});

export function ThreadListPullCue({
  gestures: { pullStatus, horizontalPull, cue },
  colors,
  language,
}: {
  gestures: ThreadListGestures;
  colors: ThemeColors;
  language: ThreadListScreenProps['language'];
}) {
  if (!pullStatus) return null;
  return (
    <Reanimated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        s.pullCue,
        horizontalPull && s.pullCueLeft,
        { backgroundColor: colors.surface },
        cue,
      ]}
    >
      <ChevronDown
        color={pullStatus === 'ready' ? colors.text : colors.secondaryText}
        size={14}
        style={horizontalPull ? s.pullCueArrowRight : undefined}
      />
      {!horizontalPull ? (
        <Text
          maxFontSizeMultiplier={1.2}
          style={[s.pullCueLabel, { color: colors.text }]}
        >
          {pullStatus === 'ready'
            ? textFor(language, '松开进入二楼', 'Release to open second floor')
            : textFor(language, '下拉进入二楼', 'Pull to open second floor')}
        </Text>
      ) : null}
    </Reanimated.View>
  );
}
