import React, { type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import type { SecondFloorPullPreview } from '../../shared/gestures/secondFloorGesture';

export function SecondFloorEntranceLayer({
  children,
  progress,
  open,
  preview,
  viewport,
}: {
  children: ReactNode;
  progress: SharedValue<number>;
  open: boolean;
  preview: SecondFloorPullPreview | null;
  viewport: { width: number; height: number };
}) {
  const window = useWindowDimensions();
  const horizontal = preview?.direction === 'right';
  const extent = horizontal
    ? viewport.width || window.width
    : viewport.height || window.height;
  const sliding = Boolean(
    !open && preview && !preview.reduceMotion && extent > 0,
  );
  // Move the whole floor with the pull, then transfer the same view at rest.
  const entrance = useAnimatedStyle(() => {
    const slide = sliding
      ? (Math.min(1, Math.max(0, progress.value)) - 1) * extent
      : 0;
    const opacity =
      open || sliding
        ? 1
        : preview?.reduceMotion
        ? interpolate(
            progress.value * extent,
            [0, preview.distance * 0.5],
            [0, 0.6],
            'clamp',
          )
        : 0;
    return {
      opacity,
      transform: [horizontal ? { translateX: slide } : { translateY: slide }],
    };
  });
  return (
    <View
      testID="second-floor-layer"
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={styles.layer}
    >
      <Animated.View
        testID="second-floor-entrance-clip"
        style={[styles.content, entrance]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden', zIndex: 1 },
  content: { flex: 1 },
});
