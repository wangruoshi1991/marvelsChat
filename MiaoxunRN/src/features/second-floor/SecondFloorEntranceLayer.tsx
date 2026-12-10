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
  const clipped = Boolean(
    !open && preview && !preview.reduceMotion && extent > 0,
  );
  // The clipping viewport moves while the floor stays in its final position.
  const clip = useAnimatedStyle(() => {
    const slide = clipped
      ? (Math.min(1, Math.max(0, progress.value)) - 1) * extent
      : 0;
    const opacity =
      open || clipped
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
  const content = useAnimatedStyle(() => {
    const rest = clipped
      ? (1 - Math.min(1, Math.max(0, progress.value))) * extent
      : 0;
    return {
      transform: [horizontal ? { translateX: rest } : { translateY: rest }],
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
        style={[styles.content, styles.clipped, clip]}
      >
        <Animated.View style={[styles.content, content]}>
          {children}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 1 },
  clipped: { overflow: 'hidden' },
  content: { flex: 1 },
});
