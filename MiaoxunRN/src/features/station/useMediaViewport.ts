import { useCallback, useState } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import {
  type SharedValue,
  useAnimatedReaction,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export type MediaViewport = {
  offset: SharedValue<number>;
  height: SharedValue<number>;
};

const preloadDistance = 120;

function isNearMediaViewport(
  top: number,
  height: number,
  offset: number,
  viewportHeight: number,
) {
  'worklet';
  return (
    height > 0 &&
    viewportHeight > 0 &&
    top + height > offset - preloadDistance &&
    top < offset + viewportHeight + preloadDistance
  );
}

export function useMediaViewport() {
  const offset = useSharedValue(0);
  const height = useSharedValue(0);
  return { offset, height };
}

export function useMediaScroll() {
  const viewport = useMediaViewport();
  const { height, offset } = viewport;
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const measuredHeight = event.nativeEvent.layout.height;
      if (measuredHeight > 0) height.value = measuredHeight;
    },
    [height],
  );
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const measuredHeight = event.nativeEvent.layoutMeasurement?.height;
      if (measuredHeight > 0) height.value = measuredHeight;
      offset.value = Math.max(0, event.nativeEvent.contentOffset.y);
    },
    [height, offset],
  );
  return {
    viewport,
    onLayout,
    onScroll,
    scrollEventThrottle: 32,
  };
}

// Keep the card's normal layout and interactions even before it requests media.
// Once requested, retain it while scrolling so crossing the edge does not
// cancel and restart a private download.
export function useMediaVisibility(
  viewport: MediaViewport | undefined,
  sectionTop: SharedValue<number | null> | undefined,
  enabled = true,
) {
  const layout = useSharedValue({ y: 0, height: 0 });
  const requested = useSharedValue(false);
  const [started, setStarted] = useState(false);
  const { offset, height } = viewport ?? {};
  useAnimatedReaction(
    () => {
      if (!enabled || !offset || !height) return false;
      const frame = layout.value;
      const top = sectionTop ? sectionTop.value : 0;
      if (top === null) return false;
      return isNearMediaViewport(
        top + frame.y,
        frame.height,
        offset.value,
        height.value,
      );
    },
    visible => {
      if (!visible || requested.value) return;
      requested.value = true;
      scheduleOnRN(setStarted, true);
    },
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { y, height: measuredHeight } = event.nativeEvent.layout;
      if (measuredHeight > 0) layout.value = { y, height: measuredHeight };
    },
    [layout],
  );
  return {
    loadMedia: started || (!viewport && enabled),
    onLayout,
  };
}
