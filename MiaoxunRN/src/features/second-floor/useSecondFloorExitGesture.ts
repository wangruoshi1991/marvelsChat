import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  GestureStateManager,
  type ManualGesture,
  useManualGesture,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  ReduceMotion,
  useAnimatedReaction,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { isDirectedDrag } from '../../shared/gestures/secondFloorGesture';
import { useCurrentScope } from '../../shared/useCurrentScope';

export type SecondFloorExitDirection = 'up' | 'down' | 'left' | 'right';

export type SecondFloorExitMotion = {
  direction: SecondFloorExitDirection;
  extent: number;
  duration: number;
  reduceMotion: boolean;
};

export type SecondFloorExitOptions = {
  enabled: boolean;
  motion: SecondFloorExitMotion;
  distance: number;
  progress: SharedValue<number>;
  motionDirection: SharedValue<SecondFloorExitDirection>;
  closing: SharedValue<boolean>;
  touchObserver: ManualGesture;
  pointerGeneration: SharedValue<number>;
  onAcquire?: () => void;
  onReady: (ready: boolean) => void;
  onCommit: (motion: SecondFloorExitMotion) => boolean;
};

type ExitTouch = {
  point: TouchData;
  handlerTag: number;
  pointerGeneration: number;
  bottomAtStart: boolean | null;
  distance: number;
  motion: SecondFloorExitMotion;
  acquired: boolean;
  base: number | null;
};

// Equivalent to Animated.spring({ speed: 22, bounciness: 3 }).
const rebound = {
  stiffness: 554.5094117647059,
  damping: 40.4288524781627,
  mass: 1,
  overshootClamping: true,
  reduceMotion: ReduceMotion.Never,
};
const axisDistance = 10;
const startDistance = 12;
const exitDamping = 0.9;
const maximumPreview = 0.4;

export function useSecondFloorExitTouchObserver(enabled: boolean) {
  const pointerGeneration = useSharedValue(0);
  const touchObserver = useManualGesture({
    enabled,
    shouldCancelWhenOutside: false,
    onTouchesDown: event => {
      'worklet';
      if (event.numberOfTouches > 1) pointerGeneration.value += 1;
    },
    onTouchesUp: event => {
      'worklet';
      if (event.numberOfTouches === 0)
        GestureStateManager.fail(event.handlerTag);
    },
  });
  return { pointerGeneration, touchObserver };
}

