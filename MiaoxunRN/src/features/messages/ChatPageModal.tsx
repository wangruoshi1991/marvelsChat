import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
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
import {
  iosBackEdge,
  useIOSBackGesture,
} from '../../shared/gestures/useIOSBackGesture';
import { useReduceMotion } from '../../shared/useReduceMotion';

export const ChatPageVisibility = createContext<
  ((change: 1 | -1) => void) | undefined
>(undefined);

type ChatPageModalProps = React.PropsWithChildren<{
  backgroundColor: string;
  onBack: () => void;
  testID?: string;
  visible?: boolean;
  backGestureEnabled?: boolean;
  reduceMotion?: boolean;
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
}: Omit<ChatPageModalProps, 'visible'>) {
  const systemReduceMotion = useReduceMotion();
  const reduceMotion = reduceMotionOverride ?? systemReduceMotion;
  const { width } = useWindowDimensions();
  const translateX = useRef(new Animated.Value(0)).current;
  const reportVisibility = useContext(ChatPageVisibility);
  useLayoutEffect(() => {
    if (!reportVisibility) return;
    reportVisibility(1);
    return () => reportVisibility(-1);
  }, [reportVisibility]);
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
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onBack}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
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
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({ frame: { flex: 1 } });
