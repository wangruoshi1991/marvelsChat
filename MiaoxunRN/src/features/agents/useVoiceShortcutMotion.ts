import { useLayoutEffect, useRef } from 'react';
import {
  cancelAnimation,
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  easeOutCss,
  entranceCurve,
  radialCurve,
} from '../../shared/useReduceMotion';

type Point = { x: number; y: number };
type Options = {
  active: boolean;
  tone: 'miao' | 'xun';
  expanded: boolean;
  menuVisible: boolean;
  statusShown: boolean;
  cancelPreview: boolean;
  pulsing: boolean;
  reduceMotion: boolean;
  options: readonly Point[];
  onExit: () => void;
};

const ease = Easing.bezier(0.25, 0.1, 0.25, 1);
const radial = Easing.bezier(...radialCurve);
const entrance = Easing.bezier(...entranceCurve);
const pulseEase = Easing.bezier(...easeOutCss);
const cancelEase = Easing.out(Easing.quad);
const reduceMotionNever = ReduceMotion.Never;

function useOptionStyle(
  { x, y }: Point,
  fade: SharedValue<number>,
  slide: SharedValue<number>,
) {
  return useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { translateX: slide.value * x },
      { translateY: slide.value * y },
      { scale: interpolate(slide.value, [0, 1], [0.42, 1]) },
    ],
  }));
}

function usePulseStyle(progress: SharedValue<number>) {
  return useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.8, 0]),
    transform: [
      { rotate: '45deg' },
      { scale: interpolate(progress.value, [0, 1], [0.82, 1.38]) },
    ],
  }));
}

export function useVoiceShortcutMotion({
  active,
  tone,
  expanded,
  menuVisible,
  statusShown,
  cancelPreview,
  pulsing,
  reduceMotion,
  options,
  onExit,
}: Options) {
  const fade = useSharedValue(0);
  const slide = useSharedValue(0);
  const lastFade = useSharedValue(0);
  const lastSlide = useSharedValue(0);
  const statusFade = useSharedValue(0);
  const statusSlide = useSharedValue(0);
  const cancel = useSharedValue(0);
  const pulse = useSharedValue(0);
  const delayedPulse = useSharedValue(0);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const xun = tone === 'xun';

  useLayoutEffect(() => {
    const visible = active && menuVisible;
    const target = visible && expanded ? 1 : 0;
    if (!visible || reduceMotion) {
      fade.value = target;
      slide.value = target;
      lastFade.value = target;
      lastSlide.value = target;
      if (visible && !expanded) onExitRef.current();
      return;
    }

    let current = true;
    const finishExit = () => {
      if (current) onExitRef.current();
    };
    const completed = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(finishExit);
    };
    const fadeConfig = {
      duration: xun ? 180 : 130,
      easing: ease,
      reduceMotion: reduceMotionNever,
    };
    const slideConfig = {
      duration: xun ? 380 : 220,
      easing: radial,
      reduceMotion: reduceMotionNever,
    };
    fade.value = withTiming(target, fadeConfig);
    slide.value = withTiming(target, slideConfig);
    const lastFadeAnimation = withTiming(target, fadeConfig);
    const lastSlideAnimation = withTiming(
      target,
      slideConfig,
      expanded ? undefined : completed,
    );
    lastFade.value = xun
      ? withDelay(35, lastFadeAnimation, reduceMotionNever)
      : lastFadeAnimation;
    lastSlide.value = xun
      ? withDelay(35, lastSlideAnimation, reduceMotionNever)
      : lastSlideAnimation;
    return () => {
      current = false;
      cancelAnimation(fade);
      cancelAnimation(slide);
      cancelAnimation(lastFade);
      cancelAnimation(lastSlide);
    };
  }, [
    active,
    expanded,
    fade,
    lastFade,
    lastSlide,
    menuVisible,
    reduceMotion,
    slide,
    xun,
  ]);

  useLayoutEffect(() => {
    const target = active && statusShown ? 1 : 0;
    statusFade.value =
      target && !reduceMotion
        ? withTiming(1, {
            duration: 220,
            easing: ease,
            reduceMotion: reduceMotionNever,
          })
        : target;
    statusSlide.value =
      target && !reduceMotion
        ? withTiming(1, {
            duration: 280,
            easing: entrance,
            reduceMotion: reduceMotionNever,
          })
        : target;
    return () => {
      cancelAnimation(statusFade);
      cancelAnimation(statusSlide);
    };
  }, [active, reduceMotion, statusFade, statusShown, statusSlide]);

  useLayoutEffect(() => {
    const target = cancelPreview ? 1 : 0;
    cancel.value =
      active && statusShown && !reduceMotion
        ? withTiming(target, {
            duration: 150,
            easing: cancelEase,
            reduceMotion: reduceMotionNever,
          })
        : target;
    return () => cancelAnimation(cancel);
  }, [active, cancel, cancelPreview, reduceMotion, statusShown]);

  useLayoutEffect(() => {
    pulse.value = 0;
    delayedPulse.value = 0;
    if (!active || !pulsing || reduceMotion) return;
    const ring = () =>
      withRepeat(
        withTiming(1, {
          duration: 1450,
          easing: pulseEase,
          reduceMotion: reduceMotionNever,
        }),
        -1,
        false,
        undefined,
        reduceMotionNever,
      );
    pulse.value = ring();
    delayedPulse.value = withDelay(550, ring(), reduceMotionNever);
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(delayedPulse);
    };
  }, [active, delayedPulse, pulse, pulsing, reduceMotion]);

  const statusEntrance = useAnimatedStyle(() => ({
    opacity: statusFade.value,
    transform: [
      { translateY: interpolate(statusSlide.value, [0, 1], [-12, 0]) },
      { scale: interpolate(statusSlide.value, [0, 1], [0.98, 1]) },
    ],
  }));
  const cancelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(cancel.value, [0, 1], [1, 0.62]),
    transform: [{ scale: interpolate(cancel.value, [0, 1], [1, 0.9]) }],
  }));
  const firstOption = useOptionStyle(options[0], fade, slide);
  const secondOption = useOptionStyle(options[1], fade, slide);
  const thirdOption = useOptionStyle(options[2], lastFade, lastSlide);
  const firstPulse = usePulseStyle(pulse);
  const secondPulse = usePulseStyle(delayedPulse);

  return {
    statusEntrance,
    cancelStyle,
    optionStyles: [firstOption, secondOption, thirdOption],
    pulseStyles: [firstPulse, secondPulse],
  };
}
