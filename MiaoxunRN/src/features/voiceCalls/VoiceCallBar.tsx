import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MicOff, Phone, RotateCw } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import {
  canMinimizeVoiceCall,
  type VoiceCallDisplay,
} from './voiceCallPresentation';

/** Coordinates within the available safe movement area, each between 0 and 1. */
export type VoiceCallPosition = { x: number; y: number };
const handleSize = 56;
const margin = 12;
const dragThreshold = 6;
const initialPosition: VoiceCallPosition = { x: 1, y: 1 / 3 };
type MovementBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
type Drag = {
  origin: VoiceCallPosition;
  translationAtActivation: VoiceCallPosition;
  point: VoiceCallPosition;
};

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(max, Math.max(min, value));
};

const normalized = (value?: VoiceCallPosition): VoiceCallPosition => ({
  x: Number.isFinite(value?.x) ? clamp(value!.x, 0, 1) : initialPosition.x,
  y: Number.isFinite(value?.y) ? clamp(value!.y, 0, 1) : initialPosition.y,
});

export function voiceCallDragCrossedThreshold(
  dx: number,
  dy: number,
  numberOfPointers: number,
): boolean {
  'worklet';
  return numberOfPointers === 1 && Math.hypot(dx, dy) > dragThreshold;
}

function clampPoint(point: VoiceCallPosition, bounds: MovementBounds) {
  'worklet';
  return {
    x: clamp(point.x, bounds.left, bounds.right),
    y: clamp(point.y, bounds.top, bounds.bottom),
  };
}

function pointFromPosition(
  position: VoiceCallPosition,
  bounds: MovementBounds,
) {
  'worklet';
  return {
    x: bounds.left + position.x * (bounds.right - bounds.left),
    y: bounds.top + position.y * (bounds.bottom - bounds.top),
  };
}

function positionFromPoint(point: VoiceCallPosition, bounds: MovementBounds) {
  'worklet';
  return {
    x:
      bounds.right > bounds.left
        ? clamp((point.x - bounds.left) / (bounds.right - bounds.left), 0, 1)
        : 0,
    y:
      bounds.bottom > bounds.top
        ? clamp((point.y - bounds.top) / (bounds.bottom - bounds.top), 0, 1)
        : 0,
  };
}

function translatedPoint(
  drag: Drag,
  translationX: number,
  translationY: number,
  bounds: MovementBounds,
) {
  'worklet';
  return clampPoint(
    {
      x: drag.origin.x + translationX - drag.translationAtActivation.x,
      y: drag.origin.y + translationY - drag.translationAtActivation.y,
    },
    bounds,
  );
}

