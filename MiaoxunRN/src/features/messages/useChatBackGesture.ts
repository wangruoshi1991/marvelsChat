import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import {
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useCurrentScope } from '../../shared/useCurrentScope';

const backAnimation = {
  duration: 220,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.Never,
};
const axisRatio = 1.7;

export function useChatBackGesture({
  enabled,
  onBack,
  reduceMotion,
  returnsInPlace,
  scope,
  width,
}: {
  enabled: boolean;
  onBack: () => void;
  reduceMotion: boolean;
  returnsInPlace: () => boolean;
  scope: string;
  width: number;
}) {
  const callbacks = useRef({ onBack, returnsInPlace });
  callbacks.current = { onBack, returnsInPlace };
  const gestureScope = useMemo(() => ({ enabled, scope }), [enabled, scope]);
  const isCurrent = useCurrentScope(gestureScope);
  const translateX = useSharedValue(0);
  const finishing = useSharedValue(false);
  const origin = useSharedValue<{ x: number; y: number } | null>(null);
  const resetOnUI = useCallback(() => {
    'worklet';
    if (!finishing.value)
      translateX.value = reduceMotion ? 0 : withTiming(0, backAnimation);
  }, [finishing, reduceMotion, translateX]);
  const reset = useCallback(() => scheduleOnUI(resetOnUI), [resetOnUI]);
  useLayoutEffect(
    () => () => {
      scheduleOnUI(() => {
        'worklet';
        origin.value = null;
        finishing.value = false;
        cancelAnimation(translateX);
        translateX.value = 0;
      });
    },
    [finishing, gestureScope, origin, translateX],
  );
  const navigate = () => {
    if (isCurrent()) callbacks.current.onBack();
  };
  const finish = () => {
    if (!isCurrent()) return;
    if (reduceMotion || callbacks.current.returnsInPlace()) {
      scheduleOnUI(() => {
        'worklet';
        finishing.value = false;
        resetOnUI();
      });
      navigate();
      return;
    }
    scheduleOnUI(() => {
      'worklet';
      translateX.value = withTiming(width, backAnimation, finished => {
        'worklet';
        if (finished) scheduleOnRN(navigate);
      });
    });
  };
  const gesture = usePanGesture({
    testID: 'chat-back-pan',
    enabled: enabled && Platform.OS === 'ios',
    activeOffsetX: 12,
    failOffsetY: [-12, 12],
    shouldCancelWhenOutside: false,
    maxPointers: 1,
    onBegin: event => {
      'worklet';
      if (!finishing.value)
        origin.value = { x: event.absoluteX, y: event.absoluteY };
    },
    onTouchesDown: event => {
      'worklet';
      if (finishing.value || event.numberOfTouches !== 1) {
        origin.value = null;
        resetOnUI();
        GestureStateManager.fail(event.handlerTag);
      }
    },
    onActivate: () => {
      'worklet';
      cancelAnimation(translateX);
    },
    onUpdate: event => {
      'worklet';
      const start = origin.value;
      if (!start || reduceMotion || event.numberOfPointers !== 1) return;
      const dx = event.absoluteX - start.x;
      const dy = event.absoluteY - start.y;
      translateX.value =
        dx > axisRatio * Math.abs(dy) ? Math.min(width, dx) : 0;
    },
    onDeactivate: event => {
      'worklet';
      const start = origin.value;
      if (start && !event.canceled) {
        const dx = event.absoluteX - start.x;
        const dy = event.absoluteY - start.y;
        if (
          dx > axisRatio * Math.abs(dy) &&
          (dx >= width * 0.32 || (dx >= 48 && event.velocityX >= 650))
        ) {
          finishing.value = true;
          scheduleOnRN(finish);
          return;
        }
      }
      resetOnUI();
    },
    onFinalize: () => {
      'worklet';
      origin.value = null;
    },
  });
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  return { gesture, style, reset };
}
