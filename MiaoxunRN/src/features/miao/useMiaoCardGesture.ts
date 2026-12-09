import { useLayoutEffect, useRef } from 'react';
import {
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  type MiaoCardSwipeSettings,
  type MiaoCardViewState,
  resolveMiaoCardSwipe,
} from './miaoCardState';

type Options = {
  enabled: boolean;
  cardId: string;
  width: number;
  reduceMotion: boolean;
  settings: MiaoCardSwipeSettings;
  onCommit: (
    next: MiaoCardViewState,
    duration: number,
    reduced: boolean,
  ) => void;
};

type ActiveDrag = {
  base: number | null;
  limit: number;
  settings: MiaoCardSwipeSettings;
  reduceMotion: boolean;
  dx: number;
  dy: number;
  velocityX: number;
  interrupted: boolean;
};

type Drag = { x: number; y: number; active?: ActiveDrag };

const suppressPressMs = 260;

/** The feed owns vertical reading; a granted horizontal touch stays continuous. */
export function useMiaoCardGesture({
  enabled,
  cardId,
  width,
  reduceMotion,
  settings,
  onCommit,
}: Options) {
  const translation = useSharedValue(0);
  const suppressPressUntil = useSharedValue(0);
  const drag = useSharedValue<Drag | null>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const isCurrent = useCurrentScope(enabled ? cardId : null);
  const commit = (
    next: MiaoCardViewState,
    duration: number,
    reduced: boolean,
  ) => {
    if (enabled && isCurrent()) commitRef.current(next, duration, reduced);
  };

  useLayoutEffect(
    () => () => {
      scheduleOnUI(() => {
        'worklet';
        drag.value = null;
        suppressPressUntil.value = 0;
        cancelAnimation(translation);
        translation.value = 0;
      });
    },
    [cardId, drag, enabled, suppressPressUntil, translation],
  );

  const settle = (reduced: boolean, duration?: number) => {
    'worklet';
    if (reduced) translation.value = 0;
    else if (duration !== undefined)
      translation.value = withTiming(0, {
        duration,
        easing: Easing.inOut(Easing.ease),
        reduceMotion: ReduceMotion.Never,
      });
    else
      translation.value = withSpring(0, {
        damping: 18,
        stiffness: 220,
        mass: 0.7,
        reduceMotion: ReduceMotion.Never,
      });
  };
  const interrupt = (current: Drag, tag: number) => {
    'worklet';
    if (!current.active || current.active.base === null) {
      GestureStateManager.fail(tag);
      return;
    }
    if (current.active.interrupted) return;
    drag.value = {
      ...current,
      active: { ...current.active, interrupted: true },
    };
    settle(current.active.reduceMotion);
  };

  const pan = usePanGesture({
    testID: 'miao-card-pan',
    enabled,
    manualActivation: true,
    onTouchesDown: event => {
      'worklet';
      if (!enabled) return;
      const current = drag.value;
      if (event.numberOfTouches !== 1) {
        if (current) interrupt(current, event.handlerTag);
        else GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.allTouches[0];
      if (touch) drag.value = { x: touch.absoluteX, y: touch.absoluteY };
    },
    onTouchesMove: event => {
      'worklet';
      const current = drag.value;
      if (!enabled || !current) return;
      if (event.numberOfTouches > 1) {
        interrupt(current, event.handlerTag);
        return;
      }
      const touch = event.allTouches[0];
      if (!touch) return;
      const dx = touch.absoluteX - current.x;
      const dy = touch.absoluteY - current.y;
      if (current.active) {
        if (current.active.interrupted) return;
        const { base, limit } = current.active;
        if (base !== null)
          translation.value = Math.max(-limit, Math.min(limit, base + dx));
        drag.value = { ...current, active: { ...current.active, dx, dy } };
        return;
      }
      const x = Math.abs(dx);
      const y = Math.abs(dy);
      if (y > 8 && y >= x) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (x > 8 && x > y * 1.25) {
        drag.value = {
          x: touch.absoluteX,
          y: touch.absoluteY,
          active: {
            base: null,
            limit: Math.max(120, Math.min(width * 0.72, 300)),
            settings,
            reduceMotion,
            dx: 0,
            dy: 0,
            velocityX: 0,
            interrupted: false,
          },
        };
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: () => {
      'worklet';
      const current = drag.value;
      if (!current?.active) return;
      // Only stop the return animation once the native recognizer owns the touch.
      cancelAnimation(translation);
      const base = translation.value;
      const { dx, limit } = current.active;
      if (dx !== 0)
        translation.value = Math.max(-limit, Math.min(limit, base + dx));
      drag.value = { ...current, active: { ...current.active, base } };
    },
    onUpdate: event => {
      'worklet';
      const current = drag.value;
      if (!current?.active || current.active.interrupted) return;
      // The saved preference measures points per millisecond.
      drag.value = {
        ...current,
        active: { ...current.active, velocityX: event.velocityX / 1000 },
      };
    },
    onDeactivate: event => {
      'worklet';
      const current = drag.value?.active;
      if (!enabled || !current || current.base === null || current.interrupted)
        return;
      const transition = event.canceled
        ? null
        : resolveMiaoCardSwipe(
            current.settings,
            current.dx,
            current.dy,
            current.velocityX,
          );
      settle(current.reduceMotion, transition?.duration);
      if (transition) {
        suppressPressUntil.value = Date.now() + suppressPressMs;
        scheduleOnRN(
          commit,
          transition.next,
          transition.duration,
          current.reduceMotion,
        );
      }
    },
    onFinalize: () => {
      'worklet';
      drag.value = null;
    },
  });

  return {
    pan,
    translation,
    suppressPressUntil,
    settle,
  };
}