export function useSecondFloorExitGesture(
  testID: string,
  options: SecondFloorExitOptions,
  readBottom?: () => boolean | null,
) {
  const {
    closing,
    enabled,
    pointerGeneration,
    progress,
    motion,
    motionDirection,
    distance,
    touchObserver,
  } = options;
  const settings = useRef(options);
  settings.current = options;
  const isCurrent = useCurrentScope(enabled);
  const nextActivation = useRef(0);
  const activation = useMemo(
    () => ({ id: ++nextActivation.current, enabled }),
    [enabled],
  );
  const uiActivation = useSharedValue(activation.id);
  const touch = useSharedValue<ExitTouch | null>(null);
  const ready = useSharedValue(false);
  const queuedDeparture = useSharedValue<SecondFloorExitMotion | null>(null);

  const isCurrentActivation = () => {
    'worklet';
    return uiActivation.value === activation.id;
  };
  const ownsActivation = () => {
    'worklet';
    return activation.enabled && isCurrentActivation();
  };
  const acquired = () => {
    if (enabled && isCurrent()) settings.current.onAcquire?.();
  };
  const onReady = (value: boolean) => {
    if (enabled && isCurrent()) settings.current.onReady(value);
  };
  const committed = (configuredMotion: SecondFloorExitMotion) => {
    if (!enabled || !isCurrent()) return;
    const accepted = settings.current.onCommit(configuredMotion);
    scheduleOnUI(() => {
      'worklet';
      if (!ownsActivation()) return;
      if (!accepted && queuedDeparture.value && !closing.value)
        progress.value = withSpring(1, rebound);
      queuedDeparture.value = null;
    });
  };
  const showReady = (value: boolean) => {
    'worklet';
    if (ready.value === value) return;
    ready.value = value;
    scheduleOnRN(onReady, value);
  };
  const restore = (drag: ExitTouch) => {
    'worklet';
    if (drag.base !== null && !closing.value)
      progress.value = withSpring(1, rebound);
  };
  const updatePreview = (
    { direction, extent }: SecondFloorExitMotion,
    base: number,
    dx: number,
    dy: number,
  ) => {
    'worklet';
    const along = direction === 'left' || direction === 'right' ? dx : dy;
    const forward = direction === 'left' || direction === 'up' ? -along : along;
    const departure = base + (forward * exitDamping) / extent;
    progress.value = 1 - Math.max(0, Math.min(maximumPreview, departure));
  };
  const clearTouch = (reboundOnCancel = true) => {
    'worklet';
    const drag = touch.value;
    touch.value = null;
    showReady(false);
    if (drag && reboundOnCancel) restore(drag);
  };
  useLayoutEffect(() => {
    uiActivation.value = activation.id;
    return () => {
      scheduleOnUI(() => {
        'worklet';
        if (uiActivation.value !== activation.id) return;
        uiActivation.value = -1;
        const drag = touch.value;
        if ((drag?.base != null || queuedDeparture.value) && !closing.value)
          progress.value = withSpring(1, rebound);
        touch.value = null;
        ready.value = false;
        queuedDeparture.value = null;
      });
    };
  }, [
    activation,
    closing,
    progress,
    queuedDeparture,
    ready,
    touch,
    uiActivation,
  ]);
  useAnimatedReaction(
    () => pointerGeneration.value,
    generation => {
      if (!ownsActivation()) return;
      const drag = touch.value;
      if (!drag || drag.pointerGeneration === generation) return;
      clearTouch();
      GestureStateManager.fail(drag.handlerTag);
    },
  );

  const gesture = useManualGesture({
    testID,
    enabled,
    simultaneousWith: touchObserver,
    shouldCancelWhenOutside: false,
    onTouchesDown: event => {
      'worklet';
      if (!ownsActivation()) return;
      const point = event.allTouches[0];
      const bottom = readBottom ? readBottom() : true;
      if (
        closing.value ||
        event.numberOfTouches !== 1 ||
        !point ||
        bottom === false
      ) {
        clearTouch();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      clearTouch();
      touch.value = {
        point,
        handlerTag: event.handlerTag,
        pointerGeneration: pointerGeneration.value,
        bottomAtStart: bottom,
        motion,
        distance,
        acquired: false,
        base: null,
      };
    },
    onTouchesMove: event => {
      'worklet';
      if (!ownsActivation()) return;
      const drag = touch.value;
      if (!drag) return;
      const point = event.allTouches[0];
      if (
        closing.value ||
        event.numberOfTouches !== 1 ||
        !point ||
        point.id !== drag.point.id
      ) {
        clearTouch();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = point.absoluteX - drag.point.absoluteX;
      const dy = point.absoluteY - drag.point.absoluteY;
      const { direction, extent, reduceMotion } = drag.motion;
      if (!drag.acquired) {
        if (Math.hypot(dx, dy) < startDistance) return;
        if (!isDirectedDrag(direction, dx, dy, axisDistance)) {
          clearTouch();
          GestureStateManager.fail(event.handlerTag);
          return;
        }
      } else if (
        readBottom &&
        Math.hypot(dx, dy) >= startDistance &&
        !isDirectedDrag(direction, dx, dy, axisDistance)
      ) {
        clearTouch();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const atBottom =
        drag.bottomAtStart === true && (!readBottom || readBottom() === true);
      if (!atBottom) {
        clearTouch();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (!drag.acquired) scheduleOnRN(acquired);
      showReady(isDirectedDrag(direction, dx, dy, drag.distance));
      let base = drag.base;
      if (!reduceMotion && extent > 0) {
        if (base === null) {
          cancelAnimation(progress);
          motionDirection.value = direction;
          base = 1 - progress.value;
        }
        updatePreview(drag.motion, base, dx, dy);
      }
      touch.value = { ...drag, acquired: true, base };
      if (!drag.acquired) GestureStateManager.activate(event.handlerTag);
    },
    onTouchesUp: event => {
      'worklet';
      if (!ownsActivation()) return;
      const drag = touch.value;
      const point = event.changedTouches[0];
      if (
        !closing.value &&
        drag &&
        drag.pointerGeneration === pointerGeneration.value &&
        (drag.acquired || readBottom) &&
        drag.bottomAtStart === true &&
        (!readBottom || readBottom() === true) &&
        event.numberOfTouches === 0 &&
        event.changedTouches.length === 1 &&
        point?.id === drag.point.id &&
        isDirectedDrag(
          drag.motion.direction,
          point.absoluteX - drag.point.absoluteX,
          point.absoluteY - drag.point.absoluteY,
          drag.distance,
        )
      ) {
        if (drag.base !== null) {
          updatePreview(
            drag.motion,
            drag.base,
            point.absoluteX - drag.point.absoluteX,
            point.absoluteY - drag.point.absoluteY,
          );
          queuedDeparture.value = drag.motion;
        }
        clearTouch(false);
        scheduleOnRN(committed, drag.motion);
        if (drag.acquired) GestureStateManager.deactivate(event.handlerTag);
        else GestureStateManager.fail(event.handlerTag);
        return;
      }
      clearTouch();
      GestureStateManager.fail(event.handlerTag);
    },
    onTouchesCancel: () => {
      'worklet';
      if (ownsActivation()) clearTouch();
    },
    onFinalize: () => {
      'worklet';
      if (ownsActivation()) clearTouch();
    },
  });
  const latchFirstBottom = () => {
    'worklet';
    if (!ownsActivation()) return;
    const drag = touch.value;
    if (drag?.bottomAtStart === null && readBottom)
      touch.value = { ...drag, bottomAtStart: readBottom() };
  };
  return { gesture, isCurrentActivation, latchFirstBottom };
}
