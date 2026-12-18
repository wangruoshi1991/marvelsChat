import { isXunScheme } from '../../shared/theme/schemes';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type KeyboardMetrics,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { textFor } from '../../shared/i18n';
import { ChatPageStatusBar, ChatPageSurface } from './ChatPageSurface';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { androidKeyboardOverlap } from './keyboardGeometry';
import type { ChatAttachmentReviewProps } from './chat/chatAttachmentReviewTypes';
import { reviewStyles as s } from './chat/chatAttachmentReviewStyles';
import { PhotoReviewSequence } from './chat/ChatPhotoReviewSequence';
import {
  LocationReview,
  useChatLocationReview,
} from './chat/ChatLocationReviewScroll';
import { AttachmentReviewList } from './chat/ChatAttachmentReviewList';
import { AttachmentReviewFooter } from './chat/ChatAttachmentReviewFooter';

export type { ChatAttachmentReviewProps } from './chat/chatAttachmentReviewTypes';

export function ChatAttachmentReviewScreen({
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
  reduceMotion,
  onClose,
  ...props
}: ChatAttachmentReviewProps & {
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation =
    useNavigation<
      NativeStackNavigationProp<Record<string, object | undefined>>
    >();
  const focused = useIsFocused();
  const closing = useRef(false);
  const panelBack = useRef<(() => void) | undefined>(undefined);
  const registerBack = useCallback((back?: () => void) => {
    panelBack.current = back;
  }, []);
  const baseStatusBar = isXunScheme(props.palette.scheme) ? 'dark' : 'light';
  const setStatusBar = useCallback(
    (style?: 'dark' | 'light') => {
      if (Platform.OS === 'ios')
        navigation.setOptions({ statusBarStyle: style ?? baseStatusBar });
    },
    [baseStatusBar, navigation],
  );
  const close = () => {
    if (closing.current || !navigation.isFocused() || onClose() === false)
      return;
    closing.current = true;
    if (navigation.isFocused()) navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else if (navigation.isFocused() && !callOwnsBack) panelBack.current?.();
  });
  useAndroidEscape(focused && !callOwnsBack, () => panelBack.current?.());
  return (
    <SafeAreaProvider>
      <ChatPageStatusBar.Provider value={setStatusBar}>
        <ChatAttachmentReview
          {...props}
          onClose={close}
          reduceMotion={reduceMotion}
          callOwnsBack={callOwnsBack}
          onBackActionChange={registerBack}
        />
      </ChatPageStatusBar.Provider>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function ChatAttachmentReview(
  props: ChatAttachmentReviewProps & {
    reduceMotion: boolean;
    callOwnsBack?: boolean;
    onBackActionChange?: (onBack?: () => void) => void;
  },
) {
  const {
    language,
    palette,
    items,
    photoSelection = false,
    onRemove,
    onRetakePhoto,
    choosing = false,
    busy,
    onClose,
    onOverlayBack,
    children,
    callOwnsBack = false,
    reduceMotion,
    onBackActionChange,
  } = props;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const locked = busy || choosing;

  const lookup = useChatLocationReview(props, locked);
  const { locationKey, location, blocked, lookupStatus } = lookup;
  const reviewFrame = useRef<View>(null);
  const androidKeyboardFrame = useRef<KeyboardMetrics | undefined>(undefined);
  const [androidInset, setAndroidInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || (!photoSelection && !locationKey)) return;
    let measurement = 0;
    const measure = (metrics: KeyboardMetrics | undefined) => {
      androidKeyboardFrame.current = metrics;
      const frame = reviewFrame.current;
      const request = ++measurement;
      if (!metrics || !frame) {
        setAndroidInset(0);
        return;
      }
      frame.measureInWindow((_x, y, _width, height) => {
        if (request === measurement)
          setAndroidInset(androidKeyboardOverlap(metrics, y + height));
      });
    };
    const show = Keyboard.addListener('keyboardDidShow', event =>
      measure(event.endCoordinates),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () =>
      measure(undefined),
    );
    measure(Keyboard.metrics());
    return () => {
      measurement++;
      androidKeyboardFrame.current = undefined;
      show.remove();
      hide.remove();
    };
  }, [locationKey, photoSelection]);
  const close = useCallback(() => {
    if (locked || callOwnsBack) return;
    if (Platform.OS === 'android' && androidKeyboardFrame.current) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  }, [callOwnsBack, locked, onClose]);
  const back = callOwnsBack ? undefined : onOverlayBack ?? close;
  useLayoutEffect(() => {
    onBackActionChange?.(back);
    return () => onBackActionChange?.(undefined);
  }, [back, onBackActionChange]);
  return (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={back ?? close}
      backGestureEnabled={!callOwnsBack && (!!onOverlayBack || !locked)}
      reduceMotion={reduceMotion}
      testID="chat-attachment-review"
    >
      <KeyboardAvoidingView
        style={s.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        accessibilityElementsHidden={!!children}
        importantForAccessibility={children ? 'no-hide-descendants' : 'auto'}
      >
        <View
          ref={reviewFrame}
          testID="chat-attachment-keyboard-frame"
          style={[
            s.screen,
            androidInset ? { paddingBottom: androidInset } : undefined,
          ]}
        >
          <View style={[s.header, { borderBottomColor: palette.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('返回聊天', 'Return to chat')}
              disabled={locked}
              onPress={close}
              style={s.hit}
            >
              <ArrowLeft color={palette.text} size={22} />
            </Pressable>
            <Text
              accessibilityRole="header"
              style={[s.title, { color: palette.text }]}
            >
              {location
                ? t('确认发送位置', 'Confirm location')
                : photoSelection
                ? t('照片预览', 'Review photos')
                : t('发送预览', 'Review attachments')}
            </Text>
            <View style={s.hit} />
          </View>
          {photoSelection ? (
            <PhotoReviewSequence
              removeStyle={mediaStyles.removePhoto}
              removeIconColor="#FFFFFF"
              {...{ items, palette, t, locked, onRemove, onRetakePhoto }}
            />
          ) : location ? (
            <LocationReview
              review={props}
              lookup={lookup}
              location={location}
              locked={locked}
            />
          ) : (
            <AttachmentReviewList
              review={props}
              locked={locked}
              videoStyle={mediaStyles.video}
            />
          )}
          <AttachmentReviewFooter
            review={props}
            locked={locked}
            blocked={blocked}
            hasLocation={!!location}
            addressUnavailable={lookupStatus === 'unavailable'}
            checkColor="#092522"
            sendTextStyle={mediaStyles.sendText}
          />
        </View>
      </KeyboardAvoidingView>
      {children}
    </ChatPageSurface>
  );
}

const mediaStyles = StyleSheet.create({
  removePhoto: {
    position: 'absolute',
    right: 3,
    top: 3,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#13171BC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: { width: '100%', aspectRatio: 1.6, backgroundColor: '#101416' },
  sendText: { color: '#092522', fontSize: 16, fontWeight: '700' },
});
