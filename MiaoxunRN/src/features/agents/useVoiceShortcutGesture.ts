import { useCallback, useLayoutEffect, useRef } from 'react';
import type { LayoutRectangle } from 'react-native';
import {
  GestureStateManager,
  type TouchData,
  useManualGesture,
} from 'react-native-gesture-handler';
import { useAnimatedProps, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

export type VoiceShortcutAction = 'keyboard' | 'butler' | 'feed';
export type VoiceShortcutTone = 'miao' | 'xun';

const miaoHoldDelay = 400;
const miaoHoldDrift = 24;
const miaoTargetRadius = 32;
const miaoTargetExitPadding = 6;
const xunHoldDelay = 480;
const xunHoldDrift = 14;

// The option centers are relative to the fixed trigger, not the first touch.
export const voiceShortcutOptions = [
  { action: 'keyboard', x: 0, y: -80 },
  { action: 'butler', x: -80, y: 0 },
  { action: 'feed', x: 0, y: 80 },
] as const;

export function voiceShortcutActionAt(
  dx: number,
  dy: number,
  hitRadius = 27,
): VoiceShortcutAction | null {
  'worklet';
  return (
    voiceShortcutOptions.find(
      option => Math.hypot(dx - option.x, dy - option.y) <= hitRadius,
    )?.action ?? null
  );
}

function miaoShortcutActionAt(
  dx: number,
  dy: number,
  current: VoiceShortcutAction | null,
) {
  'worklet';
  const option = voiceShortcutOptions.find(item => item.action === current);
  if (
    option &&
    Math.hypot(dx - option.x, dy - option.y) <=
      miaoTargetRadius + miaoTargetExitPadding
  )
    return option.action;
  return voiceShortcutActionAt(dx, dy, miaoTargetRadius);
}

type End = 'hold' | 'tap' | 'cancel';
type Touch = { origin: TouchData; epoch: number; held: boolean };

type Options = {
  active: boolean;
  canBegin: boolean;
  tone: VoiceShortcutTone;
  optionRadius: number;
  onOpen: () => void;
  onHover: (action: VoiceShortcutAction | null) => void;
  onEnd: (kind: End, action: VoiceShortcutAction | null) => void;
};

export function useVoiceShortcutGesture(options: Options) {
  const { active, canBegin, tone, optionRadius } = options;
  const callbacks = useRef(options);
  callbacks.current = options;
  const scope = useRef(0);
  const mounted = useRef(false);
  const epoch = useSharedValue(0);
  const triggerFrame = useSharedValue<LayoutRectangle | null>(null);
  const touch = useSharedValue<Touch | null>(null);
  const highlight = useSharedValue<VoiceShortcutAction | null>(null);
  const timer = useSharedValue<ReturnType<typeof setTimeout> | null>(null);

  const clearGesture = useCallback(() => {
    'worklet';
    if (timer.value !== null) clearTimeout(timer.value);
    timer.value = null;
    touch.value = null;
    highlight.value = null;
  }, [highlight, timer, touch]);
  const reset = useCallback(() => {
    scheduleOnUI((next: number) => {
      'worklet';
      epoch.value = next;
      clearGesture();
    }, ++scope.current);
  }, [clearGesture, epoch]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reset();
    };
  }, [active, reset, tone]);

  const overlayTouch = useAnimatedProps(() => ({
    pointerEvents: touch.value ? ('auto' as const) : ('box-none' as const),
  }));

  const opened = (owner: number) => {
    if (mounted.current && owner === scope.current) callbacks.current.onOpen();
  };
  const hovered = (owner: number, action: VoiceShortcutAction | null) => {
    if (mounted.current && owner === scope.current)
      callbacks.current.onHover(action);
  };
  const finished = (
    owner: number,
    kind: End,
    action: VoiceShortcutAction | null,
  ) => {
    if (mounted.current && owner === scope.current)
      callbacks.current.onEnd(kind, action);
  };
  const cancel = () => {
    'worklet';
    const previous = touch.value;
    clearGesture();
    if (previous) scheduleOnRN(finished, previous.epoch, 'cancel', null);
  };
  const actionAt = (origin: TouchData, dx: number, dy: number) => {
    'worklet';
    const x = origin.x + dx;
    const y = origin.y + dy;
    return tone === 'miao'
      ? miaoShortcutActionAt(x, y, highlight.value)
      : voiceShortcutActionAt(x, y, optionRadius);
  };

  const gesture = useManualGesture({
    testID: 'voice-shortcut-hold',
    enabled: active,
    shouldCancelWhenOutside: false,
    onTouchesDown: event => {
      'worklet';
      if (!canBegin || event.numberOfTouches !== 1) {
        cancel();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const origin = event.allTouches[0];
      const frame = triggerFrame.value;
      if (
        !origin ||
        !frame ||
        origin.x < frame.x ||
        origin.x > frame.x + frame.width ||
        origin.y < frame.y ||
        origin.y > frame.y + frame.height
      ) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      clearGesture();
      touch.value = {
        origin: {
          ...origin,
          x: origin.x - frame.x - frame.width / 2,
          y: origin.y - frame.y - frame.height / 2,
        },
        epoch: epoch.value,
        held: false,
      };
      const tag = event.handlerTag;
      timer.value = setTimeout(
        () => {
          'worklet';
          timer.value = null;
          if (touch.value) GestureStateManager.activate(tag);
        },
        tone === 'miao' ? miaoHoldDelay : xunHoldDelay,
      );
    },
    onActivate: () => {
      'worklet';
      const previous = touch.value;
      if (!previous) return;
      touch.value = { ...previous, held: true };
      scheduleOnRN(opened, previous.epoch);
    },
    onTouchesMove: event => {
      'worklet';
      const previous = touch.value;
      if (!previous) return;
      const point = event.allTouches[0];
      if (event.numberOfTouches !== 1 || point?.id !== previous.origin.id) {
        cancel();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = point.absoluteX - previous.origin.absoluteX;
      const dy = point.absoluteY - previous.origin.absoluteY;
      if (!previous.held) {
        if (
          Math.hypot(dx, dy) > (tone === 'miao' ? miaoHoldDrift : xunHoldDrift)
        ) {
          clearGesture();
          GestureStateManager.fail(event.handlerTag);
        }
        return;
      }
      const action = actionAt(previous.origin, dx, dy);
      if (action === highlight.value) return;
      highlight.value = action;
      scheduleOnRN(hovered, previous.epoch, action);
    },
    onTouchesUp: event => {
      'worklet';
      const previous = touch.value;
      if (!previous) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const point = event.changedTouches[0];
      if (
        event.numberOfTouches !== 0 ||
        event.changedTouches.length !== 1 ||
        point?.id !== previous.origin.id
      ) {
        cancel();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = point.absoluteX - previous.origin.absoluteX;
      const dy = point.absoluteY - previous.origin.absoluteY;
      if (previous.held) {
        const action = actionAt(previous.origin, dx, dy);
        clearGesture();
        scheduleOnRN(finished, previous.epoch, 'hold', action);
        GestureStateManager.deactivate(event.handlerTag);
      } else {
        clearGesture();
        if (Math.hypot(dx, dy) <= 10)
          scheduleOnRN(finished, previous.epoch, 'tap', null);
        GestureStateManager.fail(event.handlerTag);
      }
    },
    onTouchesCancel: cancel,
    onFinalize: cancel,
  });

  return { gesture, highlight, reset, triggerFrame, overlayTouch };
}
