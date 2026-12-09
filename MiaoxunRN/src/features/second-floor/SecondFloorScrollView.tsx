import React from 'react';
import { Platform, ScrollView } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  useNativeGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import type { SecondFloorPageScrollProps } from './secondFloorScroll';
import { useSecondFloorExitGesture } from './useSecondFloorExitGesture';

type ScrollProps = React.ComponentProps<typeof ScrollView>;

const scrollEndTolerance = 3;

function FloorScrollWithExit({
  floorExit,
  onLayout,
  onContentSizeChange,
  ...props
}: ScrollProps & Required<SecondFloorPageScrollProps>) {
  const offset = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const viewportHeight = useSharedValue(0);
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
  const android = Platform.OS === 'android';
  const native = useNativeGesture({
    simultaneousWith: floorExit.touchObserver,
    // Android measures scroll deltas in the moving page's coordinates. The
    // bottom-edge gesture gets first claim, otherwise native scrolling wins.
    requireToFail: android ? gesture : undefined,
  });
  const simultaneous = useSimultaneousGestures(native, gesture);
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
    <GestureDetector gesture={android ? competing : simultaneous}>
      <Animated.ScrollView
        {...props}
        alwaysBounceVertical={
          props.alwaysBounceVertical ?? Platform.OS === 'ios'
        }
        onLayout={event => {
          viewportHeight.value = event.nativeEvent.layout.height;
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
  ...props
}: ScrollProps & SecondFloorPageScrollProps) {
  return floorExit ? (
    <FloorScrollWithExit {...props} floorExit={floorExit} />
  ) : (
    <ScrollView {...props} />
  );
}
