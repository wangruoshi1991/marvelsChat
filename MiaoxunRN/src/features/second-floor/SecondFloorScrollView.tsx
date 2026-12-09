import React from 'react';
import { Platform, ScrollView } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  useNativeGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import type { SecondFloorPageScrollProps } from './secondFloorScroll';
import { useSecondFloorExitGesture } from './useSecondFloorExitGesture';
import type { MediaViewport } from '../station/useMediaViewport';

type ScrollProps = React.ComponentProps<typeof ScrollView> & {
  mediaViewport?: MediaViewport;
};

const scrollEndTolerance = 3;

function FloorScrollWithExit({
  floorExit,
  mediaViewport,
  onLayout,
  onContentSizeChange,
  ...props
}: ScrollProps & Required<SecondFloorPageScrollProps>) {
  const localOffset = useSharedValue(0);
  const localViewportHeight = useSharedValue(0);
  const offset = mediaViewport?.offset ?? localOffset;
  const viewportHeight = mediaViewport?.height ?? localViewportHeight;
  const contentHeight = useSharedValue(0);
  // Android previously consulted canScrollVertically; iOS used a 3pt tolerance.
  const tolerance = Platform.OS === 'android' ? 0 : scrollEndTolerance;
  const readBottom = () => {
    'worklet';
    if (contentHeight.value <= 0 || viewportHeight.value <= 0) return null;
    return (
      offset.value >= contentHeight.value - viewportHeight.value - tolerance
    );
  };
  const { gesture, isCurrentActivation, latchFirstBottom } =
    useSecondFloorExitGesture(
      'second-floor-content-return-pan',
      floorExit,
      readBottom,
    );
  const native = useNativeGesture({
    simultaneousWith: floorExit.touchObserver,
    // An upward bottom-edge swipe moves the floor itself. Let that gesture
    // resolve first so the scroll view cannot bounce during the same motion.
    requireToFail: gesture,
  });
  const competing = useCompetingGestures(gesture, native);
  const updateMetrics = (event: {
    contentOffset: { y: number };
    contentSize: { height: number };
    layoutMeasurement: { height: number };
  }) => {
    'worklet';
    if (!isCurrentActivation()) return;
    offset.value = Math.max(0, event.contentOffset.y);
    if (event.contentSize.height > 0)
      contentHeight.value = event.contentSize.height;
    if (event.layoutMeasurement.height > 0)
      viewportHeight.value = event.layoutMeasurement.height;
  };
  const scroll = useAnimatedScrollHandler({
    onScroll: updateMetrics,
    onBeginDrag: event => {
      updateMetrics(event);
      latchFirstBottom();
    },
  });
  return (
    <GestureDetector gesture={competing}>
      <Animated.ScrollView
        {...props}
        alwaysBounceVertical={
          props.alwaysBounceVertical ?? Platform.OS === 'ios'
        }
        onLayout={event => {
          const height = event.nativeEvent.layout.height;
          if (height > 0) viewportHeight.value = height;
          onLayout?.(event);
        }}
        onContentSizeChange={(width, height) => {
          contentHeight.value = height;
          onContentSizeChange?.(width, height);
        }}
        onScroll={scroll}
        scrollEventThrottle={16}
      />
    </GestureDetector>
  );
}

export function SecondFloorScrollView({
  floorExit,
  mediaViewport,
  ...props
}: ScrollProps & SecondFloorPageScrollProps) {
  return floorExit ? (
    <FloorScrollWithExit
      {...props}
      floorExit={floorExit}
      mediaViewport={mediaViewport}
    />
  ) : mediaViewport ? (
    <ScrollView
      {...props}
      onLayout={event => {
        const height = event.nativeEvent.layout.height;
        if (height > 0) mediaViewport.height.value = height;
        props.onLayout?.(event);
      }}
      onScroll={event => {
        const height = event.nativeEvent.layoutMeasurement?.height;
        if (height > 0) mediaViewport.height.value = height;
        mediaViewport.offset.value = Math.max(
          0,
          event.nativeEvent.contentOffset.y,
        );
        props.onScroll?.(event);
      }}
      scrollEventThrottle={props.scrollEventThrottle ?? 32}
    />
  ) : (
    <ScrollView {...props} />
  );
}