/** Absolute overlay; only the small handle intercepts touches, never the page. */
export function VoiceCallBar({
  display,
  palette,
  language,
  onRestore,
  position,
  onPositionChange,
  topInset = true,
}: {
  display: VoiceCallDisplay | null;
  palette: ThemeColors;
  language: Language;
  onRestore: () => void;
  position?: VoiceCallPosition;
  onPositionChange?: (position: VoiceCallPosition) => void;
  topInset?: boolean;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [frame, setFrame] = useState<{ width: number; height: number }>();
  const width = frame?.width ?? window.width;
  const height = frame?.height ?? window.height;
  const left = Math.min(insets.left + margin, Math.max(0, width - handleSize));
  const right = Math.max(left, width - insets.right - margin - handleSize);
  const top = Math.min(
    (topInset ? insets.top : 0) + margin,
    Math.max(0, height - handleSize),
  );
  const bottom = Math.max(top, height - insets.bottom - margin - handleSize);

  const bounds = useSharedValue({ left, right, top, bottom });
  const savedPosition = useSharedValue(normalized(position));
  const touchStart = useSharedValue<VoiceCallPosition>({ x: 0, y: 0 });
  const drag = useSharedValue<Drag | null>(null);
  const dragged = useSharedValue(false);
  const positionX = position?.x;
  const positionY = position?.y;

  useLayoutEffect(() => {
    bounds.value = { left, right, top, bottom };
  }, [bounds, left, right, top, bottom]);
  useLayoutEffect(() => {
    if (positionX !== undefined && positionY !== undefined)
      savedPosition.value = normalized({ x: positionX, y: positionY });
  }, [positionX, positionY, savedPosition]);

  const latestOnPositionChange = useRef(onPositionChange);
  latestOnPositionChange.current = onPositionChange;
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const reportPosition = useCallback((next: VoiceCallPosition) => {
    if (mounted.current) latestOnPositionChange.current?.(next);
  }, []);

  const gesture = usePanGesture({
    testID: 'voice-call-drag',
    manualActivation: true,
    onBegin: event => {
      'worklet';
      dragged.value = false;
      touchStart.value = { x: event.absoluteX, y: event.absoluteY };
    },
    onTouchesMove: event => {
      'worklet';
      const touch = event.allTouches[0];
      if (
        !dragged.value &&
        touch &&
        voiceCallDragCrossedThreshold(
          touch.absoluteX - touchStart.value.x,
          touch.absoluteY - touchStart.value.y,
          event.numberOfTouches,
        )
      )
        GestureStateManager.activate(event.handlerTag);
    },
    onActivate: event => {
      'worklet';
      dragged.value = true;
      const origin = pointFromPosition(savedPosition.value, bounds.value);
      drag.value = {
        origin,
        translationAtActivation: {
          x: event.translationX,
          y: event.translationY,
        },
        point: origin,
      };
    },
    onUpdate: event => {
      'worklet';
      const active = drag.value;
      if (!active || event.numberOfPointers !== 1) return;
      drag.value = {
        ...active,
        point: translatedPoint(
          active,
          event.translationX,
          event.translationY,
          bounds.value,
        ),
      };
    },
    onDeactivate: event => {
      'worklet';
      const active = drag.value;
      if (!active) return;
      const area = bounds.value;
      const point = event.canceled
        ? active.point
        : translatedPoint(active, event.translationX, event.translationY, area);
      const next = positionFromPoint(point, area);
      savedPosition.value = next;
      drag.value = null;
      scheduleOnRN(reportPosition, next);
    },
  });

  const handlePosition = useAnimatedStyle(() => {
    const area = bounds.value;
    const point = drag.value?.point;
    const { x, y } = point
      ? clampPoint(point, area)
      : pointFromPosition(savedPosition.value, area);
    return { transform: [{ translateX: x }, { translateY: y }] };
  });

  if (!display || !canMinimizeVoiceCall(display)) return null;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const status =
    display.phase === 'connecting'
      ? t('正在恢复连接', 'Reconnecting')
      : t('通话中', 'In call');
  const microphone = display.muted
    ? t('麦克风已静音', 'Microphone muted')
    : t('麦克风已开启', 'Microphone on');
  const Icon =
    display.phase === 'connecting' ? RotateCw : display.muted ? MicOff : Phone;
  const moveActions = [
    {
      name: 'move-left',
      label: t('向左移动', 'Move left'),
      dx: -handleSize,
      dy: 0,
    },
    {
      name: 'move-right',
      label: t('向右移动', 'Move right'),
      dx: handleSize,
      dy: 0,
    },
    {
      name: 'move-up',
      label: t('向上移动', 'Move up'),
      dx: 0,
      dy: -handleSize,
    },
    {
      name: 'move-down',
      label: t('向下移动', 'Move down'),
      dx: 0,
      dy: handleSize,
    },
  ];
  // Android native Modals live in a separate touch root.
  const Overlay = Platform.OS === 'android' ? GestureHandlerRootView : View;
  return (
    <Overlay
      testID="voice-call-floating-overlay"
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={event => {
        const { width: nextWidth, height: nextHeight } =
          event.nativeEvent.layout;
        if (nextWidth > 0 && nextHeight > 0)
          setFrame(previous =>
            previous?.width === nextWidth && previous.height === nextHeight
              ? previous
              : { width: nextWidth, height: nextHeight },
          );
      }}
    >
      <GestureDetector gesture={gesture}>
        <Animated.View
          testID="voice-call-handle-position"
          style={[s.position, handlePosition]}
        >
          <Pressable
            testID="voice-call-bar"
            accessibilityRole="button"
            accessibilityLabel={`${status}，${display.peerName}，${microphone}`}
            accessibilityHint={t(
              '点按返回通话控制；可拖动悬浮按钮',
              'Tap to return to call controls. Drag to reposition.',
            )}
            accessibilityActions={[
              {
                name: 'activate',
                label: t('返回通话控制', 'Return to call controls'),
              },
              ...moveActions.map(({ name, label }) => ({ name, label })),
            ]}
            onAccessibilityAction={event => {
              const { actionName } = event.nativeEvent;
              if (actionName === 'activate') {
                onRestore();
                return;
              }
              const action = moveActions.find(
                ({ name }) => name === actionName,
              );
              if (!action) return;
              const area = bounds.value;
              const point = pointFromPosition(savedPosition.value, area);
              const moved = clampPoint(
                { x: point.x + action.dx, y: point.y + action.dy },
                area,
              );
              if (moved.x === point.x && moved.y === point.y) return;
              const next = positionFromPoint(moved, area);
              savedPosition.value = next;
              reportPosition(next);
            }}
            onPress={() => {
              if (!dragged.value) onRestore();
            }}
            style={[
              s.handle,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                shadowColor: palette.shadow,
              },
            ]}
          >
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <Icon size={25} color={palette.mint} />
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Overlay>
  );
}
const s = StyleSheet.create({
  position: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: handleSize,
    height: handleSize,
  },
  handle: {
    width: handleSize,
    height: handleSize,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
});
