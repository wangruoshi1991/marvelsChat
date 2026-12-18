import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Language } from '../models/language';
import { textFor } from '../shared/i18n';
import type { ThemeColors } from '../shared/theme';
import { fontSizes, radii, spaces } from '../shared/theme/tokens';
import { useSystemReduceMotion } from '../shared/useReduceMotion';

type LaunchAnimationProps = {
  palette: ThemeColors;
  language: Language;
  showIntro: boolean;
  isRestoring: boolean;
  onDismiss: () => void;
};

const launchEasing = Easing.out(Easing.cubic);

function LaunchLine({
  text,
  index,
  emphasis,
  color,
  animate,
  waiting,
}: {
  text: string;
  index: number;
  emphasis: boolean;
  color: string;
  animate: boolean;
  waiting: boolean;
}) {
  const progress = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: animate ? progress.value : Number(!waiting),
    transform: [{ translateY: animate ? 6 * (1 - progress.value) : 0 }],
  }));

  useLayoutEffect(() => {
    if (!animate) return;
    progress.value = 0;
    progress.value = withDelay(
      100 + index * 310,
      withTiming(1, {
        duration: 440,
        easing: launchEasing,
        reduceMotion: ReduceMotion.Never,
      }),
      ReduceMotion.Never,
    );
    return () => cancelAnimation(progress);
  }, [animate, index, progress]);

  return (
    <Animated.Text
      testID={`launch-line-${index}`}
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        s.line,
        index === 0 && s.name,
        emphasis && s.emphasis,
        { color },
        style,
      ]}
    >
      {text}
    </Animated.Text>
  );
}

export function LaunchAnimation({
  palette,
  language,
  showIntro,
  isRestoring,
  onDismiss,
}: LaunchAnimationProps) {
  const reduceMotion = useSystemReduceMotion();
  const animate = showIntro && reduceMotion === false;
  const waiting = showIntro && reduceMotion === null;
  const overlayOpacity = useSharedValue(1);
  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));
  const dismissed = useRef(false);
  const lines =
    language === 'en'
      ? ['Miaoxun,', 'your digital identity', 'growing with you']
      : ['妙讯，', '与你一起成长的', '数字身份'];

  useLayoutEffect(() => {
    if (showIntro || isRestoring || dismissed.current) return;
    let current = true;
    const dismiss = () => {
      if (!current || dismissed.current) return;
      dismissed.current = true;
      onDismiss();
    };
    if (reduceMotion !== false) {
      dismiss();
      return;
    }
    overlayOpacity.value = withTiming(
      0,
      { duration: 240, easing: launchEasing, reduceMotion: ReduceMotion.Never },
      finished => {
        if (finished) scheduleOnRN(dismiss);
      },
    );
    return () => {
      current = false;
      cancelAnimation(overlayOpacity);
    };
  }, [isRestoring, onDismiss, overlayOpacity, reduceMotion, showIntro]);

  return (
    <Animated.View
      testID="launch-overlay"
      accessibilityViewIsModal
      style={[s.overlay, { backgroundColor: palette.surface }, overlayStyle]}
    >
      <View style={s.content}>
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={textFor(
            language,
            '妙讯，与你一起成长的数字身份',
            'Miaoxun, your digital identity growing with you',
          )}
          style={s.copy}
        >
          {lines.map((line, index) => (
            <LaunchLine
              key={index}
              text={line}
              index={index}
              emphasis={index === lines.length - 1}
              color={palette.text}
              animate={animate}
              waiting={waiting}
            />
          ))}
        </View>
        {isRestoring && (
          <View style={s.sync}>
            <Text
              accessibilityLiveRegion="polite"
              style={[s.status, { color: palette.secondaryText }]}
            >
              {textFor(
                language,
                '正在同步真实账号空间',
                'Syncing your real account space',
              )}
            </Text>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={s.dots}
            >
              {[1, 0.68, 0.38].map(opacity => (
                <View
                  key={opacity}
                  style={[s.dot, { backgroundColor: palette.mint, opacity }]}
                />
              ))}
            </View>
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    zIndex: 100,
  },
  content: { alignSelf: 'stretch' },
  copy: { gap: spaces.space8 },
  line: {
    fontSize: fontSizes.size22,
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  name: { fontSize: fontSizes.size28, fontWeight: '700' },
  emphasis: {
    fontSize: fontSizes.size30,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sync: {
    position: 'absolute',
    top: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    marginTop: spaces.space24,
    gap: 14,
  },
  status: { fontSize: fontSizes.size13, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: radii.radius4 },
});
