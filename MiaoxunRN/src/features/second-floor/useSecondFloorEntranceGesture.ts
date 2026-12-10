import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  GestureStateManager,
  type ManualGesture,
  type NativeGesture,
  type TouchData,
  usePanGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  interpolate,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import {
  isDirectedDrag,
  secondFloorSettleDuration,
  type SecondFloorPullPreview,
} from '../../shared/gestures/secondFloorGesture';
import { triggerHaptic } from '../../shared/haptics';
import { useCurrentScope } from '../../shared/useCurrentScope';

type Status = 'pulling' | 'ready' | null;
type Options = {
  active: boolean;
  enabled: boolean;
  scope: object;
  direction: 'down' | 'right' | null;
  distance: number;
  duration: number;
  extent: number;
  reduceMotion: boolean;
  progress: SharedValue<number>;
  scrollOffset: SharedValue<number>;
  recyclerOffset: SharedValue<number>;
  scrollGesture: NativeGesture;
  touchObserver: ManualGesture;
  onOpen?: () => void;
  onPreview?: (preview: SecondFloorPullPreview | null) => void;
};
type Pull = {
  origin: TouchData;
  extent: number;
  duration: number;
  preview: SecondFloorPullPreview;
  dx: number;
  dy: number;
  requested: boolean;
  base: number | null;
};

const returnSpring = {
  stiffness: 554.5094117647059,
  damping: 46.640752949002646,
  mass: 1,
  reduceMotion: ReduceMotion.Never,
};
const atTop = (offset: number) => {
  'worklet';
  return offset <= 1;
};

