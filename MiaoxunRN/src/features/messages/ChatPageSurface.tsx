import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
} from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  iosBackEdge,
  useIOSBackGesture,
} from '../../shared/gestures/useIOSBackGesture';

export const ChatPageVisibility = createContext<
  ((change: 1 | -1) => void) | undefined
>(undefined);

type ChatStatusBarStyle = 'light' | 'dark';
export const ChatPageStatusBar = createContext<
  ((style: ChatStatusBarStyle | undefined) => void) | undefined
>(undefined);

export function useChatPageStatusBarOverride(
  style: ChatStatusBarStyle | undefined,
) {
  const setStyle = useContext(ChatPageStatusBar);
  useLayoutEffect(() => {
    if (!setStyle || !style) return;
    setStyle(style);
    return () => setStyle(undefined);
  }, [setStyle, style]);
}

export function ChatPageSurface({
  backgroundColor,
  children,
  onBack,
  testID,
  backGestureEnabled = true,
  reduceMotion,
}: React.PropsWithChildren<{
  backgroundColor: string;
  onBack: () => void;
  testID?: string;
  backGestureEnabled?: boolean;
  reduceMotion: boolean;
}>) {
  const { width } = useWindowDimensions();
  const translateX = useRef(new Animated.Value(0)).current;
  const resetPosition = () => {
    translateX.stopAnimation();
    translateX.setValue(0);
  };
  const edgeBack = useIOSBackGesture({
    enabled: backGestureEnabled,
    reduceMotion,
    translateX,
    width,
    onBack: () => {
      resetPosition();
      onBack();
    },
    onCancel: resetPosition,
  });

  useEffect(() => {
    if (!backGestureEnabled || reduceMotion) {
      translateX.stopAnimation();
      translateX.setValue(0);
    }
  }, [backGestureEnabled, reduceMotion, translateX]);

  return (
    <View style={[styles.frame, { backgroundColor }]}>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onBack}
        style={[styles.frame, { transform: [{ translateX }] }]}
      >
        <SafeAreaView style={styles.frame} testID={testID}>
          {children}
          {Platform.OS === 'ios' && backGestureEnabled ? (
            <View
              {...edgeBack}
              accessible={false}
              importantForAccessibility="no"
              style={iosBackEdge}
            />
          ) : null}
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
});
