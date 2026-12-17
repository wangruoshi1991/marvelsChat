import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import {
  GestureStateManager,
  type ManualGesture,
  usePanGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import type { ThreadRowModel } from './threadRowModel';
import type { ListTouchState } from './useThreadListGestures';

const swipeStartDistance = 8;
// Measure release thresholds from finger-down, independent of activation.
const swipeCommitDistance = 64;
const swipeFlingDistance = 46;
const swipeFlingSpeed = 600; // Gesture Handler reports points per second.
const swipeAxisRatio = 1.5;
const swipeVerticalSlop = 16 / swipeAxisRatio;
const swipeSettleDuration = 220;
const swipeSettleCurveStart = 0.42;
export const conversationSwipeActions = ['pin', 'unread', 'more'] as const;

type SwipePoint = { x: number; y: number };
type RowDrag = {
  handlerTag: number;
  offset: number;
  dx: number;
  dy: number;
};

export type ThreadRowSwipeProps = {
  active: boolean;
  reduceMotion: boolean;
  managed: boolean;
  revealed: boolean;
  busy: boolean;
  listScope: object;
  listTouches: SharedValue<ListTouchState>;
  swipeOwner: SharedValue<string | null>;
  touchObserver: ManualGesture;
  thread: ThreadRowModel;
  onReveal: (id: string | null) => void;
};

export function useThreadRowSwipe(
  {
    active,
    reduceMotion,
    managed,
    revealed,
    busy,
    listScope,
    listTouches,
    swipeOwner,
    touchObserver,
    thread,
    onReveal,
  }: ThreadRowSwipeProps,
  width: number,
) {
  const actionWidth = Math.min(76, Math.max(58, Math.floor(width * 0.2)));
  const revealWidth = actionWidth * conversationSwipeActions.length;
  const settledOffset = active && managed && revealed ? -revealWidth : 0;
  const gestureEnabled = active && managed && !busy;
  const instantSnap = reduceMotion || !active;
  const translateX = useSharedValue(settledOffset);
  const targetOffset = useSharedValue(settledOffset);
  const touchStart = useSharedValue<SwipePoint | null>(null);
  const touchGeneration = useSharedValue(0);
  const activationPoint = useSharedValue<SwipePoint | null>(null);
  const drag = useSharedValue<RowDrag | null>(null);
  const previousThreadId = useRef(thread.stableId);
  const revealScope = useMemo(
    () => ({
      listScope,
      gestureEnabled,
      settledOffset,
      threadId: thread.stableId,
    }),
    [gestureEnabled, listScope, settledOffset, thread.stableId],
  );
  const isCurrentReveal = useCurrentScope(revealScope);
  const reportReveal = useCallback(
    (next: boolean) => {
      if (gestureEnabled && isCurrentReveal())
        onReveal(next ? thread.stableId : null);
    },
    [gestureEnabled, isCurrentReveal, onReveal, thread.stableId],
  );

  const snap = useCallback(
    (offset: number, releaseVelocity = 0) => {
      'worklet';
      targetOffset.value = offset;
      const remaining = offset - translateX.value;
      // Start at the finger's speed toward the destination and ease to rest.
      const curveStart =
        remaining * releaseVelocity > 0
          ? Math.min(
              1,
              (releaseVelocity / remaining) *
                (swipeSettleDuration / 1000) *
                swipeSettleCurveStart,
            )
          : 0;
      translateX.value =
        instantSnap || remaining === 0
          ? offset
          : withTiming(offset, {
              duration: swipeSettleDuration,
              easing: Easing.bezier(swipeSettleCurveStart, curveStart, 0.58, 1),
            });
    },
    [instantSnap, targetOffset, translateX],
  );
  const clearSwipe = useCallback(() => {
    'worklet';
    touchStart.value = null;
    activationPoint.value = null;
    drag.value = null;
  }, [activationPoint, drag, touchStart]);

  useAnimatedReaction(
    () => listTouches.value.generation,
    generation => {
      const current = drag.value;
      if (!current || touchGeneration.value === generation) return;
      snap(settledOffset);
      clearSwipe();
      GestureStateManager.fail(current.handlerTag);
    },
  );
  useAnimatedReaction(
    () => swipeOwner.value === thread.stableId,
    ownsSwipe => {
      // React can batch two native completions into one selected row change.
      // The losing row may keep the same props, so clear its preview here.
      if (!ownsSwipe && drag.value === null && targetOffset.value < 0) snap(0);
    },
  );
  // A recycled cell can still have a drag or animation from its previous row.
  useLayoutEffect(() => {
    const recycled = previousThreadId.current !== thread.stableId;
    previousThreadId.current = thread.stableId;
    scheduleOnUI(() => {
      'worklet';
      if (recycled) {
        cancelAnimation(translateX);
        targetOffset.value = settledOffset;
        translateX.value = settledOffset;
      } else if (
        drag.value ||
        targetOffset.value !== settledOffset ||
        instantSnap
      ) {
        snap(settledOffset);
      }
      clearSwipe();
    });
  }, [
    clearSwipe,
    drag,
    instantSnap,
    revealScope,
    settledOffset,
    snap,
    targetOffset,
    thread.stableId,
    translateX,
  ]);

  const followTouch = (offset: number, dx: number) => {
    'worklet';
    const distance = Math.abs(dx);
    // Start from zero at the recognition threshold, then join the finger's
    // position over the next few points without a jump at activation.
    const travel = Math.min(
      distance,
      Math.max(0, distance - swipeStartDistance) * 1.5,
    );
    translateX.value = Math.max(
      -revealWidth,
      Math.min(0, offset + Math.sign(dx) * travel),
    );
  };
  const rowSwipe = usePanGesture({
    testID: `conversation-swipe-${thread.stableId}`,
    enabled: gestureEnabled,
    activeOffsetX: revealed ? swipeStartDistance : -swipeStartDistance,
    failOffsetY: [-swipeVerticalSlop, swipeVerticalSlop],
    manualActivation: true,
    maxPointers: 1,
    simultaneousWith: touchObserver,
    onBegin: event => {
      'worklet';
      touchGeneration.value = listTouches.value.generation;
      touchStart.value = { x: event.absoluteX, y: event.absoluteY };
    },
    onTouchesDown: event => {
      'worklet';
      if (event.numberOfTouches === 1) return;
      if (drag.value) snap(settledOffset);
      clearSwipe();
      GestureStateManager.fail(event.handlerTag);
    },
    onTouchesMove: event => {
      'worklet';
      const start = touchStart.value;
      const touch = event.allTouches[0];
      if (!start || !touch || event.numberOfTouches !== 1) return;
      if (activationPoint.value) return;
      if (
        listTouches.value.blocked ||
        touchGeneration.value !== listTouches.value.generation
      ) {
        clearSwipe();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = touch.absoluteX - start.x;
      const dy = touch.absoluteY - start.y;
      const distance = revealed ? dx : -dx;
      if (
        distance >= swipeStartDistance &&
        distance >= Math.abs(dy) * swipeAxisRatio
      ) {
        activationPoint.value = { x: touch.absoluteX, y: touch.absoluteY };
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: event => {
      'worklet';
      const point = activationPoint.value;
      const start = touchStart.value;
      if (
        !point ||
        !start ||
        touchGeneration.value !== listTouches.value.generation
      )
        return;
      cancelAnimation(translateX);
      const offset = translateX.value;
      const dx = point.x - start.x;
      drag.value = {
        handlerTag: event.handlerTag,
        offset,
        dx,
        dy: point.y - start.y,
      };
      followTouch(offset, dx);
    },
    onUpdate: event => {
      'worklet';
      const current = drag.value;
      const start = touchStart.value;
      if (
        !current ||
        !start ||
        event.numberOfPointers !== 1 ||
        touchGeneration.value !== listTouches.value.generation
      )
        return;
      const dx = event.absoluteX - start.x;
      const dy = event.absoluteY - start.y;
      drag.value = { ...current, dx, dy };
      followTouch(current.offset, dx);
    },
    onDeactivate: event => {
      'worklet';
      const current = drag.value;
      if (!current) return;
      const distance = revealed ? current.dx : -current.dx;
      const speed = revealed ? event.velocityX : -event.velocityX;
      const commit =
        !event.canceled &&
        touchGeneration.value === listTouches.value.generation &&
        distance >= Math.abs(current.dy) * swipeAxisRatio &&
        (distance >= swipeCommitDistance ||
          (distance >= swipeFlingDistance && speed >= swipeFlingSpeed));
      // Begin the committed motion before JS updates the selected row.
      // The layout effect still reconciles recycled or covered rows.
      if (commit) swipeOwner.value = revealed ? null : thread.stableId;
      snap(
        commit ? (revealed ? 0 : -revealWidth) : settledOffset,
        event.canceled ? 0 : event.velocityX,
      );
      if (commit) scheduleOnRN(reportReveal, !revealed);
    },
    onFinalize: clearSwipe,
  });
  const rowSwipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const visibleActionWidth = useDerivedValue(() =>
    Math.max(
      0,
      Math.min(
        actionWidth,
        -translateX.value / conversationSwipeActions.length,
      ),
    ),
  );

  return {
    actionWidth,
    revealWidth,
    rowSwipe,
    rowSwipeStyle,
    visibleActionWidth,
  };
}
