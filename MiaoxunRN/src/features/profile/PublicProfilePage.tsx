import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  Animated,
  BackHandler,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ThemeColors } from '../../shared/theme';
import { styles } from '../../shared/styles';
import {
  iosBackEdge,
  useIOSBackGesture,
} from '../../shared/gestures/useIOSBackGesture';

export function PublicProfilePage({
  backLabel,
  voiceCallOverlay,
  children,
  onBack,
  palette,
  reduceMotion,
  title,
  moreAction,
}: React.PropsWithChildren<{
  backLabel: string;
  voiceCallOverlay?: React.ReactNode;
  onBack: () => void;
  palette: ThemeColors;
  reduceMotion: boolean;
  title: string;
  moreAction?: React.ReactNode;
}>) {
  const { width } = useWindowDimensions();
  const translateX = useRef(
    new Animated.Value(reduceMotion ? 0 : width),
  ).current;
  const closing = useRef(false);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const navigation = useMemo(() => {
    function slideTo(offset: number, done?: () => void) {
      Animated.timing(translateX, {
        toValue: offset,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) done?.();
      });
    }
    function close() {
      if (closing.current) return;
      closing.current = true;
      if (reduceMotion) {
        onBackRef.current();
      } else {
        slideTo(width, () => onBackRef.current());
      }
    }
    return {
      close,
      open: () => {
        if (reduceMotion) translateX.setValue(0);
        else slideTo(0);
      },
      reset: () => {
        if (!closing.current && !reduceMotion) slideTo(0);
      },
    };
  }, [reduceMotion, translateX, width]);
  const openOnMount = useRef(navigation.open);
  useEffect(() => {
    openOnMount.current();
    return () => translateX.stopAnimation();
  }, [translateX]);
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          navigation.close();
          return true;
        },
      );
      return () => subscription.remove();
    }, [navigation]),
  );
  const edgeBack = useIOSBackGesture({
    enabled: !closing.current,
    onBack: navigation.close,
    onCancel: navigation.reset,
    reduceMotion,
    translateX,
    width,
  });

  return (
    <SafeAreaProvider>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={navigation.close}
        style={[
          pageStyles.frame,
          {
            backgroundColor: palette.background,
            transform: [{ translateX }],
          },
        ]}
      >
        <SafeAreaView style={pageStyles.frame}>
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              onPress={navigation.close}
              style={pageStyles.backButton}
            >
              <ChevronLeft color={palette.text} size={26} />
            </Pressable>
            <Text
              accessibilityRole="header"
              style={[styles.headerTitle, { color: palette.text }]}
            >
              {title}
            </Text>
            {moreAction ?? <View style={pageStyles.headerSpacer} />}
          </View>
          <View style={pageStyles.frame}>
            {children}
            {Platform.OS === 'ios' ? (
              <View
                {...edgeBack}
                accessible={false}
                importantForAccessibility="no"
                style={iosBackEdge}
              />
            ) : null}
          </View>
          {voiceCallOverlay}
        </SafeAreaView>
      </Animated.View>
    </SafeAreaProvider>
  );
}

const pageStyles = StyleSheet.create({
  frame: { flex: 1 },
  backButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
  },
  headerSpacer: { width: 44 },
});