export function useSecondFloorEntranceGesture({
  active,
  enabled,
  scope,
  direction,
  distance,
  duration,
  extent,
  reduceMotion,
  progress,
  scrollOffset,
  recyclerOffset,
  scrollGesture,
  touchObserver,
  onOpen,
  onPreview,
}: Options) {
  const current = useCurrentScope(scope);
  const callbacks = useRef({ enabled, onOpen, onPreview });
  callbacks.current = { enabled, onOpen, onPreview };
  const [pullStatus, setPullStatus] = useState<Status>(null);
  const touch = useSharedValue<Pull | null>(null);
  const owned = useSharedValue(false);
  const opening = useSharedValue(false);
  const motionId = useSharedValue(0);
  const status = useSharedValue<Status>(null);
  const visual = useSharedValue({ extent, direction, reduceMotion });
  const stillAtTop = () => {
    'worklet';
    // The recycler and native view observe the same list through different
    // event paths. Either can report a pending scroll before the other.
    return atTop(scrollOffset.value) && atTop(recyclerOffset.value);
  };

  const updateStatus = (next: Status) => {
    if (current() && callbacks.current.enabled) setPullStatus(next);
  };
  const showPreview = (preview: SecondFloorPullPreview) => {
    if (current() && callbacks.current.enabled)
      callbacks.current.onPreview?.(preview);
  };
  const closePreview = () => {
    if (current() && callbacks.current.enabled)
      callbacks.current.onPreview?.(null);
  };
  const haptic = () => {
    if (current() && callbacks.current.enabled) triggerHaptic('hover');
  };
  const enter = () => {
    if (current() && callbacks.current.enabled) callbacks.current.onOpen?.();
  };

  const resetOnUI = useCallback(() => {
    'worklet';
    touch.value = null;
    status.value = null;
    opening.value = false;
    motionId.value++;
    // The Floor may now own this shared progress while chat stays mounted.
    if (owned.value) {
      owned.value = false;
      cancelAnimation(progress);
      progress.value = 0;
    }
  }, [motionId, opening, owned, progress, status, touch]);
  useLayoutEffect(() => {
    setPullStatus(null);
    callbacks.current.onPreview?.(null);
    return () => {
      scheduleOnUI(resetOnUI);
      callbacks.current.onPreview?.(null);
    };
  }, [enabled, resetOnUI, scope]);

  const openFromControl = () => {
    if (!active || opening.value) return;
    setPullStatus(null);
    scheduleOnUI(resetOnUI);
    onPreview?.(null);
    onOpen?.();
  };
  const indicate = (next: Status) => {
    'worklet';
    if (status.value === next) return;
    status.value = next;
    scheduleOnRN(updateStatus, next);
  };
  const retreat = (pull: Pull) => {
    'worklet';
    indicate(null);
    const id = ++motionId.value;
    if (pull.preview.reduceMotion || progress.value === 0) {
      progress.value = 0;
      owned.value = false;
      scheduleOnRN(closePreview);
    } else {
      progress.value = withSpring(0, returnSpring, finished => {
        'worklet';
        if (!finished || id !== motionId.value) return;
        motionId.value++;
        owned.value = false;
        scheduleOnRN(closePreview);
      });
    }
  };
  const cancelPull = () => {
    'worklet';
    const pull = touch.value;
    touch.value = null;
    if (pull && pull.base !== null) retreat(pull);
  };
  const move = (pull: Pull) => {
    'worklet';
    if (pull.base === null) return;
    const along = pull.preview.direction === 'right' ? pull.dx : pull.dy;
    const pixels = Math.max(0, Math.min(pull.extent, pull.base + along * 0.5));
    progress.value = pixels / pull.extent;
    indicate(
      isDirectedDrag(
        pull.preview.direction,
        pull.dx,
        pull.dy,
        pull.preview.distance,
      )
        ? 'ready'
        : 'pulling',
    );
  };

  const pan = usePanGesture({
    testID: 'second-floor-entry-pan',
    enabled,
    manualActivation: true,
    shouldCancelWhenOutside: false,
    simultaneousWith: [scrollGesture, touchObserver],
    onTouchesDown: event => {
      'worklet';
      const point = event.allTouches[0];
      if (
        event.numberOfTouches !== 1 ||
        !point ||
        !direction ||
        opening.value ||
        !stillAtTop()
      ) {
        cancelPull();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      touch.value = {
        origin: point,
        extent,
        duration,
        preview: { direction, distance, reduceMotion },
        dx: 0,
        dy: 0,
        requested: false,
        base: null,
      };
    },
    onTouchesMove: event => {
      'worklet';
      const pull = touch.value;
      if (!pull) return;
      const point = event.allTouches[0];
      if (
        event.numberOfTouches !== 1 ||
        point?.id !== pull.origin.id ||
        !stillAtTop()
      ) {
        cancelPull();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = point.absoluteX - pull.origin.absoluteX;
      const dy = point.absoluteY - pull.origin.absoluteY;
      const next = { ...pull, dx, dy };
      if (!pull.requested) {
        if (Math.hypot(dx, dy) < 12) return;
        if (!isDirectedDrag(pull.preview.direction, dx, dy, 10)) {
          cancelPull();
          GestureStateManager.fail(event.handlerTag);
          return;
        }
        touch.value = { ...next, requested: true };
        GestureStateManager.activate(event.handlerTag);
        return;
      }
      const horizontal = pull.preview.direction === 'right';
      const along = horizontal ? dx : dy;
      const across = horizontal ? dy : dx;
      if (Math.abs(across) >= 12 && Math.abs(along) <= Math.abs(across) * 1.4) {
        cancelPull();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      touch.value = next;
      move(next);
    },
    onActivate: () => {
      'worklet';
      const pull = touch.value;
      if (!pull) return;
      cancelAnimation(progress);
      motionId.value++;
      owned.value = true;
      const next = { ...pull, base: progress.value * pull.extent };
      touch.value = next;
      visual.value = {
        extent: pull.extent,
        direction: pull.preview.direction,
        reduceMotion: pull.preview.reduceMotion,
      };
      scheduleOnRN(showPreview, pull.preview);
      move(next);
    },
    onTouchesUp: event => {
      'worklet';
      const pull = touch.value;
      if (!pull) return;
      const point = event.changedTouches[0];
      touch.value = null;
      if (pull.base === null) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (
        event.numberOfTouches !== 0 ||
        event.changedTouches.length !== 1 ||
        point?.id !== pull.origin.id ||
        !stillAtTop()
      ) {
        retreat(pull);
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = point.absoluteX - pull.origin.absoluteX;
      const dy = point.absoluteY - pull.origin.absoluteY;
      if (
        !isDirectedDrag(pull.preview.direction, dx, dy, pull.preview.distance)
      ) {
        retreat(pull);
        GestureStateManager.deactivate(event.handlerTag);
        return;
      }
      scheduleOnRN(haptic);
      if (pull.preview.reduceMotion) {
        indicate(null);
        owned.value = false;
        scheduleOnRN(enter);
      } else {
        move({ ...pull, dx, dy });
        indicate(null);
        opening.value = true;
        const id = ++motionId.value;
        progress.value = withTiming(
          1,
          {
            duration: secondFloorSettleDuration(
              pull.duration,
              1 - progress.value,
            ),
            easing: Easing.bezier(0.33, 0.66, 0.66, 1),
            reduceMotion: ReduceMotion.Never,
          },
          finished => {
            'worklet';
            if (id !== motionId.value) return;
            motionId.value++;
            opening.value = false;
            if (!finished) {
              retreat(pull);
              return;
            }
            owned.value = false;
            scheduleOnRN(enter);
          },
        );
      }
      GestureStateManager.deactivate(event.handlerTag);
    },
    onTouchesCancel: cancelPull,
    onFinalize: cancelPull,
  });

  const shifted = useAnimatedStyle(() => {
    const {
      extent: measured,
      direction: axis,
      reduceMotion: reduced,
    } = visual.value;
    const pixels = active && !reduced ? progress.value * measured : 0;
    return {
      transform: [
        { translateX: axis === 'right' ? pixels : 0 },
        { translateY: axis === 'down' ? pixels : 0 },
      ],
    };
  });
  const cue = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value * visual.value.extent,
      [0, 10, 26],
      [0, 0.5, 1],
      'clamp',
    ),
  }));
  return { pan, shifted, cue, pullStatus, openFromControl };
}
