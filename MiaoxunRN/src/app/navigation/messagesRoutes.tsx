import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Animated, { SlideInRight } from 'react-native-reanimated';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type {
  NativeStackNavigationOptions,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useRouteElements } from '../ChatRouteContext';
import {
  Stack,
  type ChatPageTransitions,
  type OverlayRouteOptions,
  type RootStackParamList,
} from './routes';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { styles } from '../../shared/styles';
import { GroupAnnouncementScreen } from '../../features/messages/ChatGroupAnnouncementSheet';
import { ChatMergedForwardDetail } from '../../features/messages/ChatMergedForward';
import { ChatPageVisibility } from '../../features/messages/ChatPageSurface';
import { ChatAttachmentPreviewContext } from '../../features/messages/chatAttachmentPreviewContext';
import { ChatFilePreviewScreen } from '../../features/messages/ChatFilePreview';
import { ChatImagePreviewScreen } from '../../features/messages/ChatImagePreview';
import { StationPhotoPreviewContext } from '../../features/station/StationPhotoPreview';
import { ChatAttachmentReviewScreen } from '../../features/messages/ChatAttachmentReview';
import { ChatPhotoAlbumScreen } from '../../features/messages/ChatPhotoAlbum';
import {
  ChatPhotoAlbumContext,
  type ChatPhotoAlbumSource,
} from '../../features/messages/ChatPhotoAlbumRegistration';
import {
  ChatAttachmentReviewContext,
  type ChatAttachmentReviewSource,
} from '../../features/messages/ChatAttachmentReviewRegistration';
import {
  ChatForwardContext,
  type ChatForwardSource,
} from '../../features/messages/ChatForwardRegistration';
import { ChatForwardSheet } from '../../features/messages/ChatForwardSheet';
import { ChatVideoPreviewScreen } from '../../features/messages/ChatVideoMessage';
import { ThreadSettingsScreen } from '../../features/messages/ThreadSettingsSheet';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';

const chatSlideIn = SlideInRight.duration(250);

// Chat keeps its own guarded edge swipe until native back has device coverage.
export function ChatBackGuard({
  allowRemoval,
  onBack,
}: {
  allowRemoval: () => boolean;
  onBack: () => void;
}) {
  const navigation = useNavigation();
  usePreventRemove(true, ({ data }) => {
    if (allowRemoval()) navigation.dispatch(data.action);
    else onBack();
  });
  return null;
}

/** Renders the ChatScreen element built by RootScreen. */

function ChatNavScreen({ route }: { route: { key: string } }) {
  const {
    chat,
    callOverlay,
    chatAttachmentPreview,
    chatAttachmentReview,
    chatForward,
    chatPhotoAlbum,
    stationPhotoPreview,
  } = useRouteElements();
  const focused = useIsFocused();
  return (
    <SafeAreaProvider>
      <Animated.View
        entering={Platform.OS === 'ios' ? chatSlideIn : undefined}
        style={styles.safeArea}
      >
        <ChatAttachmentPreviewContext.Provider
          value={request => chatAttachmentPreview.open(request, route.key)}
        >
          <ChatForwardContext.Provider
            value={source => chatForward.open(source, route.key)}
          >
            <ChatAttachmentReviewContext.Provider
              value={source => chatAttachmentReview.open(source, route.key)}
            >
              <ChatPhotoAlbumContext.Provider
                value={source => chatPhotoAlbum.open(source, route.key)}
              >
                <StationPhotoPreviewContext.Provider
                  value={request =>
                    stationPhotoPreview.open(request, route.key)
                  }
                >
                  {chat}
                </StationPhotoPreviewContext.Provider>
              </ChatPhotoAlbumContext.Provider>
            </ChatAttachmentReviewContext.Provider>
          </ChatForwardContext.Provider>
        </ChatAttachmentPreviewContext.Provider>
      </Animated.View>
      {focused ? callOverlay : null}
    </SafeAreaProvider>
  );
}

function MergedForwardNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'MergedForward'>) {
  const { mergedForward, callOverlay, chatAttachmentPreview } =
    useRouteElements();
  const { palette } = useTheme();
  const { ownerId, token, threadId, language, reduceMotion, callOwnsBack } =
    mergedForward;
  const openedWithToken = useRef(token).current;
  const focused = useIsFocused();
  const [openPreviews, setOpenPreviews] = useState(0);
  const reportPreview = useCallback((change: 1 | -1) => {
    setOpenPreviews(current => current + change);
  }, []);
  const ownsEntry =
    Boolean(token) &&
    token === openedWithToken &&
    ownerId === route.params.ownerId &&
    threadId === route.params.threadId;
  const canClose = focused && ownsEntry && !callOwnsBack && openPreviews === 0;
  const closeDetail = () => {
    if (canClose && navigation.isFocused()) navigation.goBack();
  };
  usePreventRemove(callOwnsBack || openPreviews > 0, ({ data }) => {
    if (mergedForward.allowRemoval() || data.action.type === 'RESET')
      navigation.dispatch(data.action);
  });
  useAndroidEscape(canClose, closeDetail);
  if (!ownsEntry) return null;
  return (
    <SafeAreaProvider>
      <ChatPageVisibility.Provider value={reportPreview}>
        <ChatAttachmentPreviewContext.Provider
          value={request => chatAttachmentPreview.open(request, route.key)}
        >
          <ChatMergedForwardDetail
            scope={route.key}
            {...route.params}
            token={token}
            palette={palette}
            language={language}
            reduceMotion={reduceMotion}
            backGestureEnabled={canClose}
            onClose={closeDetail}
          />
        </ChatAttachmentPreviewContext.Provider>
      </ChatPageVisibility.Provider>
      {focused && !openPreviews ? callOverlay : null}
    </SafeAreaProvider>
  );
}

function ChatAttachmentPreviewNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<
  RootStackParamList,
  'ChatFilePreview' | 'ChatImagePreview' | 'ChatVideoPreview'
>) {
  const { chatAttachmentPreview, callOverlay } = useRouteElements();
  const { request, callOwnsBack, allowRemoval } = chatAttachmentPreview;
  const kind =
    route.name === 'ChatImagePreview'
      ? 'image'
      : route.name === 'ChatVideoPreview'
      ? 'video'
      : 'file';
  const ownsRequest =
    request?.sourceKey === route.params.sourceKey &&
    request.attachment.id === route.params.attachmentId &&
    request.attachment.kind === kind &&
    (kind !== 'image' || Boolean(request.imagePreview));
  useEffect(() => {
    if (!ownsRequest && navigation.isFocused()) navigation.goBack();
  }, [navigation, ownsRequest]);
  if (!ownsRequest) return null;
  if (kind === 'image' && request.imagePreview)
    return (
      <ChatImagePreviewScreen
        imagePreview={request.imagePreview}
        callOwnsBack={callOwnsBack}
        allowRemoval={allowRemoval}
        voiceCallOverlay={callOverlay}
      />
    );
  const Screen =
    kind === 'video' ? ChatVideoPreviewScreen : ChatFilePreviewScreen;
  return (
    <Screen
      {...request}
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    />
  );
}

function GroupAnnouncementNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'GroupAnnouncement'>) {
  const { groupAnnouncement } = useRouteElements();
  const { token, screenFor } = groupAnnouncement;
  const openedWithToken = useRef(token).current;
  const { routes } = navigation.getState();
  const routeIndex = routes.findIndex(item => item.key === route.key);
  const source = useRef(routes[routeIndex - 1]?.name).current;
  const screen =
    openedWithToken === token
      ? screenFor(route.params, source, route.key)
      : null;
  useEffect(() => {
    if (!screen && navigation.isFocused()) navigation.goBack();
  }, [navigation, screen]);
  return screen ? <GroupAnnouncementScreen {...screen} token={token} /> : null;
}

function ThreadSettingsNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'ThreadSettings'>) {
  const { threadSettings, callOverlay } = useRouteElements();
  const { source, ownerId, reduceMotion, callOwnsBack, allowRemoval } =
    threadSettings;
  const openedWithScope = useRef(source.scope).current;
  const settings = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const ownsSettings =
    openedWithScope === source.scope &&
    ownerId === route.params.ownerId &&
    settings?.threadId === route.params.threadId &&
    Boolean(settings.token);
  useEffect(() => {
    if (!ownsSettings && navigation.isFocused()) navigation.goBack();
  }, [navigation, ownsSettings]);
  return ownsSettings && settings ? (
    <ThreadSettingsScreen
      {...settings}
      reduceMotion={reduceMotion}
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    />
  ) : null;
}

function ChatForwardNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'ChatForward'>) {
  const { chatForward, callOverlay } = useRouteElements();
  const { request, reduceMotion, callOwnsBack, allowRemoval } = chatForward;
  const source =
    request?.sourceKey === route.params.sourceKey &&
    request.threadId === route.params.threadId
      ? request
      : null;
  useEffect(() => {
    if (!source && navigation.isFocused()) navigation.goBack();
  }, [navigation, source]);
  return source ? (
    <ChatForwardContent
      source={source}
      reduceMotion={reduceMotion}
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    />
  ) : null;
}

