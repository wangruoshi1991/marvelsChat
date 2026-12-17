import { isXunScheme } from '../../shared/theme/schemes';
import React, { useCallback, useRef } from 'react';
import {
  type ParamListBase,
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { ChatHeader } from '../../shared/ui';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import {
  ChatPageStatusBar,
  ChatPageSurface,
  useChatPageStatusBarOverride,
} from './ChatPageSurface';
import { ChatPhotoEditor } from './ChatPhotoEditor';
import { ChatAlbumPreview } from './chat/ChatAlbumPreview';
import type {
  AlbumPageProps,
  ChatPhotoAlbumProps,
} from './chat/chatPhotoAlbumTypes';
import { albumStyles as styles } from './chat/chatAlbumStyles';
import { useChatAlbumState } from './chat/useChatAlbumState';
import { useChatAlbumPreview } from './chat/useChatAlbumPreview';
import { ChatAlbumGrid } from './chat/ChatAlbumGrid';
import { ChatAlbumSelection } from './chat/ChatAlbumSelection';
import { ChatAlbumFooter } from './chat/ChatAlbumFooter';

export type { ChatPhotoAlbumProps } from './chat/chatPhotoAlbumTypes';

export function ChatPhotoAlbumScreen({
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
  reduceMotion,
  onClose,
  ...props
}: ChatPhotoAlbumProps & {
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const focused = useIsFocused();
  const closing = useRef(false);
  const back = useRef<(() => void) | undefined>(undefined);
  const baseStatusBar = isXunScheme(props.palette.scheme) ? 'dark' : 'light';
  const setStatusBar = useCallback(
    (style?: 'dark' | 'light') => {
      if (Platform.OS === 'ios')
        navigation.setOptions({ statusBarStyle: style ?? baseStatusBar });
    },
    [baseStatusBar, navigation],
  );
  const close = () => {
    if (closing.current || !navigation.isFocused()) return;
    closing.current = true;
    onClose();
    if (navigation.isFocused()) navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else if (navigation.isFocused() && !callOwnsBack) back.current?.();
  });
  useAndroidEscape(focused && !callOwnsBack, () => back.current?.());
  return (
    <SafeAreaProvider>
      <ChatPageStatusBar.Provider value={setStatusBar}>
        <ChatPhotoAlbum
          {...props}
          onClose={close}
          routeBack={back}
          reduceMotion={reduceMotion}
          callOwnsBack={callOwnsBack}
        />
      </ChatPageStatusBar.Provider>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function ChatPhotoAlbum(props: AlbumPageProps) {
  const {
    palette,
    language,
    limit,
    embeddedBack,
    reduceMotion = true,
    callOwnsBack = false,
  } = props;
  const album = useChatAlbumState(props);
  const {
    editing,
    edits,
    closeEditor,
    t,
    close,
    selected,
    error,
    choosingGroup,
  } = album;
  const preview = useChatAlbumPreview(album, limit);
  const { displayed, applyEdit } = preview;
  const footerTextColor = displayed ? '#FFFFFF' : palette.text;
  const darkChrome = Boolean(displayed || editing);
  useChatPageStatusBarOverride(darkChrome ? 'light' : undefined);
  const content = editing ? (
    <ChatPhotoEditor
      key={editing}
      id={editing}
      initialEdit={edits.current.get(editing)?.edit}
      language={language}
      onCancel={closeEditor}
      onApply={applyEdit}
    />
  ) : (
    <>
      {displayed ? (
        <View style={mediaStyles.previewHeader}>
          {Platform.OS === 'android' ? (
            <StatusBar barStyle="light-content" />
          ) : null}
          <Pressable
            testID="chat-photo-album-back"
            accessibilityRole="button"
            accessibilityLabel={t('返回', 'Back')}
            onPress={close}
            style={mediaStyles.previewBack}
          >
            <ArrowLeft size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={mediaStyles.previewTitle}>
            {t('照片预览', 'Photo preview')}
          </Text>
        </View>
      ) : (
        <ChatHeader
          palette={palette}
          language={language}
          title={t('照片', 'Photos')}
          onBack={close}
          backTestID="chat-photo-album-back"
        />
      )}
      <View style={styles.fill}>
        <ChatAlbumGrid
          album={album}
          palette={palette}
          displayed={displayed}
          badges={mediaStyles}
        />
        {displayed ? (
          <ChatAlbumPreview
            album={album}
            preview={preview}
            displayed={displayed}
            previewStyle={mediaStyles.preview}
            colors={previewColors}
          />
        ) : null}
      </View>
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[
            styles.error,
            { color: palette.rose },
            displayed ? mediaStyles.previewChrome : undefined,
          ]}
        >
          {error}
        </Text>
      )}
      {displayed && selected.length ? (
        <ChatAlbumSelection
          album={album}
          preview={preview}
          strip={mediaStyles}
          thumbnailColor="#FFFFFF"
        />
      ) : null}
      {choosingGroup ? null : (
        <ChatAlbumFooter
          album={album}
          preview={preview}
          options={props}
          footerTextColor={footerTextColor}
          controls={mediaStyles}
          originalCheckColor="#FFFFFF"
          sendingColor="#FFFFFF"
          sendIconColor="#FFFFFF"
        />
      )}
    </>
  );
  const gestureContent =
    Platform.OS === 'android' ? (
      <GestureHandlerRootView style={styles.fill}>
        {content}
      </GestureHandlerRootView>
    ) : (
      content
    );
  return embeddedBack ? (
    <View
      testID="chat-photo-album"
      accessibilityViewIsModal
      onAccessibilityEscape={close}
      style={[
        StyleSheet.absoluteFill,
        displayed || editing
          ? mediaStyles.previewChrome
          : { backgroundColor: palette.background },
      ]}
    >
      {gestureContent}
    </View>
  ) : (
    <ChatPageSurface
      backgroundColor={displayed || editing ? '#000000' : palette.background}
      backGestureEnabled={!editing && !callOwnsBack}
      reduceMotion={reduceMotion}
      onBack={close}
      testID="chat-photo-album"
    >
      {gestureContent}
    </ChatPageSurface>
  );
}

const previewColors = {
  photo: '#FFFFFF',
  edit: '#FFFFFF',
  previous: '#FFFFFF',
  toggleSelection: '#FFFFFF',
  next: '#FFFFFF',
};

const mediaStyles = StyleSheet.create({
  badge: {
    minWidth: 25,
    minHeight: 25,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    backgroundColor: '#00000055',
  },
  badgeSelected: { backgroundColor: '#087A45', borderColor: '#087A45' },
  badgeText: { fontWeight: '700', color: '#FFFFFF', fontSize: 12 },
  send: {
    marginLeft: 'auto',
    minHeight: 44,
    borderRadius: 6,
    paddingHorizontal: 14,
    gap: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#087A45',
  },
  sendText: { color: '#FFFFFF', fontWeight: '700' },
  preview: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  previewChrome: { backgroundColor: '#000000' },
  previewHeader: {
    flexDirection: 'row',
    minHeight: 48,
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
    backgroundColor: '#000000',
  },
  previewBack: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  previewFooter: {
    backgroundColor: '#000000',
    borderColor: '#262626',
  },
  previewSelection: {
    flexGrow: 0,
    flexShrink: 0,
    height: 62,
    backgroundColor: '#000000',
  },
  selectedPhoto: {
    backgroundColor: '#222222',
    width: 48,
    height: 48,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  selectedPhotoActive: { borderColor: '#41D698' },
});
