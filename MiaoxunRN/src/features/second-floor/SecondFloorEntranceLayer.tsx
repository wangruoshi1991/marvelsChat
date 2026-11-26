import React, { type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import type { SecondFloorPullPreview } from '../../shared/gestures/secondFloorGesture';

export function SecondFloorEntranceLayer({
  children,
  offset,
  open,
  preview,
  viewport,
}: {
  children: ReactNode;
  offset: Animated.Value;
  open: boolean;
  preview: SecondFloorPullPreview | null;
  viewport: { width: number; height: number };
}) {
  const horizontal = preview?.direction === 'right';
  const extent = horizontal ? viewport.width : viewport.height;
  const previewSlide =
    !open && preview && !preview.reduceMotion && extent > 0
      ? offset.interpolate({
          inputRange: [0, extent],
          outputRange: [-extent, 0],
          extrapolate: 'clamp',
        })
      : null;
  // Move the clipping viewport while counter-translating the content. The
  // incoming floor stays in its final position beneath the moving edge.
  const slide = previewSlide ?? 0;
  const rest = previewSlide ? Animated.multiply(previewSlide, -1) : 0;
  const needsTransform = Platform.OS === 'ios' || Boolean(previewSlide);
  const opacity =
    open || previewSlide
      ? 1
      : preview?.reduceMotion
      ? offset.interpolate({
          inputRange: [0, preview.distance * 0.5],
          outputRange: [0, 0.6],
          extrapolate: 'clamp',
        })
      : 0;
  return (
    <View
      // Fabric can retain the preview's translated hit-test bounds. Mount the
      // interactive surface at its final frame when the reveal completes.
      key={open ? 'active' : 'preview'}
      testID="second-floor-layer"
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={styles.layer}
    >
      <Animated.View
        testID="second-floor-entrance-clip"
        style={[
          styles.content,
          !open && previewSlide && styles.clipped,
          needsTransform && {
            transform: [
              horizontal ? { translateX: slide } : { translateY: slide },
            ],
          },
          { opacity },
        ]}
      >
        <Animated.View
          style={[
            styles.content,
            needsTransform && {
              transform: [
                horizontal ? { translateX: rest } : { translateY: rest },
              ],
            },
          ]}
        >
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