function ChatForwardContent({
  source,
  ...options
}: {
  source: ChatForwardSource;
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay: React.ReactNode;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return <ChatForwardSheet {...props} {...options} />;
}

function ChatAttachmentReviewNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'ChatAttachmentReview'>) {
  const { chatAttachmentReview, callOverlay } = useRouteElements();
  const { request, reduceMotion, callOwnsBack, allowRemoval } =
    chatAttachmentReview;
  const source =
    request?.sourceKey === route.params.sourceKey &&
    request.threadId === route.params.threadId
      ? request
      : null;
  useEffect(() => {
    if (!source && navigation.isFocused()) navigation.goBack();
  }, [navigation, source]);
  return source ? (
    <ChatAttachmentReviewContent
      source={source}
      reduceMotion={reduceMotion}
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    />
  ) : null;
}

function ChatAttachmentReviewContent({
  source,
  ...options
}: {
  source: ChatAttachmentReviewSource;
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay: React.ReactNode;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return <ChatAttachmentReviewScreen {...props} {...options} />;
}

function ChatPhotoAlbumNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'ChatPhotoAlbum'>) {
  const { chatPhotoAlbum, callOverlay } = useRouteElements();
  const { request, reduceMotion, callOwnsBack, allowRemoval } = chatPhotoAlbum;
  const source =
    request?.sourceKey === route.params.sourceKey &&
    request.threadId === route.params.threadId
      ? request
      : null;
  const focused = useIsFocused();
  useEffect(() => {
    if (!source && focused) navigation.goBack();
  }, [focused, navigation, source]);
  return source ? (
    <ChatPhotoAlbumContent
      source={source}
      reduceMotion={reduceMotion}
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    />
  ) : null;
}

function ChatPhotoAlbumContent({
  source,
  ...options
}: {
  source: ChatPhotoAlbumSource;
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay: React.ReactNode;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return <ChatPhotoAlbumScreen {...props} {...options} />;
}

type MessageRouteOptions = OverlayRouteOptions &
  ChatPageTransitions & {
    chatRouteOptions: NativeStackNavigationOptions;
    chatStatusBarStyle: 'light' | 'dark';
    restorePhotoSourceFocus: ChatPageTransitions['chatPageListeners']['transitionEnd'];
  };

export function renderMessageRoutes({
  chatRouteOptions,
  chatPageOptions,
  chatPageListeners,
  restorePhotoSourceFocus,
  chatStatusBarStyle,
  statusBarStyle,
  fadeAnimation,
}: MessageRouteOptions) {
  return (
    <>
      {/* iOS keeps Root attached while ChatScreen slides itself. */}
      <Stack.Screen
        name="Chat"
        component={ChatNavScreen}
        listeners={{ transitionEnd: restorePhotoSourceFocus }}
        options={chatRouteOptions}
      />
      <Stack.Screen
        name="Butler"
        component={ChatNavScreen}
        listeners={{ transitionEnd: restorePhotoSourceFocus }}
        options={chatRouteOptions}
      />
      <Stack.Screen
        name="MergedForward"
        component={MergedForwardNavScreen}
        options={({ route }) => chatPageOptions(route.key, chatStatusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="GroupAnnouncement"
        component={GroupAnnouncementNavScreen}
        options={({ route }) => chatPageOptions(route.key, statusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="ThreadSettings"
        component={ThreadSettingsNavScreen}
        options={({ route }) => chatPageOptions(route.key, chatStatusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="ChatForward"
        component={ChatForwardNavScreen}
        options={({ route }) => chatPageOptions(route.key, chatStatusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="ChatAttachmentReview"
        component={ChatAttachmentReviewNavScreen}
        options={({ route }) => chatPageOptions(route.key, chatStatusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="ChatPhotoAlbum"
        component={ChatPhotoAlbumNavScreen}
        options={({ route }) => chatPageOptions(route.key, chatStatusBarStyle)}
        listeners={chatPageListeners}
      />
      <Stack.Screen
        name="ChatFilePreview"
        component={ChatAttachmentPreviewNavScreen}
        options={{
          presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
          animation: fadeAnimation,
          gestureEnabled: false,
          statusBarStyle: chatStatusBarStyle,
        }}
      />
      <Stack.Screen
        name="ChatImagePreview"
        component={ChatAttachmentPreviewNavScreen}
        options={{
          presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
          animation: fadeAnimation,
          gestureEnabled: false,
          statusBarStyle: 'light',
        }}
      />
      <Stack.Screen
        name="ChatVideoPreview"
        component={ChatAttachmentPreviewNavScreen}
        options={({ route }) => ({
          ...chatPageOptions(route.key, chatStatusBarStyle),
          // Keep the source controller attached while AVKit closes fullscreen.
          presentation: Platform.OS === 'ios' ? 'transparentModal' : 'card',
        })}
        listeners={chatPageListeners}
      />
    </>
  );
}
