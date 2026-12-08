import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Modal,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Screen, ScreenContainer } from 'react-native-screens';
import {
  iosBackEdge,
  useIOSBackGesture,
} from '../../shared/gestures/useIOSBackGesture';
import { useReduceMotion } from '../../shared/useReduceMotion';

export const ChatPageVisibility = createContext<
  ((change: 1 | -1) => void) | undefined
>(undefined);

type ModalStatusBarStyle = 'light' | 'dark';
export const ChatPageStatusBar = createContext<
  ((style: ModalStatusBarStyle | undefined) => void) | undefined
>(undefined);

export function useChatPageStatusBarOverride(
  style: ModalStatusBarStyle | undefined,
) {
  const setStyle = useContext(ChatPageStatusBar);
  useLayoutEffect(() => {
    if (!setStyle || !style) return;
    setStyle(style);
    return () => setStyle(undefined);
  }, [setStyle, style]);
}

type ChatPageModalProps = React.PropsWithChildren<{
  backgroundColor: string;
  onBack: () => void;
  testID?: string;
  visible?: boolean;
  backGestureEnabled?: boolean;
  reduceMotion?: boolean;
  statusBarStyle?: ModalStatusBarStyle;
}>;

export function ChatPageModal({
  visible = true,
  ...props
}: ChatPageModalProps) {
  return visible ? <OpenChatPageModal {...props} /> : null;
}

function OpenChatPageModal({
  backgroundColor,
  children,
  onBack,
  testID,
  backGestureEnabled = true,
  reduceMotion: reduceMotionOverride,
  statusBarStyle,
}: Omit<ChatPageModalProps, 'visible'>) {
  const systemReduceMotion = useReduceMotion();
  const reduceMotion = reduceMotionOverride ?? systemReduceMotion;
  const [statusBarOverride, setStatusBarOverride] =
    useState<ModalStatusBarStyle>();
  const reportVisibility = useContext(ChatPageVisibility);
  useLayoutEffect(() => {
    if (!reportVisibility) return;
    reportVisibility(1);
    return () => reportVisibility(-1);
  }, [reportVisibility]);
  const content = (
    <ChatPageSurface
      backgroundColor={backgroundColor}
      onBack={onBack}
      testID={testID}
      backGestureEnabled={backGestureEnabled}
      reduceMotion={reduceMotion}
    >
      {children}
    </ChatPageSurface>
  );

  return (
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onBack}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
        {Platform.OS === 'ios' && statusBarStyle ? (
          <ChatPageStatusBar.Provider value={setStatusBarOverride}>
            {/* The child controller supplies the style. The modal retains
                its own touch surface for interactive content. */}
            <ScreenContainer pointerEvents="none" style={styles.statusHost}>
              <Screen
                activityState={2}
                statusBarStyle={statusBarOverride ?? statusBarStyle}
              />
            </ScreenContainer>
            {content}
          </ChatPageStatusBar.Provider>
        ) : (
          content
        )}
      </SafeAreaProvider>
    </Modal>
  );
}

export function ChatPageSurface({
  backgroundColor,
  children,
  onBack,
  testID,
  backGestureEnabled = true,
  reduceMotion,
}: Omit<ChatPageModalProps, 'visible' | 'statusBarStyle' | 'reduceMotion'> & {
  reduceMotion: boolean;
}) {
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
  statusHost: { position: 'absolute', width: 0, height: 0 },
});
