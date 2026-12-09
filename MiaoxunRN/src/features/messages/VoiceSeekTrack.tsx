import React, {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  useLongPressGesture,
  usePanGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { singleTouch } from '../../shared/gestures/singleTouch';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { aiAssistLongPressDelayMs } from '../assist/AIAssistGestureSurface';
import type { AIAssistPoint } from '../assist/aiAssistTypes';
import type { Language } from '../session/sessionTypes';
import { chatMessageToolsPressProps } from './chatMessageTools';

const emptyTrack = Array<number>(32).fill(0);
const holdMovement = 8;
const scrollMovement = 12;

const clamp = (value: number) => {
  'worklet';
  return Math.max(0, Math.min(1, value));
};

const isVerticalScroll = (dx: number, dy: number) => {
  'worklet';
  return Math.abs(dy) > scrollMovement && Math.abs(dy) > Math.abs(dx);
};
const elapsedLabel = (milliseconds: number) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};

type Drag = {
  x: number;
  y: number;
  localX: number;
  width: number;
  identifier: number;
  handlerTag: number;
  moved: boolean;
  active: boolean;
};

export function VoiceSeekTrack({
  canSeek,
  durationMs,
  positionMs,
  waveform,
  palette,
  language,
  durationLabel,
  showElapsed,
  largeText = false,
  onSeek,
  onLongPress,
}: {
  canSeek: boolean;
  durationMs: number;
  positionMs: number;
  waveform: number[];
  palette: ThemeColors;
  language: Language;
  durationLabel: string;
  showElapsed: boolean;
  largeText?: boolean;
  onSeek: (fraction: number) => Promise<void>;
  onLongPress?: (point?: AIAssistPoint) => void;
}) {
  const [previewElapsed, setPreviewElapsed] = useState<number | null>(null);
  const measuredWidth = useRef(0);
  const width = useSharedValue(0);
  const drag = useSharedValue<Drag | null>(null);
  const preview = useSharedValue<number | null>(null);
  const latest = useRef({ canSeek, onSeek, onLongPress });
  latest.current = { canSeek, onSeek, onLongPress };
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const clear = () => {
    'worklet';
    drag.value = null;
    preview.value = null;
  };
  useLayoutEffect(() => {
    if (canSeek) return;
    drag.value = null;
    preview.value = null;
    setPreviewElapsed(null);
  }, [canSeek, drag, preview]);

  const seek = useCallback((fraction: number) => {
    if (mounted.current && latest.current.canSeek)
      latest.current.onSeek(fraction);
  }, []);
  const reportElapsed = useCallback((elapsed: number | null) => {
    if (mounted.current && (elapsed === null || latest.current.canSeek))
      setPreviewElapsed(elapsed);
  }, []);
  const openTools = useCallback((point: AIAssistPoint) => {
    if (mounted.current && latest.current.canSeek)
      latest.current.onLongPress?.(point);
  }, []);
  const dragGesture = usePanGesture({
    testID: 'voice-seek-drag',
    enabled: canSeek,
    manualActivation: true,
    onTouchesDown: event => {
      'worklet';
      const touch = event.allTouches[0];
      const trackWidth = width.value;
      if (
        drag.value ||
        event.numberOfTouches !== 1 ||
        !touch ||
        !Number.isFinite(touch.x) ||
        !Number.isFinite(touch.absoluteX) ||
        !Number.isFinite(touch.absoluteY) ||
        trackWidth <= 0
      ) {
        clear();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      drag.value = {
        x: touch.absoluteX,
        y: touch.absoluteY,
        localX: touch.x,
        width: trackWidth,
        identifier: touch.id,
        handlerTag: event.handlerTag,
        moved: false,
        active: false,
      };
      preview.value = clamp(touch.x / trackWidth);
    },
    onTouchesMove: event => {
      'worklet';
      const gesture = drag.value;
      if (!gesture) return;
      const touch = event.allTouches[0];
      if (
        event.numberOfTouches !== 1 ||
        !touch ||
        touch.id !== gesture.identifier ||
        !Number.isFinite(touch.absoluteX) ||
        !Number.isFinite(touch.absoluteY)
      ) {
        clear();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = touch.absoluteX - gesture.x;
      const dy = touch.absoluteY - gesture.y;
      if (isVerticalScroll(dx, dy)) {
        clear();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const crossed = Math.hypot(dx, dy) > holdMovement;
      const shouldActivate =
        !gesture.active && crossed && Math.abs(dx) >= Math.abs(dy);
      if (shouldActivate || (!gesture.moved && crossed))
        drag.value = {
          ...gesture,
          active: gesture.active || shouldActivate,
          moved: true,
        };
      preview.value = clamp((gesture.localX + dx) / gesture.width);
      if (shouldActivate) GestureStateManager.activate(event.handlerTag);
    },
    onTouchesUp: event => {
      'worklet';
      const gesture = drag.value;
      if (!gesture) return;
      clear();
      const touch = event.changedTouches[0];
      if (
        event.numberOfTouches === 0 &&
        event.changedTouches.length === 1 &&
        touch?.id === gesture.identifier &&
        Number.isFinite(touch.absoluteX) &&
        Number.isFinite(touch.absoluteY) &&
        !isVerticalScroll(
          touch.absoluteX - gesture.x,
          touch.absoluteY - gesture.y,
        )
      )
        scheduleOnRN(
          seek,
          clamp((gesture.localX + touch.absoluteX - gesture.x) / gesture.width),
        );
    },
    onTouchesCancel: clear,
    onFinalize: clear,
  });
  const holdGesture = useLongPressGesture({
    testID: 'voice-seek-hold',
    enabled: canSeek && Boolean(onLongPress),
    numberOfPointers: 1,
    minDuration: aiAssistLongPressDelayMs,
    maxDistance: holdMovement,
    shouldCancelWhenOutside: false,
    onActivate: () => {
      'worklet';
      const origin = drag.value;
      if (!origin || origin.moved) return;
      clear();
      GestureStateManager.fail(origin.handlerTag);
      scheduleOnRN(openTools, { x: origin.x, y: origin.y });
    },
  });
  const gesture = useSimultaneousGestures(dragGesture, holdGesture);
  const actual = durationMs > 0 ? clamp(positionMs / durationMs) : 0;
  const progress = useDerivedValue(() => preview.value ?? actual, [actual]);
  // The waveform updates for every UI-thread move. Text only needs the
  // displayed whole second, and keeps the existing RN Text layout.
  useAnimatedReaction(
    () => {
      'worklet';
      return preview.value === null
        ? null
        : Math.floor((preview.value * durationMs) / 1000) * 1000;
    },
    (elapsed, previous) => {
      'worklet';
      if (elapsed !== previous) scheduleOnRN(reportElapsed, elapsed);
    },
    [durationMs],
  );
  const hasWaveform = waveform.length === 32;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const toolsPressProps =
    onLongPress && chatMessageToolsPressProps(language, () => onLongPress());
  return (
    <GestureDetector gesture={gesture}>
      <View
        testID="chat-voice-seek"
        style={s.track}
        onLayout={event => {
          measuredWidth.current = event.nativeEvent.layout.width;
          width.value = measuredWidth.current;
        }}
        // The enclosing Pressable also plays audio and opens tools. Keep its
        // tap/hold handlers out of a seek, while allowing the list to scroll.
        onStartShouldSetResponder={event =>
          canSeek && measuredWidth.current > 0 && Boolean(singleTouch(event))
        }
        onResponderGrant={() => false}
        onResponderTerminationRequest={() => true}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('语音播放进度', 'Voice playback position')}
        accessibilityHint={
          canSeek
            ? t(
                '上下轻扫前进或后退五秒',
                'Swipe up or down to move five seconds',
              )
            : t('播放后可调整进度', 'Start playback to adjust position')
        }
        accessibilityState={{ disabled: !canSeek }}
        accessibilityValue={{
          min: 0,
          max: Math.ceil(durationMs / 1000),
          now: Math.max(
            0,
            Math.min(
              Math.ceil(durationMs / 1000),
              Math.floor(positionMs / 1000),
            ),
          ),
          text: elapsedLabel(positionMs) + ' / ' + durationLabel,
        }}
        accessibilityActions={
          canSeek
            ? [
                { name: 'increment' },
                { name: 'decrement' },
                ...(toolsPressProps?.accessibilityActions ?? []),
              ]
            : []
        }
        onAccessibilityAction={event => {
          if (!latest.current.canSeek || durationMs <= 0) return;
          const action = event.nativeEvent.actionName;
          if (action !== 'increment' && action !== 'decrement') {
            toolsPressProps?.onAccessibilityAction?.(event);
            return;
          }
          latest.current.onSeek(
            clamp(
              (positionMs + (action === 'increment' ? 5000 : -5000)) /
                durationMs,
            ),
          );
        }}
      >
        <View
          style={s.waveform}
          pointerEvents="none"
          testID={
            hasWaveform ? 'chat-voice-waveform' : 'chat-voice-empty-track'
          }
        >
          {(hasWaveform ? waveform : emptyTrack).map((value, index) => (
            <WaveformBar
              key={index}
              index={index}
              progress={progress}
              height={hasWaveform ? 3 + Math.sqrt(value) * 23 : 14}
              playedColor={palette.mint}
              remainingColor={palette.secondaryText}
              remainingOpacity={hasWaveform ? 0.45 : 0.38}
            />
          ))}
        </View>
        <Text
          testID="chat-voice-time"
          pointerEvents="none"
          numberOfLines={largeText ? undefined : 1}
          style={[s.duration, { color: palette.secondaryText }]}
        >
          {showElapsed || (canSeek && previewElapsed !== null)
            ? elapsedLabel((canSeek ? previewElapsed : null) ?? positionMs) +
              (largeText ? ' /\n' : ' / ')
            : largeText
            ? '\n'
            : ''}
          {durationLabel}
        </Text>
      </View>
    </GestureDetector>
  );
}

const WaveformBar = memo(function AnimatedWaveformBar({
  index,
  progress,
  height,
  playedColor,
  remainingColor,
  remainingOpacity,
}: {
  index: number;
  progress: SharedValue<number>;
  height: number;
  playedColor: string;
  remainingColor: string;
  remainingOpacity: number;
}) {
  const playedStyle = useAnimatedStyle(() => {
    const played = index / 32 < progress.value;
    return {
      opacity: played ? 1 : remainingOpacity,
      backgroundColor: played ? playedColor : remainingColor,
    };
  });
  return <Animated.View style={[s.bar, { height }, playedStyle]} />;
});

const s = StyleSheet.create({
  track: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    justifyContent: 'center',
    gap: 2,
  },
  waveform: { height: 27, flexDirection: 'row', alignItems: 'center', gap: 1 },
  bar: { flex: 1, borderRadius: 2 },
  duration: { fontSize: 11, fontVariant: ['tabular-nums'] },
});
