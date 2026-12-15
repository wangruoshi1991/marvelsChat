import { isV6Scheme, isXunScheme } from './shared/theme/schemes';
import type { AIContextReference, AITaskDTO } from './models/aiTask';
import {
  missingContextScopes,
  persistentAssistReference,
} from './features/ai/assistContext';
import { useCurrentScope } from './shared/useCurrentScope';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AppState,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  SlideInRight,
  useSharedValue,
} from 'react-native-reanimated';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import {
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
  useIsFocused,
  useNavigation,
  usePreventRemove,
  type NavigationState,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import {
  RouteElementsProvider,
  type GroupAnnouncementEntry,
  useRouteElements,
} from './app/ChatRouteContext';
import {
  createThreadSettingsSource,
  ThreadSettingsRegistration,
} from './app/threadSettingsSource';
import {
  GroupJoinStackScreen,
  PublicProfileStackScreen,
  SearchStackScreen,
  StationAvatar3dStackScreen,
} from './app/AppStackScreens';
import { PersonalQRCodeOverlay } from './features/qr/QRCodeSheet';
import { MessageActionsOverlay } from './features/messages/MessageActionSheet';
import { createReceiptScope } from './features/messages/timeline/receiptVisibility';
import type { ConversationManagement } from './features/messages/ConversationActionsSheet';
import { isGroupJoinNotice } from './features/messages/groupJoinNotice';
import type { GroupJoinTasks } from './features/messages/GroupJoinTaskNotices';
import { useGroupJoinTasks } from './features/messages/useGroupJoinTasks';
import { GroupChatCreateScreen } from './features/messages/GroupChatCreateScreen';
import { AddFriendScreen } from './features/profile/AddFriendScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { DeleteAccountSheet } from './features/settings/DeleteAccountSheet';
import { StationLocationScreen } from './features/station/StationLocationScreen';
import { StationProfileEditScreen } from './features/station/StationProfileEditScreen';
import { TaskScreen, androidFullScreenSlideOptions } from './app/TaskScreen';
import { LaunchAnimation } from './app/LaunchAnimation';
import { RestoreErrorScreen } from './app/RestoreErrorScreen';
import {
  ChatThread,
  useMiaoxunSession,
} from './features/session/useMiaoxunSession';
import {
  groupMembershipForThread,
  isOrdinaryConversation,
} from './features/session/sessionMappers';
import { AuthScreen } from './features/auth/AuthScreen';
import { UserAvatar } from './features/avatar/AvatarBadges';
import {
  ChatScreen,
  MessageTab,
  MessagesScreen,
} from './features/messages/MessagesScreen';
import type { ComposerPreparationResult } from './features/messages/MessagesScreen';
import { GroupAnnouncementScreen } from './features/messages/ChatGroupAnnouncementSheet';
import {
  ChatMergedForwardDetail,
  type MergedForwardEntry,
} from './features/messages/ChatMergedForward';
import { ChatPageVisibility } from './features/messages/ChatPageSurface';
import {
  ChatAttachmentPreviewContext,
  type ChatAttachmentPreviewRequest,
} from './features/messages/chatAttachmentPreviewContext';
import { ChatFilePreviewScreen } from './features/messages/ChatFilePreview';
import {
  ChatImagePreviewScreen,
  ImagePreviewScreen,
} from './features/messages/ChatImagePreview';
import {
  StationPhotoPreviewContext,
  type StationPhotoPreviewRequest,
} from './features/station/StationPhotoPreview';
import { StationPhotoViewer } from './features/station/StationPhotoViewer';
import { ChatAttachmentReviewScreen } from './features/messages/ChatAttachmentReview';
import { ChatPhotoAlbumScreen } from './features/messages/ChatPhotoAlbum';
import {
  ChatPhotoAlbumContext,
  type ChatPhotoAlbumSource,
} from './features/messages/ChatPhotoAlbumRegistration';
import {
  ChatAttachmentReviewContext,
  type ChatAttachmentReviewSource,
} from './features/messages/ChatAttachmentReviewRegistration';
import {
  ChatForwardContext,
  type ChatForwardSource,
} from './features/messages/ChatForwardRegistration';
import { ChatForwardSheet } from './features/messages/ChatForwardSheet';
import { ChatVideoPreviewScreen } from './features/messages/ChatVideoMessage';
import { ThreadSettingsScreen } from './features/messages/ThreadSettingsSheet';
import { useAndroidEscape } from './shared/overlay/useAndroidEscape';
import type { ComposerTool } from './features/messages/ChatComposer';
import type { ComposerToolTarget } from './features/messages/MessagesScreen';
import { resolveMessagePalette } from './features/messages/messagePalette';
import { pendingButlerClarification } from './features/messages/butlerClarification';
import { workspaceAssistContext } from './features/assist/workspaceAssistContext';
import {
  useProfileFlows,
  type PersonalQRCodeRequest,
} from './features/profile/useProfileFlows';
import { StationPostComposerScreen } from './features/station/StationPostComposerScreen';
import {
  StationScreen,
  type StationAvatar3dRequest,
} from './features/station/StationScreen';
import { Avatar3DCreateScreen } from './features/station/Avatar3DCreateScreen';
import { StationContentScreen } from './features/station/StationContentScreen';
import {
  StationOutfitScreen,
  useStationOutfitSave,
} from './features/station/StationOutfitScreen';
import { resolveStationColors } from './features/station/stationTheme';
import type { ComicPublishDraft } from './models/chatContentPreview';
import {
  StationTab,
  type StationContentEntry,
} from './features/station/stationTypes';
import { AvatarConfigDTO } from './models/api';
import { appErrorText, textFor } from './shared/i18n';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
  Toast,
} from './shared/overlay/OverlayHost';
import { useDraftStore } from './app/draftStore';
import { useCallOverlayStore, useSecondFloorStore } from './app/appUIStores';
import { styles } from './shared/styles';
import type { Appearance } from './shared/theme';
import { useReduceMotion } from './shared/useReduceMotion';
import { ThemeProvider, useTheme } from './shared/theme/ThemeProvider';
import { paletteForScheme, type ThemeScheme } from './shared/theme/tokens';
import { BottomBar, RootTab } from './shared/ui';
import { AIAssistProvider } from './features/assist/AIAssistProvider';
import {
  AIAssistObjectReference,
  AIAssistScene,
} from './features/assist/aiAssistTypes';
import { AgentWorkspace } from './models/agentWorkspace';
import {
  WorkspaceContinuationDraft,
  WorkspaceDiscussionContext,
  workspaceDiscussionContext,
} from './models/workspaceContext';
import { AgentWorkspaceScreen } from './features/workspaces/AgentWorkspaceScreen';
import { WorkspaceSubmissionRecovery } from './features/workspaces/WorkspaceSubmission';
import { MiaoTaskFeed } from './features/miao/MiaoTaskFeed';
import { MiaoTaskWorkspace } from './features/miao/MiaoTaskWorkspace';
import {
  AIRequestComposer,
  type AIRequestComposerHandle,
  requestComposerPalette,
} from './features/ai/AIRequestComposer';
import {
  assistMessageLimit,
  buildAssistMessage,
} from './features/assist/assistRequest';
import type { AssistMessageSource } from './features/assist/assistMessageSource';
import { VoiceShortcutDock } from './features/agents/VoiceShortcutDock';
import { agentScopeListLabel } from './features/agents/agentPresentation';
import { SecondFloorScreen } from './features/second-floor/SecondFloorScreen';
import { SecondFloorEntranceLayer } from './features/second-floor/SecondFloorEntranceLayer';
import { workspacePalette } from './shared/workspacePalette';
import { agentWorkspaceApi } from './services/api/agentWorkspaceApi';
import { appApi } from './services/api/appApi';
import type {
  GroupChatDetailsDTO,
  GroupChatLeaveResult,
} from './services/api/groupChatApi';
import type { WorkspaceContribution } from './features/messages/WorkspaceContributionCard';
import {
  pickStationPhotoFromLibrary,
  releaseChatCameraPhoto,
  takeChatPhoto,
} from './services/stationMediaPicker';
import {
  pickStationFile,
  releaseStationFile,
} from './services/stationFilePicker';
import { getCurrentLocation } from './services/location';

import { useVoiceCalls } from './features/voiceCalls/useVoiceCalls';
import {
  VoiceCallLayer,
  VoiceCallSheet,
} from './features/voiceCalls/VoiceCallSheet';
import { VoiceCallBar } from './features/voiceCalls/VoiceCallBar';
import { canMinimizeVoiceCall } from './features/voiceCalls/voiceCallPresentation';

// Chat keeps its own guarded edge swipe until native back has device coverage.
type RootStackParamList = {
  Root: undefined;
  Chat: { threadId: string };
  Butler: { threadId: string };
  MergedForward: MergedForwardEntry & { ownerId: string };
  GroupAnnouncement: GroupAnnouncementEntry;
  ThreadSettings: { ownerId: string; threadId: string };
  ChatForward: { sourceKey: string; threadId: string };
  ChatAttachmentReview: { sourceKey: string; threadId: string };
  ChatPhotoAlbum: { sourceKey: string; threadId: string };
  ChatFilePreview: { sourceKey: string; attachmentId: string };
  ChatImagePreview: { sourceKey: string; attachmentId: string };
  ChatVideoPreview: { sourceKey: string; attachmentId: string };
  StationPhotoPreview: { sourceKey: string; assetId: string };
  Settings: undefined;
  DeleteAccount: undefined;
  StationLocation: undefined;
  StationProfileEdit: undefined;
  StationAvatar3d: undefined;
  StationContent: { entry: StationContentEntry; ownerId: string };
  StationOutfit: { ownerId: string };
  StationPostComposer: { ownerId: string; draft?: ComicPublishDraft };
  CreateGroup: undefined;
  AddFriend: undefined;
  Search: undefined;
  GroupJoin: {
    ownerId: string;
    requestId: number;
    code?: string;
    targetRequestId?: string;
  };
  Scan: undefined;
  PublicProfile: undefined;
  Task: undefined;
};
type RootStackRoute = keyof RootStackParamList;
type RouteTheme =
  | ThemeScheme
  | 'root'
  | 'chat'
  | 'announcement'
  | 'search'
  | 'photoSource';
type ThemedScreenOptions = NativeStackNavigationOptions & {
  themeScheme: ThemeScheme;
  themeAppearance: Appearance;
};

const rootTabThemes = {
  agents: 'miao',
  messages: 'xunV3',
  station: 'station',
} as const satisfies Record<RootTab, ThemeScheme>;

const routeThemes = {
  Root: 'root',
  Chat: 'chat',
  Butler: 'chat',
  MergedForward: 'chat',
  GroupAnnouncement: 'announcement',
  ThreadSettings: 'chat',
  ChatForward: 'chat',
  ChatAttachmentReview: 'chat',
  ChatPhotoAlbum: 'chat',
  ChatFilePreview: 'chat',
  ChatImagePreview: 'chat',
  ChatVideoPreview: 'chat',
  StationPhotoPreview: 'photoSource',
  Settings: 'root',
  DeleteAccount: 'root',
  StationLocation: 'station',
  StationProfileEdit: 'station',
  StationAvatar3d: 'station',
  StationContent: 'station',
  StationOutfit: 'station',
  StationPostComposer: 'root',
  CreateGroup: 'root',
  AddFriend: 'search',
  Search: 'search',
  GroupJoin: 'root',
  Scan: 'root',
  PublicProfile: 'root',
  Task: 'root',
} as const satisfies Record<RootStackRoute, RouteTheme>;

function routeThemeScheme(
  route: RootStackRoute,
  source: string | undefined,
  root: ThemeScheme,
  chat: ThemeScheme,
): ThemeScheme {
  const theme = routeThemes[route];
  switch (theme) {
    case 'root':
      return root;
    case 'chat':
      return chat;
    case 'announcement':
      return source === 'Root' ? 'xunV3' : chat;
    case 'search':
      return root === 'floor' || root === 'xun' ? 'xunV3' : root;
    case 'photoSource':
      return source === 'Task' ? root : chat;
    default:
      return theme;
  }
}

function renderThemedRoute({
  options,
  children,
}: {
  options: NativeStackNavigationOptions;
  children: React.ReactElement;
}) {
  const { themeScheme, themeAppearance } = options as ThemedScreenOptions;
  return (
    <ThemeProvider scheme={themeScheme} appearance={themeAppearance}>
      {children}
    </ThemeProvider>
  );
}

type ChatMediaPage =
  | { name: 'ChatAttachmentReview'; source: ChatAttachmentReviewSource }
  | { name: 'ChatPhotoAlbum'; source: ChatPhotoAlbumSource };
type PendingScan = {
  owner: string;
  rootKey: string;
  started: boolean;
};
type MessageMenuEntry = {
  owner: string;
  rootKey: string;
  anchorTop?: number;
  pullHintVisible?: boolean;
  restoreFocus?: () => void;
};
type MessageMenuAction =
  | 'close'
  | 'scan'
  | 'search'
  | 'create-group'
  | 'add-friend';
const Stack = createNativeStackNavigator<RootStackParamList>();
const chatSlideIn = SlideInRight.duration(250);

// Module-level ref so RootScreen can call navigate/goBack without useNavigation.
const navigationRef = createNavigationContainerRef<RootStackParamList>();

function goBackFrom(route: RootStackRoute) {
  if (
    navigationRef.isReady() &&
    navigationRef.getCurrentRoute()?.name === route &&
    navigationRef.canGoBack()
  ) {
    navigationRef.goBack();
  }
}

function ChatBackGuard({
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

/** Renders the tab-shell element built by RootScreen. */
function RootNavScreen() {
  const { shell } = useRouteElements();
  return <>{shell}</>;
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
function StationPhotoPreviewNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationPhotoPreview'>) {
  const { stationPhotoPreview, callOverlay } = useRouteElements();
  const { request, callOwnsBack, allowRemoval } = stationPhotoPreview;
  const focused = useIsFocused();
  const ownsRequest =
    request?.sourceKey === route.params.sourceKey &&
    request.initialId === route.params.assetId;
  useEffect(() => {
    if (!ownsRequest && focused) navigation.goBack();
  }, [focused, navigation, ownsRequest]);
  if (!ownsRequest) return null;
  return (
    <ImagePreviewScreen
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    >
      {close => <StationPhotoViewer {...request} onClose={close} />}
    </ImagePreviewScreen>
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
function SettingsNavScreen() {
  const { settings, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {settings}
      {focused ? callOverlay : null}
    </>
  );
}
function DeleteAccountNavScreen() {
  const { deleteAccount, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {deleteAccount}
      {focused ? callOverlay : null}
    </>
  );
}
function StationLocationNavScreen() {
  const { stationLocation, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {stationLocation}
      {focused ? callOverlay : null}
    </>
  );
}
function StationProfileEditNavScreen() {
  const { stationProfileEdit, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {stationProfileEdit}
      {focused ? callOverlay : null}
    </>
  );
}
function StationAvatar3dNavScreen() {
  const { stationAvatar3d } = useRouteElements();
  return <>{stationAvatar3d}</>;
}
function StationContentNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationContent'>) {
  const { stationContent } = useRouteElements();
  return stationContent.session.token &&
    stationContent.session.user?.id === route.params.ownerId ? (
    <StationContentScreen {...stationContent} entry={route.params.entry} />
  ) : null;
}
function StationOutfitNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationOutfit'>) {
  const {
    stationOutfit: { ownerId, ...outfit },
  } = useRouteElements();
  return outfit.owner && ownerId === route.params.ownerId ? (
    <StationOutfitScreen {...outfit} />
  ) : null;
}
function StationPostComposerNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationPostComposer'>) {
  const { stationPostComposer } = useRouteElements();
  const { session } = stationPostComposer;
  if (!session.token || session.user?.id !== route.params.ownerId) return null;
  return (
    <StationPostComposerScreen
      key={session.token}
      {...stationPostComposer}
      initialDraft={route.params.draft}
    />
  );
}
function CreateGroupNavScreen() {
  const { createGroup, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {createGroup}
      {focused ? callOverlay : null}
    </>
  );
}

function SearchNavScreen() {
  const { search } = useRouteElements();
  return <>{search}</>;
}
function AddFriendNavScreen() {
  const { addFriend } = useRouteElements();
  return <>{addFriend}</>;
}
function GroupJoinNavScreen() {
  const { groupJoin } = useRouteElements();
  return <>{groupJoin}</>;
}
function ScanNavScreen() {
  const { callOverlay } = useRouteElements();
  return <View style={styles.safeArea}>{callOverlay}</View>;
}
function PublicProfileNavScreen() {
  const { publicProfile } = useRouteElements();
  return <>{publicProfile}</>;
}

function TaskNavScreen({ route }: { route: { key: string } }) {
  const { task, stationPhotoPreview } = useRouteElements();
  return (
    <StationPhotoPreviewContext.Provider
      value={request => stationPhotoPreview.open(request, route.key)}
    >
      {task}
    </StationPhotoPreviewContext.Provider>
  );
}

export function AppNavigator(): React.JSX.Element {
  const session = useMiaoxunSession();
  const reduceMotion = useReduceMotion();
  const voiceCalls = useVoiceCalls({
    token: session.token,
    userId: session.user?.id,
    capability: session.chatVoiceCalls,
    language: session.language,
  });
  const callController = voiceCalls.controller;
  const voiceCallOpen = Boolean(
    voiceCalls.display &&
      !['ended', 'failed'].includes(voiceCalls.display.phase),
  );
  const [
    { callMinimized, callPosition, appCallLayerBlocking },
    { setCallMinimized, setCallPosition, setAppCallLayerBlocking },
  ] = useCallOverlayStore();
  const callDisplay = voiceCalls.display;
  const showCallBar = callMinimized && canMinimizeVoiceCall(callDisplay);
  const callExpanded = Boolean(callDisplay && !callMinimized);
  const restoreCall = () => setCallMinimized(false);
  useEffect(() => {
    if (!callDisplay || ['ended', 'failed'].includes(callDisplay.phase)) {
      setCallPosition(undefined);
    }
  }, [callDisplay, setCallPosition]);
  // V15 keeps Xun's conversation and second-floor states light while Miao and
  // Station retain the dark canvas used by their existing flows.
  const [selectedTab, setSelectedTab] = useState<RootTab>('messages');
  const [
    {
      secondFloorOpen,
      secondFloorPreview,
      secondFloorViewport,
      secondFloorTool,
    },
    {
      setSecondFloorOpen,
      setSecondFloorPreview,
      setSecondFloorViewport,
      setSecondFloorTool,
    },
  ] = useSecondFloorStore();
  const secondFloorProgress = useSharedValue(0);
  const openSecondFloor = useCallback(() => {
    secondFloorProgress.value = 1;
    setSecondFloorOpen(true);
  }, [secondFloorProgress, setSecondFloorOpen]);
  const appearance = session.appearance;
  const conversationPalette = useMemo(
    () => paletteForScheme('xunV3', appearance),
    [appearance],
  );
  const floorPalette = useMemo(
    () => paletteForScheme('floor', appearance),
    [appearance],
  );
  const rootThemeScheme = !session.token
    ? 'auth'
    : selectedTab === 'messages' && secondFloorOpen
    ? 'floor'
    : rootTabThemes[selectedTab];
  const palette =
    rootThemeScheme === 'xunV3'
      ? conversationPalette
      : rootThemeScheme === 'floor'
      ? floorPalette
      : paletteForScheme(rootThemeScheme, appearance);
  const messagePalette = resolveMessagePalette(palette);
  // The app opens on 讯 (messages): the conversations are what the user comes
  // back to, and the prototype's first tab is 妙 only because the sheet lays
  // the states out in that order.
  const closeSecondFloor = useCallback(() => {
    secondFloorProgress.value = 0;
    setSecondFloorOpen(false);
  }, [secondFloorProgress, setSecondFloorOpen]);
  const [selectedStationTab, setSelectedStationTab] =
    useState<StationTab>('posts');
  const [stackState, setStackState] = useState<NavigationState>();
  const focusedRoute = stackState?.routes[stackState.index];
  const routeName = focusedRoute?.name ?? 'Root';
  const isPostComposerOpen = routeName === 'StationPostComposer';
  const attachmentPreviewOpen =
    routeName === 'ChatFilePreview' ||
    routeName === 'ChatImagePreview' ||
    routeName === 'ChatVideoPreview';
  const stationPhotoPreviewOpen = routeName === 'StationPhotoPreview';
  const workspacePhotoOpen =
    stationPhotoPreviewOpen &&
    stackState?.routes[stackState.index - 1]?.name === 'Task';
  const mergedForwardRoute =
    routeName === 'MergedForward'
      ? focusedRoute
      : attachmentPreviewOpen &&
        stackState?.routes[stackState.index - 1]?.name === 'MergedForward'
      ? stackState.routes[stackState.index - 1]
      : undefined;
  const groupAnnouncementRoute =
    routeName === 'GroupAnnouncement' ? focusedRoute : undefined;
  const threadSettingsOpen = routeName === 'ThreadSettings';
  const chatForwardOpen = routeName === 'ChatForward';
  const chatAttachmentReviewOpen = routeName === 'ChatAttachmentReview';
  const chatPhotoAlbumOpen = routeName === 'ChatPhotoAlbum';
  const [presentedChatPageKey, setPresentedChatPageKey] = useState<string>();
  const taskSourceRoute =
    (routeName === 'Task' ||
      isPostComposerOpen ||
      mergedForwardRoute ||
      groupAnnouncementRoute ||
      threadSettingsOpen ||
      chatForwardOpen ||
      chatAttachmentReviewOpen ||
      chatPhotoAlbumOpen ||
      attachmentPreviewOpen ||
      stationPhotoPreviewOpen) &&
    stackState
      ? stackState.routes[
          stackState.index -
            ((attachmentPreviewOpen && mergedForwardRoute) || workspacePhotoOpen
              ? 2
              : 1)
        ]
      : focusedRoute;
  const chatFocused = routeName === 'Chat' || routeName === 'Butler';
  const chatInStack = Boolean(
    stackState?.routes.some(
      route => route.name === 'Chat' || route.name === 'Butler',
    ),
  );
  const allowChatRemoval = useRef(false);
  const [messageMenu, setMessageMenu] = useState<MessageMenuEntry>();
  const messageMenuRef = useRef<MessageMenuEntry>(undefined);
  const dismissingMessageMenu = useRef<{
    entry: MessageMenuEntry;
    action: 'close' | 'scan';
  }>(undefined);
  const [activeThread, setActiveThread] = useState<ChatThread | null>(null);
  const activeThreadCaptureGeneration = useRef(0);
  const [activeThreadOwner, setActiveThreadOwner] = useState<string | null>(
    null,
  );
  const [unreadMentionEntry, setUnreadMentionEntry] = useState<{
    owner: string;
    threadId: string;
  } | null>(null);
  const [workspaceContribution, setWorkspaceContribution] = useState<{
    owner: string;
    threadId: string;
    contribution: WorkspaceContribution;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLaunchAnimation, setShowLaunchAnimation] = useState(true);
  const [launchDismissed, setLaunchDismissed] = useState(false);
  const launchOverlayVisible = !launchDismissed;
  const dismissLaunch = useCallback(() => setLaunchDismissed(true), []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMessageTab, setSelectedMessageTab] =
    useState<MessageTab>('chat');
  const pendingScan = useRef<PendingScan | null>(null);
  const [stationVisited, setStationVisited] = useState(false);
  const [
    {
      accessDrafts,
      requestDraftState,
      requestContext,
      butlerDraft,
      butlerDraftOwner,
      butlerSource,
      butlerWorkspaceContext,
      butlerReferences,
    },
    {
      setAccessDrafts,
      setRequestDraftState,
      setRequestContext,
      setButlerDraft,
      setButlerDraftOwner,
      setButlerSource,
      setButlerWorkspaceContext,
      setButlerReferences,
      clearDrafts,
    },
  ] = useDraftStore();
  const [miaoVoiceExpanded, setMiaoVoiceExpanded] = useState(false);
  const [miaoVoiceRequest, setMiaoVoiceRequest] = useState<{
    owner: string;
    object: AIAssistObjectReference;
  } | null>(null);
  const voiceHandoff = useRef<AbortSignal | null>(null);
  const [miaoWaterfall, setMiaoWaterfall] = useState(false);
  // V15 uses one fixed 89pt navigation surface for every root tab. Keeping
  // this as a constant avoids the voice dock and page content jumping when
  // the palette changes between Miao and Xun.
  const navigationHeight = 89;
  const workspaceOwner = `${session.user?.id || ''}:${session.token || ''}`;
  const deletionBusy =
    session.accountDeletionStatus === ('processing' as string);
  const workspaceOwnerRef = useRef(workspaceOwner);
  workspaceOwnerRef.current = workspaceOwner;
  type QRCodeEntry = PersonalQRCodeRequest & {
    owner: string;
    sourceKey: string;
  };
  const [qrEntry, setQREntry] = useState<QRCodeEntry>();
  const qrEntryRef = useRef<QRCodeEntry>(undefined);
  const dismissedQR = useRef<QRCodeEntry>(undefined);
  const activeQR =
    qrEntry?.owner === workspaceOwner &&
    qrEntry.aiId === session.user?.aiId &&
    routeName === 'Root' &&
    focusedRoute?.key === qrEntry.sourceKey &&
    selectedTab === 'station'
      ? qrEntry
      : undefined;
  const qrOpen = Boolean(activeQR);
  const activeMessageMenu =
    messageMenu?.owner === workspaceOwner &&
    routeName === 'Root' &&
    focusedRoute?.key === messageMenu.rootKey &&
    selectedTab === 'messages' &&
    !secondFloorOpen
      ? messageMenu
      : undefined;
  const rootFocused = routeName === 'Root' && !qrOpen && !activeMessageMenu;
  useLayoutEffect(() => {
    if (messageMenu && !activeMessageMenu) {
      messageMenuRef.current = undefined;
      dismissingMessageMenu.current = undefined;
      setMessageMenu(undefined);
    }
  }, [activeMessageMenu, messageMenu]);
  useLayoutEffect(() => {
    if (qrEntry && !activeQR) {
      qrEntryRef.current = undefined;
      dismissedQR.current = undefined;
      setQREntry(undefined);
    }
  }, [activeQR, qrEntry]);
  type AttachmentPreviewEntry = ChatAttachmentPreviewRequest & {
    sourceKey: string;
    owner: string;
  };
  const [attachmentPreview, setAttachmentPreview] =
    useState<AttachmentPreviewEntry>();
  const attachmentPreviewRef = useRef<AttachmentPreviewEntry | undefined>(
    undefined,
  );
  const activeAttachmentPreview =
    attachmentPreview?.owner === workspaceOwner ? attachmentPreview : undefined;
  type StationPhotoPreviewEntry = StationPhotoPreviewRequest & {
    owner: string;
    sourceKey: string;
  };
  const [stationPhotoPreview, setStationPhotoPreview] =
    useState<StationPhotoPreviewEntry>();
  const stationPhotoPreviewRef = useRef<StationPhotoPreviewEntry>(undefined);
  const photoFocusOnReturn =
    useRef<
      Pick<StationPhotoPreviewEntry, 'owner' | 'sourceKey' | 'restoreFocus'>
    >(undefined);
  type ChatForwardEntry = ChatForwardSource & {
    sourceKey: string;
    owner: string;
    threadId: string;
  };
  const [forwardRequest, setForwardRequest] = useState<ChatForwardEntry>();
  const forwardRequestRef = useRef<ChatForwardEntry | undefined>(undefined);
  type ChatMediaPageEntry = ChatMediaPage & {
    sourceKey: string;
    owner: string;
    threadId: string;
  };
  const [chatMediaPage, setChatMediaPage] = useState<ChatMediaPageEntry>();
  const chatMediaPageRef = useRef<ChatMediaPageEntry>(undefined);
  const [stationAvatar3d, setStationAvatar3d] = useState<
    (StationAvatar3dRequest & { owner: string }) | null
  >(null);
  const stationAvatar3dRef = useRef(stationAvatar3d);
  const activeStationAvatar3d =
    stationAvatar3d?.owner === workspaceOwner ? stationAvatar3d : null;
  const openStationAvatar3d = useCallback(
    (request: StationAvatar3dRequest) => {
      if (
        workspaceOwnerRef.current !== workspaceOwner ||
        !navigationRef.isReady() ||
        navigationRef.getCurrentRoute()?.name !== 'Root'
      ) {
        return;
      }
      const entry = { ...request, owner: workspaceOwner };
      stationAvatar3dRef.current = entry;
      setStationAvatar3d(entry);
      navigationRef.navigate('StationAvatar3d');
    },
    [workspaceOwner],
  );
  const updateStackState = useCallback((state: NavigationState | undefined) => {
    setStackState(state);
    if (
      Platform.OS === 'ios' &&
      pendingScan.current &&
      !pendingScan.current.started &&
      state &&
      !state.routes.some(route => route.name === 'Scan')
    )
      pendingScan.current = null;
    const photo = stationPhotoPreviewRef.current;
    if (
      photo &&
      state &&
      !state.routes.some(route => route.name === 'StationPhotoPreview')
    ) {
      stationPhotoPreviewRef.current = undefined;
      setStationPhotoPreview(undefined);
      photo.onRemoved?.();
      if (
        photo.restoreFocus &&
        photo.owner === workspaceOwnerRef.current &&
        state.routes[state.index]?.key === photo.sourceKey
      ) {
        const { owner, sourceKey, restoreFocus } = photo;
        photoFocusOnReturn.current = { owner, sourceKey, restoreFocus };
      }
    }
    const media = chatMediaPageRef.current;
    if (
      media &&
      state &&
      !state.routes.some(route => route.name === media.name)
    ) {
      chatMediaPageRef.current = undefined;
      setChatMediaPage(undefined);
    }
    if (
      forwardRequestRef.current &&
      state &&
      !state.routes.some(route => route.name === 'ChatForward')
    ) {
      forwardRequestRef.current = undefined;
      setForwardRequest(undefined);
    }
    if (
      attachmentPreviewRef.current &&
      state &&
      !state.routes.some(
        route =>
          route.name === 'ChatFilePreview' ||
          route.name === 'ChatImagePreview' ||
          route.name === 'ChatVideoPreview',
      )
    ) {
      const { imagePreview } = attachmentPreviewRef.current;
      attachmentPreviewRef.current = undefined;
      setAttachmentPreview(undefined);
      imagePreview?.onRemoved();
    }
    const entry = stationAvatar3dRef.current;
    if (
      !entry ||
      !state ||
      state.routes.some(route => route.name === 'StationAvatar3d')
    ) {
      return;
    }
    stationAvatar3dRef.current = null;
    setStationAvatar3d(null);
    if (workspaceOwnerRef.current === entry.owner) entry.onChanged();
  }, []);
  const groupJoinRequest = useRef(0);
  const closedGroupJoinRequest = useRef<number | undefined>(undefined);
  const groupJoinParams =
    focusedRoute?.name === 'GroupJoin'
      ? (focusedRoute.params as RootStackParamList['GroupJoin'])
      : undefined;
  const activeGroupJoin =
    groupJoinParams?.ownerId === session.user?.id &&
    groupJoinParams?.requestId !== closedGroupJoinRequest.current
      ? groupJoinParams
      : undefined;
  const openPostComposer = useCallback(
    (draft?: ComicPublishDraft) => {
      const source = navigationRef.getCurrentRoute()?.name;
      if (
        !session.token ||
        !session.user ||
        workspaceOwnerRef.current !== workspaceOwner ||
        (draft ? source !== 'Chat' && source !== 'Butler' : source !== 'Root')
      ) {
        return;
      }
      navigationRef.navigate('StationPostComposer', {
        ownerId: session.user.id,
        ...(draft ? { draft } : {}),
      });
    },
    [session.token, session.user, workspaceOwner],
  );
  const requestDraft =
    requestDraftState.owner === workspaceOwner ? requestDraftState.text : '';
  const selectedRequest =
    requestContext?.owner === workspaceOwner ? requestContext : null;
  const requestHandoffGeneration = useRef(0);
  const sessionToken = session.token;
  const refreshSessionBootstrap = session.refreshBootstrap;
  const selectedReference = selectedRequest?.object
    ? persistentAssistReference(selectedRequest.object)
    : null;
  const requestReferences =
    selectedRequest?.references ||
    (selectedReference ? [selectedReference] : []);
  const [requestComposer, setRequestComposer] = useState<{
    owner: string;
    presentation?: 'miaoCard';
  } | null>(null);
  const requestComposerHandle = useRef<AIRequestComposerHandle>(null);
  const requestComposerOpen = requestComposer?.owner === workspaceOwner;
  const miaoKeyboardComposer =
    requestComposerOpen && requestComposer?.presentation === 'miaoCard';
  const closeRequestComposer = useCallback(() => setRequestComposer(null), []);
  useEffect(() => {
    return () => {
      requestHandoffGeneration.current += 1;
    };
  }, [workspaceOwner, requestComposerOpen, selectedRequest, requestDraftState]);
  useEffect(() => {
    let wasActive = AppState.currentState === 'active';
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        requestHandoffGeneration.current += 1;
        wasActive = false;
        return;
      }

      // The server-side Agent catalog can be published while the app is in
      // the background. Refresh the authenticated session when the app comes
      // back to the foreground so “我的 Agent” and its recommendation list
      // see the latest registered identities without expanding user access.
      if (
        !wasActive &&
        sessionToken &&
        typeof refreshSessionBootstrap === 'function'
      ) {
        refreshSessionBootstrap(sessionToken, false).catch(() => undefined);
      }
      wasActive = true;
    });
    return () => subscription.remove();
  }, [refreshSessionBootstrap, sessionToken]);
  const [selectedMiaoTask, setSelectedMiaoTask] = useState<{
    owner: string;
    task: AITaskDTO;
  } | null>(null);
  const miaoTask =
    selectedMiaoTask?.owner === workspaceOwner ? selectedMiaoTask.task : null;
  const [selectedWorkspace, setSelectedWorkspace] = useState<{
    owner: string;
    workspace: AgentWorkspace;
    continuationDraft?: WorkspaceContinuationDraft;
  } | null>(null);
  const agentWorkspace =
    selectedWorkspace?.owner === workspaceOwner
      ? selectedWorkspace.workspace
      : null;
  const updateRequestDraft = (text: string) =>
    setRequestDraftState({ owner: workspaceOwner, text });
  useEffect(() => {
    setUnreadMentionEntry(null);
    attachmentPreviewRef.current = undefined;
    setAttachmentPreview(undefined);
    forwardRequestRef.current = undefined;
    setForwardRequest(undefined);
    chatMediaPageRef.current = undefined;
    setChatMediaPage(undefined);
    setRequestComposer(null);
    setMiaoVoiceRequest(null);
    clearDrafts();
    setSelectedMiaoTask(null);
    setSelectedWorkspace(null);
    setWorkspaceContribution(null);
    setMiaoVoiceExpanded(false);
    setMiaoWaterfall(false);
  }, [clearDrafts, workspaceOwner]);
  useEffect(() => {
    if (selectedTab === 'station') setStationVisited(true);
  }, [selectedTab]);
  useEffect(() => {
    setStationVisited(false);
    // Signing in or switching accounts lands on 讯, the same page a cold start
    // opens on — not back on 妙.
    setSelectedTab('messages');
    setSelectedMessageTab('chat');
    closeSecondFloor();
    setActiveThread(null);
    setActiveThreadOwner(null);
    setWorkspaceContribution(null);
    pendingScan.current = null;
    messageMenuRef.current = undefined;
    dismissingMessageMenu.current = undefined;
    setMessageMenu(undefined);
    qrEntryRef.current = undefined;
    dismissedQR.current = undefined;
    setQREntry(undefined);
    photoFocusOnReturn.current = undefined;
    setSearchQuery('');
    if (navigationRef.isReady() && navigationRef.canGoBack()) {
      allowChatRemoval.current = true;
      try {
        navigationRef.resetRoot({ routes: [{ name: 'Root' }] });
      } finally {
        allowChatRemoval.current = false;
      }
    }
  }, [closeSecondFloor, workspaceOwner]);

  // The retained station screen deliberately stays mounted so the profile
  // collapse and post timeline do not jump when switching root tabs. Its
  // server snapshot therefore needs an explicit refresh whenever the user
  // enters the station again, returns from a modal/workspace, or changes the
  // station sub-tab. Without this, Agent ownership changes made elsewhere can
  // leave the 「我的 Agent」 panel showing the first bootstrap forever.
  const stationVisible =
    selectedTab === 'station' &&
    (rootFocused ||
      routeName === 'StationAvatar3d' ||
      routeName === 'StationContent' ||
      routeName === 'StationOutfit') &&
    !isPostComposerOpen &&
    !requestComposerOpen &&
    !selectedMiaoTask &&
    !selectedWorkspace;
  const previousStationVisible = useRef(false);
  const previousStationTab = useRef(selectedStationTab);
  const { refreshBootstrap } = session;
  useEffect(() => {
    const enteredStation = stationVisible && !previousStationVisible.current;
    const changedStationTab =
      stationVisible && previousStationTab.current !== selectedStationTab;
    previousStationVisible.current = stationVisible;
    previousStationTab.current = selectedStationTab;
    if (
      !(enteredStation || changedStationTab) ||
      !sessionToken ||
      typeof refreshBootstrap !== 'function'
    ) {
      return;
    }
    refreshBootstrap(sessionToken, false).catch(() => undefined);
  }, [
    refreshBootstrap,
    selectedStationTab,
    selectedTab,
    sessionToken,
    stationVisible,
  ]);

  // A long-press menu belongs to the page that opened it. Route changes can
  // unmount or retain the dock in different ways, so clear the parent-owned
  // visibility flag as well as the child gesture state when leaving a route.
  // This prevents returning from Butler, a task, or another modal with the
  // previous menu still hiding the navigation bar.
  useEffect(() => {
    setMiaoVoiceExpanded(false);
  }, [
    agentWorkspace?.id,
    isPostComposerOpen,
    routeName,
    requestComposerOpen,
    secondFloorOpen,
    miaoTask?.id,
    selectedMessageTab,
    selectedStationTab,
    selectedTab,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowLaunchAnimation(false);
    }, 1800);
    return () => clearTimeout(timer);
  }, []);

  const activeChatRoute = stackState?.routes.find(
    route => route.name === 'Chat' || route.name === 'Butler',
  );
  const routeThreadId = (
    activeChatRoute?.params as RootStackParamList['Chat'] | undefined
  )?.threadId;
  const historyRecoveryGeneration = session.chatHistoryRecoveryGeneration ?? 0;
  const sessionThread = session.threads.find(
    thread => thread.id === routeThreadId,
  );
  const recoveredWithoutThread = Boolean(
    routeThreadId &&
      activeThread?.id === routeThreadId &&
      activeThreadOwner === session.user?.id &&
      isOrdinaryConversation(activeThread) &&
      activeThreadCaptureGeneration.current !== historyRecoveryGeneration &&
      !sessionThread,
  );
  const openedThread = useMemo(() => {
    if (!routeThreadId || activeThreadOwner !== session.user?.id) return null;
    return (
      sessionThread ||
      (!recoveredWithoutThread && activeThread?.id === routeThreadId
        ? activeThread
        : null)
    );
  }, [
    activeThread,
    activeThreadOwner,
    recoveredWithoutThread,
    routeThreadId,
    session.user?.id,
    sessionThread,
  ]);
  useEffect(() => {
    if (!recoveredWithoutThread || !navigationRef.isReady()) return;
    setActiveThread(null);
    allowChatRemoval.current = true;
    try {
      navigationRef.dispatch(StackActions.popToTop());
    } finally {
      allowChatRemoval.current = false;
    }
  }, [recoveredWithoutThread]);
  const threadSettingsScope = `${workspaceOwner}:${openedThread?.id ?? ''}`;
  const threadSettingsSource = useMemo(
    () => createThreadSettingsSource(threadSettingsScope),
    [threadSettingsScope],
  );
  const openedContribution =
    workspaceContribution?.owner === workspaceOwner &&
    workspaceContribution.threadId === openedThread?.id
      ? workspaceContribution.contribution
      : undefined;
  const contributionScope = openedContribution
    ? `:${openedContribution.workspace.id}:${openedContribution.step.id}`
    : '';
  const workspaceChatScope = `${workspaceOwner}:${
    taskSourceRoute?.key || 'Root'
  }:${openedThread?.id || ''}:${
    agentWorkspace?.id || ''
  }:${requestComposerOpen}${contributionScope}`;
  const workspaceChatScopeRef = useRef(workspaceChatScope);
  workspaceChatScopeRef.current = workspaceChatScope;
  const miaoVoiceActive =
    selectedTab === 'agents' &&
    !voiceCallOpen &&
    rootFocused &&
    !requestComposerOpen &&
    !miaoTask &&
    !agentWorkspace &&
    !isPostComposerOpen;
  const isCurrentMiaoVoice = useCurrentScope(
    miaoVoiceActive ? workspaceOwner : null,
  );
  const activeMiaoVoiceRequest =
    miaoVoiceActive && miaoVoiceRequest?.owner === workspaceOwner
      ? miaoVoiceRequest
      : undefined;
  const composerPickerEpoch = useRef(0);
  useEffect(
    () => () => {
      composerPickerEpoch.current += 1;
    },
    [workspaceChatScope],
  );
  const accessDraft =
    accessDrafts.owner === workspaceOwner && openedThread && !openedContribution
      ? accessDrafts.threads[openedThread.id]
      : undefined;
  const hasButlerDraft =
    openedThread?.agentId === 'miaoxun-butler' &&
    !openedContribution &&
    butlerDraftOwner === workspaceOwner &&
    (Boolean(butlerDraft.trim()) ||
      butlerReferences.length > 0 ||
      !accessDraft);
  const currentScene = useMemo<AIAssistScene>(() => {
    const t = (zh: string, en: string) => textFor(session.language, zh, en);
    const source = taskSourceRoute?.name;
    if (source === 'Butler' || source === 'Chat')
      return {
        page: source === 'Butler' ? 'messages.butler' : 'messages.chat',
        label: t('讯 · 对话', 'Xun · Conversation'),
        module: {
          key: 'conversation',
          label: openedThread?.title || t('对话', 'Conversation'),
        },
      };
    if (secondFloorOpen) {
      const names = {
        albums: t('相册', 'Albums'),
        files: t('文件', 'Files'),
        relationships: t('关系', 'People'),
        assets: t('资产', 'Assets'),
        information: t('信息海', 'Inbox'),
        permissions: t('权限', 'Access'),
        // Added by the user's decision: publishing and personal settings moved
        // onto this floor from the 我 page.
        publish: t('发布', 'Publish'),
        settings: t('设置', 'Settings'),
      };
      const label = secondFloorTool
        ? names[secondFloorTool]
        : t('入口', 'Home');
      return {
        page: `second-floor.${secondFloorTool || 'home'}`,
        label: t(`讯 · 二楼 · ${label}`, `Xun · Second floor · ${label}`),
      };
    }
    if (selectedTab === 'agents')
      return {
        page: 'miao.feed',
        label: t('妙 · 任务动态', 'Miao · Tasks'),
        module: { key: 'task-feed', label: t('任务动态', 'Task feed') },
      };
    if (selectedTab === 'station') {
      const names = {
        posts: t('动态', 'Posts'),
        agents: t('我的 Agent', 'My Agents'),
      };
      return {
        page: `station.${selectedStationTab}`,
        label: t(
          `我 · ${names[selectedStationTab]}`,
          `Me · ${names[selectedStationTab]}`,
        ),
      };
    }
    return { page: `messages.${selectedMessageTab}`, label: t('讯', 'Xun') };
  }, [
    session.language,
    taskSourceRoute?.name,
    openedThread?.title,
    secondFloorOpen,
    secondFloorTool,
    selectedTab,
    selectedStationTab,
    selectedMessageTab,
  ]);
  const renderUserAvatar = useCallback(
    ({
      text,
      config,
      small,
      size,
    }: {
      text: string;
      config?: AvatarConfigDTO;
      small?: boolean;
      size?: number;
    }) => (
      <UserAvatar
        text={text}
        config={config}
        palette={palette}
        small={small}
        size={size}
      />
    ),
    [palette],
  );
  const sessionUserId = session.user?.id;
  const threadOwner = useRef({ sessionUserId, historyRecoveryGeneration });
  useLayoutEffect(() => {
    threadOwner.current = { sessionUserId, historyRecoveryGeneration };
  }, [sessionUserId, historyRecoveryGeneration]);
  const {
    setActiveThreadId,
    clearConversationHistory,
    hideConversation,
    markConversationRead,
    setConversationPreferences,
  } = session;
  const openThread = useCallback(
    (thread: ChatThread, locateUnreadMention = false) => {
      if (
        !navigationRef.isReady() ||
        workspaceOwnerRef.current !== workspaceOwner
      )
        return;
      setUnreadMentionEntry(
        locateUnreadMention
          ? { owner: workspaceOwner, threadId: thread.id }
          : null,
      );
      activeThreadCaptureGeneration.current =
        threadOwner.current.historyRecoveryGeneration;
      setActiveThread(thread);
      setActiveThreadOwner(threadOwner.current.sessionUserId || null);
      setActiveThreadId(thread.id);
      const chatRoute = thread.agentId === 'miaoxun-butler' ? 'Butler' : 'Chat';
      const state = navigationRef.getRootState();
      if (!state) return;
      const current = state.routes[state.index];
      const params = { threadId: thread.id };
      if (current.name === chatRoute) {
        navigationRef.setParams(params);
        return;
      }
      if (current.name === 'Root') {
        navigationRef.navigate(chatRoute, params);
        return;
      }

      // Transient pages, including tasks, do not remain under a new chat.
      allowChatRemoval.current = true;
      try {
        if (state.index === 1) {
          navigationRef.dispatch(StackActions.replace(chatRoute, params));
        } else if (state.routes[1]?.name === chatRoute) {
          navigationRef.dispatch(StackActions.popTo(chatRoute, params));
        } else {
          navigationRef.resetRoot({
            routes: [
              { name: 'Root', key: state.routes[0].key },
              { name: chatRoute, params },
            ],
          });
        }
      } finally {
        allowChatRemoval.current = false;
      }
    },
    [setActiveThreadId, workspaceOwner],
  );
  const openUnreadMention = useCallback(
    (thread: ChatThread) => openThread(thread, true),
    [openThread],
  );

  const manageConversation = useCallback<ConversationManagement>(
    async (thread, action) => {
      if (action === 'hide') return hideConversation(thread.id);
      if (action === 'clear') return clearConversationHistory(thread.id);
      if (action === 'pin')
        return setConversationPreferences(thread.id, {
          pinned: !thread.pinned,
        });
      if (action === 'mute')
        return setConversationPreferences(thread.id, { muted: !thread.muted });
      return thread.unreadCount || thread.manualUnread
        ? markConversationRead(thread.id)
        : setConversationPreferences(thread.id, { manualUnread: true });
    },
    [
      clearConversationHistory,
      hideConversation,
      markConversationRead,
      setConversationPreferences,
    ],
  );

  const hadChatInStack = useRef(false);
  useEffect(() => {
    if (hadChatInStack.current && !chatInStack) {
      setActiveThread(null);
      setActiveThreadOwner(null);
      setUnreadMentionEntry(null);
      setWorkspaceContribution(null);
      setActiveThreadId(null);
    }
    hadChatInStack.current = chatInStack;
  }, [chatInStack, setActiveThreadId]);

  const closeThread = () => {
    if (workspaceOwnerRef.current !== workspaceOwner) return;
    allowChatRemoval.current = true;
    try {
      if (routeName === 'Chat' || routeName === 'Butler') goBackFrom(routeName);
    } finally {
      allowChatRemoval.current = false;
    }
  };

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(current => (current === message ? null : current));
    }, 1600);
  }, []);
  const stationOutfitSave = useStationOutfitSave({
    session,
    onSaved: () => setSelectedStationTab('posts'),
    onActionMessage: showToast,
    onActionError: error =>
      showToast(
        appErrorText(session.language, error, '操作失败', 'Action failed'),
      ),
  });

  const openedGroupId = openedThread?.groupId;
  const { refreshGroupChat, language } = session;
  const refreshOpenedGroup = useCallback(
    async (receipt?: GroupChatDetailsDTO | GroupChatLeaveResult) => {
      if (!openedGroupId || workspaceOwnerRef.current !== workspaceOwner)
        return;
      await refreshGroupChat(openedGroupId, receipt);
    },
    [openedGroupId, refreshGroupChat, workspaceOwner],
  );
  const applyOpenedGroupLeave = useCallback(
    async (revision?: number) => {
      try {
        await refreshOpenedGroup({
          ok: true,
          groupManagementRevision: revision,
        });
      } catch (error) {
        if (workspaceOwnerRef.current !== workspaceOwner) return;
        showToast(
          appErrorText(
            language,
            error,
            '群聊状态同步失败',
            'Could not refresh the group status',
          ),
        );
      }
    },
    [language, refreshOpenedGroup, showToast, workspaceOwner],
  );

  useEffect(() => {
    if (!callMinimized || canMinimizeVoiceCall(callDisplay)) return;
    setCallMinimized(false);
    if (
      !callDisplay ||
      (callDisplay.phase !== 'ended' && callDisplay.phase !== 'failed')
    )
      return;
    showToast(
      callDisplay.message ??
        textFor(
          session.language,
          callDisplay.phase === 'failed' ? '通话失败' : '通话已结束',
          callDisplay.phase === 'failed' ? 'Call failed' : 'Call ended',
        ),
    );
    callController?.dismiss();
  }, [
    callController,
    callDisplay,
    callMinimized,
    session.language,
    setCallMinimized,
    showToast,
  ]);

  const openAgentWorkspaceParticipant = useCallback(
    (workspace: AgentWorkspace, step: AgentWorkspace['steps'][number]) => {
      const thread = session.threads.find(
        item => item.agentId === step.agentId,
      );
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '这个 Agent 还没有可用会话，请先添加后再查看协作贡献。',
            'Add this Agent before opening its collaboration contribution.',
          ),
        );
        return;
      }
      setWorkspaceContribution({
        owner: workspaceOwner,
        threadId: thread.id,
        contribution: { workspace, step },
      });
      openThread(thread);
    },
    [openThread, session.language, session.threads, showToast, workspaceOwner],
  );

  const closeWorkspace = () => {
    if (workspaceOwnerRef.current !== workspaceOwner) return;
    setSelectedWorkspace(null);
    session.refreshStationContent().catch(error => {
      if (workspaceOwnerRef.current !== workspaceOwner) return;
      showToast(
        appErrorText(
          session.language,
          error,
          '无法刷新成果，请重新进入成果页。',
          'Unable to refresh outcomes. Reopen the outcomes page.',
        ),
      );
    });
  };

  useEffect(() => {
    const notice = session.realtimeNotificationNotice;
    if (!notice) {
      return;
    }
    showToast(notice.title || notice.body);
  }, [session.realtimeNotificationNotice, showToast]);

  const closePublicProfileModal = useCallback(
    () => goBackFrom('PublicProfile'),
    [],
  );
  const closeGroupJoin = useCallback(() => {
    closedGroupJoinRequest.current = activeGroupJoin?.requestId;
    goBackFrom('GroupJoin');
  }, [activeGroupJoin?.requestId]);

  const {
    chatGroupJoinApprovalEnabled,
    chatGroupJoinTaskApprovalsEnabled,
    chatGroupJoinTaskResultsEnabled,
    loadApprovedGroupThread,
  } = session;
  const showXun =
    rootFocused && selectedTab === 'messages' && Boolean(session.token);
  const showXunTasks = showXun && selectedMessageTab === 'tasks';
  const isCurrentGroupJoinTaskPage = useCurrentScope(
    showXunTasks ? workspaceOwner : null,
  );
  const groupJoinTaskData = useGroupJoinTasks({
    token: session.token,
    language,
    approvalsEnabled: showXun && chatGroupJoinTaskApprovalsEnabled === true,
    resultsEnabled: chatGroupJoinTaskResultsEnabled === true,
    myRequestsEnabled: showXunTasks && chatGroupJoinApprovalEnabled,
    onDecided: decision => {
      if (!isCurrentGroupJoinTaskPage()) return;
      showToast(
        decision === 'approve'
          ? textFor(language, '已同意入群申请', 'Join request approved')
          : textFor(language, '已拒绝入群申请', 'Join request declined'),
      );
    },
  });
  const groupJoinNotices = useMemo(
    () => session.notices.filter(isGroupJoinNotice),
    [session.notices],
  );
  const conversationNotices = useMemo(
    () => session.notices.filter(notice => !isGroupJoinNotice(notice)),
    [session.notices],
  );
  const openGroupJoin = useCallback(
    (code?: string, targetRequestId?: string) => {
      if (
        !session.user?.id ||
        !navigationRef.isReady() ||
        workspaceOwnerRef.current !== workspaceOwner
      )
        return;
      if (!chatGroupJoinApprovalEnabled) {
        showToast(
          textFor(
            language,
            '当前无法使用入群申请',
            'Group join requests are unavailable',
          ),
        );
        return;
      }
      const params = {
        ownerId: session.user.id,
        requestId: ++groupJoinRequest.current,
        ...(code ? { code } : {}),
        ...(targetRequestId ? { targetRequestId } : {}),
      };
      const from = navigationRef.getCurrentRoute()?.name;
      if (from === 'Scan') {
        navigationRef.dispatch(StackActions.replace('GroupJoin', params));
      } else {
        navigationRef.navigate('GroupJoin', params);
      }
    },
    [
      chatGroupJoinApprovalEnabled,
      language,
      session.user?.id,
      showToast,
      workspaceOwner,
    ],
  );
  const isGroupJoinCurrent = useCallback(
    () =>
      Boolean(
        activeGroupJoin &&
          closedGroupJoinRequest.current !== activeGroupJoin.requestId &&
          workspaceOwnerRef.current === workspaceOwner &&
          navigationRef.getCurrentRoute()?.key === focusedRoute?.key &&
          (
            navigationRef.getCurrentRoute()?.params as
              | RootStackParamList['GroupJoin']
              | undefined
          )?.requestId === activeGroupJoin.requestId,
      ),
    [activeGroupJoin, focusedRoute?.key, workspaceOwner],
  );
  const groupJoinTasks: GroupJoinTasks | undefined =
    chatGroupJoinApprovalEnabled
      ? {
          ...groupJoinTaskData,
          notices: groupJoinNotices,
          onOpen: notice => {
            if (
              navigationRef.getCurrentRoute()?.name !== 'Root' ||
              selectedTab !== 'messages' ||
              selectedMessageTab !== 'tasks' ||
              workspaceOwnerRef.current !== workspaceOwner
            )
              return;
            openGroupJoin(undefined, notice?.targetId ?? undefined);
            if (!notice || notice.readAt) return;
            session.markNotificationRead(notice.id).catch(() => {
              if (workspaceOwnerRef.current !== workspaceOwner) return;
              showToast(
                textFor(
                  language,
                  '无法将入群消息标为已读，请稍后重试。',
                  'Could not mark the join result as read. Try again.',
                ),
              );
            });
          },
        }
      : undefined;
  const openApprovedGroupThread = useCallback(
    async (threadId: string) => {
      if (!isGroupJoinCurrent()) return;
      const thread = await loadApprovedGroupThread(threadId);
      if (!isGroupJoinCurrent()) return;
      if (!thread)
        throw new Error(
          textFor(
            language,
            '当前无法打开群聊，请刷新入群申请',
            'Cannot open the group. Refresh your join requests.',
          ),
        );
      closedGroupJoinRequest.current = activeGroupJoin?.requestId;
      openThread(thread);
    },
    [
      activeGroupJoin?.requestId,
      isGroupJoinCurrent,
      language,
      loadApprovedGroupThread,
      openThread,
    ],
  );
  const openProfileRoute = useCallback(() => {
    if (!navigationRef.isReady()) return;
    if (navigationRef.getCurrentRoute()?.name === 'Scan') {
      navigationRef.dispatch(StackActions.replace('PublicProfile'));
    } else {
      navigationRef.navigate('PublicProfile');
    }
  }, []);
  const canOpenPersonalQRCode = useCurrentScope(
    session.token &&
      rootFocused &&
      selectedTab === 'station' &&
      !callExpanded &&
      !appCallLayerBlocking
      ? `${workspaceOwner}:${focusedRoute?.key}:${session.user?.aiId}`
      : null,
  );
  const openPersonalQRCode = (request: PersonalQRCodeRequest) => {
    const source = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    if (
      !session.token ||
      request.aiId !== session.user?.aiId ||
      !canOpenPersonalQRCode() ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.name !== 'Root' ||
      source.key !== focusedRoute?.key ||
      selectedTab !== 'station' ||
      !rootFocused ||
      qrEntryRef.current ||
      callExpanded ||
      appCallLayerBlocking
    )
      return;
    dismissedQR.current = undefined;
    const entry = { ...request, owner: workspaceOwner, sourceKey: source.key };
    qrEntryRef.current = entry;
    setQREntry(entry);
  };
  const profileFlows = useProfileFlows({
    sessionOwner: workspaceOwner,
    profileVisible: routeName === 'PublicProfile',
    language: session.language,
    user: session.user,
    loadPublicProfileByAiId: session.loadPublicProfileByAiId,
    resolveScanPayload: session.resolveScanPayload,
    openGroupJoinCode: openGroupJoin,
    showToast,
    openModal: openProfileRoute,
    openPersonalQRCode,
    closePublicProfileModal,
  });

  const openFriendThread = useCallback(
    async (friendUserId: string, isProfileCurrent?: () => boolean) => {
      const canOpen = () =>
        workspaceOwnerRef.current === workspaceOwner &&
        (!isProfileCurrent || isProfileCurrent());
      try {
        const thread = await session.openFriendThread(friendUserId);
        if (!canOpen()) return;
        openThread(thread);
      } catch (error) {
        if (!canOpen()) return;
        const message = appErrorText(
          session.language,
          error,
          '无法打开好友聊天',
          'Cannot open friend chat',
        );
        if (isProfileCurrent) throw new Error(message);
        showToast(message);
      }
    },
    [openThread, session, showToast, workspaceOwner],
  );

  const openAgentThread = useCallback(
    (agentId: string) => {
      const thread = session.threads.find(item => item.agentId === agentId);
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '这个 Agent 还没有可用会话，请先添加。',
            'Add this agent before opening its chat.',
          ),
        );
        return;
      }
      openThread(thread);
    },
    [openThread, session.language, session.threads, showToast],
  );

  // Composer attachments must travel through the same authenticated station
  // APIs as the second-floor flows. Returning a reference only after the
  // upload is confirmed prevents a picker result from being mistaken for a
  // server-backed AI context item.
  const prepareComposerTool = useCallback(
    async (
      tool: ComposerTool,
      target: ComposerToolTarget,
    ): Promise<ComposerPreparationResult> => {
      if (
        target.kind !== 'agent' ||
        !target.threadId.trim() ||
        !target.agentId?.trim() ||
        !session.threads.some(
          thread =>
            thread.id === target.threadId &&
            thread.kind === 'agent' &&
            thread.agentId === target.agentId,
        )
      ) {
        throw new Error('素材上传目标无效，请重新打开会话后重试。');
      }
      const owner = workspaceOwnerRef.current;
      const scope = workspaceChatScopeRef.current;
      const epoch = ++composerPickerEpoch.current;
      const current = () =>
        workspaceOwnerRef.current === owner &&
        workspaceChatScopeRef.current === scope &&
        composerPickerEpoch.current === epoch;
      if (tool === '相册' || tool === '拍摄') {
        const media =
          tool === '拍摄'
            ? await takeChatPhoto(session.language, false)
            : await pickStationPhotoFromLibrary();
        if (!media) return null;
        try {
          if (!current()) return null;
          const asset = await session.createStationMediaAsset({
            kind: media.kind,
            originalFilename: media.originalFilename,
            mimeType: media.mimeType,
            byteSize: media.byteSize,
            width: media.width,
            height: media.height,
            localMedia: media,
          });
          if (!current()) return null;
          return {
            kind: 'station-photo',
            id: asset.id,
            title: asset.originalFilename,
          };
        } finally {
          if (media.chatCameraKey) {
            await releaseChatCameraPhoto(media.chatCameraKey).catch(() => {
              if (current()) {
                showToast(
                  textFor(
                    session.language,
                    '暂时无法清理拍摄的临时照片。',
                    'Unable to clear the temporary capture.',
                  ),
                );
              }
            });
          }
        }
      }

      if (tool === '文件') {
        const file = await pickStationFile();
        if (!file) return null;
        try {
          if (!current()) return null;
          const asset = await session.uploadStationFileAsset(file);
          if (!current()) return null;
          if (!asset.reference) {
            throw new Error('文件解析结果缺少引用，请稍后重试。');
          }
          return asset.reference;
        } finally {
          await releaseStationFile(file);
        }
      }

      if (tool === '位置') {
        const coordinates = await getCurrentLocation();
        if (!current()) return null;
        const location = await session.resolveLocation(coordinates);
        if (!current()) return null;
        const detail = [location.displayName, location.activityArea]
          .filter(Boolean)
          .join(' · ');
        return {
          draftText: detail
            ? `位置：${detail}`
            : `位置：${coordinates.latitude.toFixed(
                5,
              )}, ${coordinates.longitude.toFixed(5)}`,
        };
      }

      throw new Error(
        textFor(
          session.language,
          `“${tool}”暂未接通后端能力。`,
          `“${tool}” is not connected to a backend capability yet.`,
        ),
      );
    },
    [session, showToast],
  );

  const composeWithButler = useCallback(
    (
      draft = '',
      references: AIContextReference[] = [],
      source?: AssistMessageSource,
      taskContext?: WorkspaceDiscussionContext,
    ) => {
      const thread = session.threads.find(
        item => item.agentId === 'miaoxun-butler',
      );
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '请先在我页的 Agent 中添加妙讯管家。',
            'Add the Miao assistant first.',
          ),
        );
        return false;
      }
      setButlerDraft(draft);
      setButlerDraftOwner(workspaceOwner);
      setButlerSource(source || { currentPage: currentScene.page });
      setButlerReferences(references);
      setButlerWorkspaceContext(taskContext);
      openThread(thread);
      return true;
    },
    [
      openThread,
      session.language,
      session.threads,
      setButlerDraft,
      setButlerDraftOwner,
      setButlerReferences,
      setButlerSource,
      setButlerWorkspaceContext,
      showToast,
      workspaceOwner,
      currentScene.page,
    ],
  );
  const readRequestWorkspace = (
    object: AIAssistObjectReference,
    references: AIContextReference[],
  ) => {
    const selected = object.scene?.workspace;
    if (!session.token || !selected)
      throw new Error('任务关联无效，请重新打开原任务。');
    if (references.length)
      throw new Error('任务讨论不能同时带入其他素材，请移除引用后重试。');
    return agentWorkspaceApi.get(session.token, selected.id).then(latest => ({
      latest,
      stale:
        latest.revision !== selected.revision ||
        latest.currentRound !== selected.currentRound,
    }));
  };
  const continueRequestWithButler = async (message: string) => {
    let taskContext: WorkspaceDiscussionContext | undefined;
    if (selectedRequest?.object?.kind === 'agent-workspace') {
      const scope = workspaceChatScope;
      const generation = requestHandoffGeneration.current;
      const { latest, stale } = await readRequestWorkspace(
        selectedRequest.object,
        requestReferences,
      );
      if (
        workspaceOwnerRef.current !== workspaceOwner ||
        workspaceChatScopeRef.current !== scope ||
        requestHandoffGeneration.current !== generation
      )
        return false;
      // This read supplies display facts and permission. The selected version
      // is retained so a later change is never silently treated as reviewed.
      taskContext = workspaceDiscussionContext(latest);
      if (stale) {
        setRequestContext(current =>
          current?.owner === workspaceOwner && current.object?.id === latest.id
            ? {
                ...current,
                object: workspaceAssistContext(
                  latest,
                  session.agents,
                  session.language,
                ),
                scene: workspaceAssistContext(
                  latest,
                  session.agents,
                  session.language,
                ).scene!,
              }
            : current,
        );
        throw new Error(
          '任务已更新，已显示当前任务。请核对轮次和成果后再次进入讨论；输入原文已保留。',
        );
      }
    }
    if (
      message.length > assistMessageLimit ||
      !composeWithButler(
        message,
        requestReferences,
        {
          currentPage: selectedRequest?.scene.page || currentScene.page,
        },
        taskContext,
      )
    )
      return false;
    setRequestComposer(null);
    updateRequestDraft('');
    setRequestContext(null);
    return true;
  };
  const submitMiaoVoice = async (
    transcript: string,
    request: object | undefined,
    signal: AbortSignal,
  ) => {
    if (
      signal.aborted ||
      !isCurrentMiaoVoice() ||
      (request && request !== activeMiaoVoiceRequest) ||
      (voiceHandoff.current && !voiceHandoff.current.aborted)
    )
      return;
    const spoken = transcript.trim();
    if (!spoken) return;
    voiceHandoff.current = signal;
    const task = request ? activeMiaoVoiceRequest?.object : undefined;
    const scene = task?.scene || currentScene;
    const reference = task ? persistentAssistReference(task) : null;
    const references = reference ? [reference] : [];
    const message = buildAssistMessage(spoken, scene, task, session.language);
    const t = (zh: string, en: string) => textFor(session.language, zh, en);
    try {
      if (message.length > assistMessageLimit)
        throw new Error(
          t(
            `需求和上下文最多 ${assistMessageLimit} 字，请精简后重试。`,
            `Shorten the request and context to ${assistMessageLimit} characters and try again.`,
          ),
        );
      const thread = session.threads.find(
        candidate => candidate.agentId === 'miaoxun-butler',
      );
      if (!thread)
        throw new Error(
          t(
            '请先在我页的 Agent 中添加妙讯管家。',
            'Add the Miao assistant in Me first.',
          ),
        );
      const scopes =
        session.ownedAgents.find(
          agent => agent.id === thread.agentId && agent.enabled,
        )?.grantedScopes || [];
      const missing = missingContextScopes(references, scopes);
      if (missing.length)
        throw new Error(
          t(
            `读取所选内容需要${agentScopeListLabel(
              missing,
              session.language,
            )}授权。`,
            `Selected content requires access: ${agentScopeListLabel(
              missing,
              session.language,
            )}.`,
          ),
        );
      let taskContext: WorkspaceDiscussionContext | undefined;
      if (task?.kind === 'agent-workspace') {
        const { latest, stale } = await readRequestWorkspace(task, references);
        if (signal.aborted || !isCurrentMiaoVoice()) return;
        if (stale)
          throw new Error(
            t(
              '任务已更新，请重新选择任务后再说一次。',
              'The task changed. Select it again and speak again.',
            ),
          );
        taskContext = workspaceDiscussionContext(latest);
      }
      if (signal.aborted || !isCurrentMiaoVoice()) return;
      if (session.isMessageSendInFlight(thread.id))
        throw new Error(
          t(
            '上一条需求仍在发送，请稍后再试。',
            'The previous request is still sending. Try again shortly.',
          ),
        );
      setMiaoVoiceRequest(null);
      openThread(thread);
      const sent = await session.sendMessage(
        thread.id,
        message,
        undefined,
        null,
        references,
        { currentPage: scene.page },
        taskContext ? undefined : true,
        taskContext,
      );
      if (!sent && workspaceOwnerRef.current === workspaceOwner)
        showToast(
          t(
            '语音需求发送未完成，请在妙讯管家聊天中核对。',
            'The voice request was not sent. Check the Butler conversation.',
          ),
        );
    } finally {
      if (voiceHandoff.current === signal) voiceHandoff.current = null;
    }
  };
  const openTaskInbox = useCallback(() => {
    closeSecondFloor();
    setSelectedTab('messages');
    setSelectedMessageTab('tasks');
  }, [closeSecondFloor]);
  const openAgentManagement = () => {
    setSelectedWorkspace(null);
    setSelectedMiaoTask(null);
    setRequestComposer(null);
    setUnreadMentionEntry(null);
    setActiveThread(null);
    setWorkspaceContribution(null);
    session.setActiveThreadId(null);
    closeSecondFloor();
    setSelectedStationTab('agents');
    setSelectedTab('station');
    if (navigationRef.isReady() && navigationRef.canGoBack()) {
      allowChatRemoval.current = true;
      try {
        navigationRef.dispatch(StackActions.popToTop());
      } finally {
        allowChatRemoval.current = false;
      }
    }
  };
  const openTask = useCallback(
    (task: AITaskDTO) => {
      if (task.kind === 'site_draft') {
        setSelectedMiaoTask({ owner: workspaceOwner, task });
        return;
      }
      const thread = session.threads.find(item => item.id === task.threadId);
      if (thread) openThread(thread);
      else
        showToast(
          textFor(
            session.language,
            '任务所属对话已不可用，请刷新后重试。',
            'This conversation is unavailable. Refresh and try again.',
          ),
        );
    },
    [openThread, session.language, session.threads, showToast, workspaceOwner],
  );

  const openObjectRequest = useCallback(
    (object: AIAssistObjectReference, presentation?: 'miaoCard') => {
      const scene = object.scene || currentScene;
      setRequestContext({
        owner: workspaceOwner,
        scene,
        object: { ...object, scene },
      });
      setRequestDraftState({
        owner: workspaceOwner,
        text: '',
      });
      setRequestComposer({ owner: workspaceOwner, presentation });
    },
    [currentScene, setRequestContext, setRequestDraftState, workspaceOwner],
  );
  const askButler = (object: AIAssistObjectReference) => {
    if (miaoVoiceActive && object.scene?.page === 'miao.feed') {
      setMiaoVoiceRequest({ owner: workspaceOwner, object });
    } else {
      openObjectRequest(object);
    }
  };

  const openedThreadId = openedThread?.id;
  const openedUnreadMention =
    unreadMentionEntry?.owner === workspaceOwner &&
    unreadMentionEntry.threadId === openedThreadId
      ? unreadMentionEntry
      : null;
  const readSequence = openedThread?.readSequence ?? 0;
  const readableSequence =
    openedThread?.messages.reduce(
      (latest, message) => Math.max(latest, message.unreadSequence ?? 0),
      activeThread?.unreadSequence ?? 0,
    ) ?? 0;
  const markThreadRead = session.markThreadRead;
  const manualUnreadOnEntry =
    session.chatConversationManagementEnabled &&
    openedThread?.manualUnread === true;
  const receiptScope = useMemo(createReceiptScope, [
    workspaceOwner,
    openedThreadId,
  ]);
  const readEntry = useRef<typeof receiptScope | null>(null);
  const useViewportRead = Boolean(
    openedThread && isOrdinaryConversation(openedThread),
  );
  const [overlayBlocking, setOverlayBlocking] = useState(false);
  const chatVisible =
    chatFocused &&
    !callExpanded &&
    !secondFloorOpen &&
    !isPostComposerOpen &&
    !requestComposerOpen &&
    !miaoTask &&
    !agentWorkspace;
  const receiptActive = Boolean(
    chatVisible &&
      launchDismissed &&
      sessionToken &&
      sessionUserId &&
      openedThreadId &&
      activeThreadOwner === sessionUserId,
  );
  const readScope = useMemo(
    () => ({
      receiptScope,
      routeKey: focusedRoute?.key,
      openedUnreadMention,
      receiptActive,
    }),
    [receiptScope, focusedRoute?.key, openedUnreadMention, receiptActive],
  );
  const isCurrentReadScreen = useCurrentScope(readScope);
  const canReadOnRoute = useCallback(
    () =>
      readScope.receiptActive &&
      isCurrentReadScreen() &&
      !receiptScope.isSuspended() &&
      navigationRef.isReady() &&
      navigationRef.getCurrentRoute()?.key === readScope.routeKey,
    [isCurrentReadScreen, readScope, receiptScope],
  );
  useEffect(() => {
    if (!openedThreadId || !chatFocused) readEntry.current = null;
  }, [openedThreadId, chatFocused]);

  const readVisibleMessages = useCallback(
    (readThrough: number) => {
      if (
        !openedThreadId ||
        openedUnreadMention ||
        !canReadOnRoute() ||
        readThrough <= readSequence
      )
        return;
      const clearManualUnread =
        readEntry.current !== receiptScope && manualUnreadOnEntry;
      readEntry.current = receiptScope;
      if (clearManualUnread)
        markThreadRead(openedThreadId, readThrough, canReadOnRoute, {
          clearManualUnread: true,
        });
      else markThreadRead(openedThreadId, readThrough, canReadOnRoute);
    },
    [
      canReadOnRoute,
      manualUnreadOnEntry,
      markThreadRead,
      openedThreadId,
      openedUnreadMention,
      readSequence,
      receiptScope,
    ],
  );
  const acknowledgeUnreadMention = useCallback(
    async (readThrough: number) => {
      if (!openedUnreadMention || !canReadOnRoute()) return;
      await markThreadRead(
        openedUnreadMention.threadId,
        readThrough,
        canReadOnRoute,
        { requireReceipt: true },
      );
    },
    [canReadOnRoute, markThreadRead, openedUnreadMention],
  );
  const returnFromUnreadMention = useCallback(() => {
    if (!isCurrentReadScreen()) return;
    setUnreadMentionEntry(entry =>
      entry === openedUnreadMention ? null : entry,
    );
  }, [isCurrentReadScreen, openedUnreadMention]);
  const onTimelineReadable = useCallback(
    (canReadNow: () => boolean) => {
      if (!openedThreadId || openedUnreadMention) return;
      const canRead = () => canReadOnRoute() && canReadNow();
      if (!canRead()) return;
      const clearManualUnread =
        readEntry.current !== receiptScope && manualUnreadOnEntry;
      // Ordinary chats must wait for a real viewport before advancing the cursor.
      if (useViewportRead && !clearManualUnread) return;
      readEntry.current = receiptScope;
      const through = useViewportRead ? readSequence : readableSequence;
      if (clearManualUnread)
        markThreadRead(openedThreadId, through, canRead, {
          clearManualUnread: true,
        });
      else if (through > readSequence)
        markThreadRead(openedThreadId, through, canRead);
    },
    [
      canReadOnRoute,
      manualUnreadOnEntry,
      markThreadRead,
      openedThreadId,
      openedUnreadMention,
      readableSequence,
      readSequence,
      receiptScope,
      useViewportRead,
    ],
  );

  const copyFriendCode = () => {
    const friendCode = session.user?.friendCode;
    if (!friendCode) return;
    Clipboard.setString(friendCode);
    showToast(textFor(session.language, '已复制 AI ID', 'AI ID copied'));
  };

  const { startQRCodeScan } = profileFlows;
  const startPendingScan = useCallback(
    (scanRoute: 'Root' | 'Scan', routeKey: string) => {
      const request = pendingScan.current;
      const route = navigationRef.getCurrentRoute();
      const root = navigationRef.getRootState()?.routes[0];
      if (
        !request ||
        request.started ||
        request.owner !== workspaceOwnerRef.current ||
        request.rootKey !== root?.key ||
        route?.name !== scanRoute ||
        route.key !== routeKey
      )
        return;
      request.started = true;
      startQRCodeScan()
        .finally(() => {
          if (pendingScan.current !== request) return;
          pendingScan.current = null;
          if (
            scanRoute === 'Scan' &&
            navigationRef.getCurrentRoute()?.key === route.key
          )
            goBackFrom('Scan');
        })
        .catch(() => undefined);
    },
    [startQRCodeScan],
  );
  const messageMenuSourceIsCurrent = (entry: MessageMenuEntry) => {
    const route = navigationRef.getCurrentRoute();
    return (
      entry.owner === workspaceOwnerRef.current &&
      route?.name === 'Root' &&
      route.key === entry.rootKey
    );
  };
  const openMessageSearch = useCallback(() => {
    setSearchQuery('');
    navigationRef.navigate('Search');
  }, []);
  const handleMessageMenuAction = (
    entry: MessageMenuEntry,
    action: MessageMenuAction,
  ) => {
    if (
      messageMenuRef.current !== entry ||
      !messageMenuSourceIsCurrent(entry) ||
      callExpanded ||
      appCallLayerBlocking ||
      (action === 'scan' && (profileFlows.isScanning() || pendingScan.current))
    )
      return;
    messageMenuRef.current = undefined;
    setMessageMenu(undefined);
    switch (action) {
      case 'close':
      case 'scan':
        dismissingMessageMenu.current = { entry, action };
        return;
      case 'search':
        openMessageSearch();
        return;
      case 'create-group':
        navigationRef.navigate('CreateGroup');
        return;
      case 'add-friend':
        navigationRef.navigate('AddFriend');
        return;
    }
  };
  const onMessageMenuDismiss = (entry: MessageMenuEntry) => {
    const dismissed = dismissingMessageMenu.current;
    if (dismissed?.entry !== entry) return;
    dismissingMessageMenu.current = undefined;
    if (!messageMenuSourceIsCurrent(entry)) return;
    if (dismissed.action === 'close') {
      entry.restoreFocus?.();
      return;
    }
    if (profileFlows.isScanning() || pendingScan.current) return;
    pendingScan.current = {
      owner: entry.owner,
      rootKey: entry.rootKey,
      started: false,
    };
    if (Platform.OS === 'ios') {
      // Keep a native presenter for the scanner and its replacement route.
      navigationRef.navigate('Scan');
    } else {
      startPendingScan('Root', entry.rootKey);
    }
  };
  const currentMessageMenuSource = useCurrentScope(
    session.token &&
      rootFocused &&
      !launchOverlayVisible &&
      selectedTab === 'messages' &&
      !secondFloorOpen &&
      !callExpanded &&
      !appCallLayerBlocking
      ? `${workspaceOwner}:${focusedRoute?.key}`
      : null,
  );
  const openMessageMenu = (
    anchorTop?: number,
    pullHintVisible?: boolean,
    restoreFocus?: () => void,
  ) => {
    const source = navigationRef.getCurrentRoute();
    if (
      !session.token ||
      !rootFocused ||
      launchOverlayVisible ||
      selectedTab !== 'messages' ||
      secondFloorOpen ||
      callExpanded ||
      appCallLayerBlocking ||
      !currentMessageMenuSource() ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.name !== 'Root' ||
      source.key !== focusedRoute?.key ||
      pendingScan.current ||
      messageMenuRef.current
    )
      return;
    const entry = {
      owner: workspaceOwner,
      rootKey: source.key,
      anchorTop,
      pullHintVisible,
      restoreFocus,
    };
    dismissingMessageMenu.current = undefined;
    messageMenuRef.current = entry;
    setMessageMenu(entry);
  };

  const isChatRoute = Boolean(openedThread) && chatInStack;
  const chatThemeScheme =
    isChatRoute || (rootThemeScheme === 'auth' && appearance === 'light')
      ? 'xun'
      : rootThemeScheme;
  const chatPalette = isChatRoute
    ? paletteForScheme('xun', appearance)
    : messagePalette;
  const isRootTabRoute = Boolean(session.token);
  const voiceDockBottomOffset = navigationHeight + 102;
  const topSafeAreaColor =
    isRootTabRoute && selectedTab !== 'station'
      ? workspacePalette(palette).background
      : palette.background;
  const bottomSafeAreaColor =
    session.token && selectedTab === 'messages' && secondFloorOpen
      ? workspacePalette(palette).background
      : isV6Scheme(rootThemeScheme)
      ? '#FFFFFF'
      : palette.surface;
  const typingThreadId =
    session.chatTypingEnabled &&
    session.user &&
    routeName === 'Chat' &&
    chatVisible &&
    !launchOverlayVisible &&
    openedThread &&
    !openedThread.agentId &&
    ((openedThread.kind === 'direct' &&
      openedThread.peerUserId &&
      !openedThread.groupId) ||
      (openedThread.groupId &&
        groupMembershipForThread(openedThread) === 'active'))
      ? openedThread.id
      : null;
  const typingPeerUserId =
    typingThreadId && openedThread?.kind === 'direct'
      ? openedThread.peerUserId ?? undefined
      : undefined;
  const { setTypingThread, reportTyping, typingSnapshot } = session;
  const isCurrentTypingThread = useCurrentScope(typingThreadId);

  useLayoutEffect(() => {
    if (!typingThreadId) return;
    setTypingThread(typingThreadId, typingPeerUserId);
    return () => setTypingThread(null);
  }, [setTypingThread, typingPeerUserId, typingThreadId]);
  const callBar =
    showCallBar && !launchOverlayVisible ? (
      <VoiceCallBar
        display={callDisplay}
        language={session.language}
        palette={conversationPalette}
        onRestore={restoreCall}
        position={callPosition}
        onPositionChange={setCallPosition}
      />
    ) : null;
  const taskOpen = Boolean(
    session.token &&
      !miaoKeyboardComposer &&
      (requestComposerOpen || miaoTask || agentWorkspace),
  );
  const [taskCallHostReady, setTaskCallHostReady] = useState(false);
  const taskRouteInStack = stackState?.routes.some(
    route => route.name === 'Task',
  );
  useEffect(() => {
    if (!taskOpen) setTaskCallHostReady(false);
  }, [taskOpen]);
  useEffect(() => {
    if (!stackState) return;
    if (taskOpen && !taskRouteInStack) navigationRef.navigate('Task');
    else if (!taskOpen && routeName === 'Task') goBackFrom('Task');
  }, [routeName, stackState, taskOpen, taskRouteInStack]);
  const openChatAttachmentPreview = (
    request: ChatAttachmentPreviewRequest,
    sourceKey: string,
  ) => {
    if (
      !openedThread ||
      request.token !== session.token ||
      workspaceOwnerRef.current !== workspaceOwner ||
      !navigationRef.isReady() ||
      callExpanded ||
      appCallLayerBlocking
    )
      return;
    const source = navigationRef.getCurrentRoute();
    if (
      !source ||
      source.key !== sourceKey ||
      (source.name !== 'Chat' &&
        source.name !== 'Butler' &&
        source.name !== 'MergedForward')
    )
      return;
    const entry = { ...request, sourceKey: source.key, owner: workspaceOwner };
    const destination = request.imagePreview
      ? 'ChatImagePreview'
      : request.attachment.kind === 'video'
      ? 'ChatVideoPreview'
      : 'ChatFilePreview';
    const params = {
      sourceKey: source.key,
      attachmentId: request.attachment.id,
    };
    Keyboard.dismiss();
    attachmentPreviewRef.current = entry;
    setAttachmentPreview(entry);
    navigationRef.navigate(destination, params);
    return () => {
      if (attachmentPreviewRef.current !== entry) return;
      attachmentPreviewRef.current = undefined;
      setAttachmentPreview(undefined);
      if (!navigationRef.isReady()) return;
      const current = navigationRef.getCurrentRoute();
      const currentParams = current?.params as
        | RootStackParamList['ChatFilePreview']
        | undefined;
      if (
        current?.name === destination &&
        currentParams?.sourceKey === params.sourceKey &&
        currentParams.attachmentId === params.attachmentId
      ) {
        allowChatRemoval.current = true;
        try {
          goBackFrom(destination);
        } finally {
          allowChatRemoval.current = false;
        }
      }
    };
  };
  const openStationPhotoPreview = (
    request: StationPhotoPreviewRequest,
    sourceKey: string,
  ) => {
    const source = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    if (
      !request.token ||
      request.token !== session.token ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.key !== sourceKey ||
      stationPhotoPreviewRef.current ||
      callExpanded ||
      appCallLayerBlocking ||
      ('workspaceId' in request.origin
        ? source.name !== 'Task' ||
          agentWorkspace?.id !== request.origin.workspaceId
        : (source.name !== 'Chat' && source.name !== 'Butler') ||
          openedThread?.id !== request.origin.threadId)
    )
      return;
    const entry = { ...request, sourceKey, owner: workspaceOwner };
    photoFocusOnReturn.current = undefined;
    stationPhotoPreviewRef.current = entry;
    setStationPhotoPreview(entry);
    Keyboard.dismiss();
    navigationRef.navigate('StationPhotoPreview', {
      sourceKey,
      assetId: request.initialId,
    });
    return () => {
      if (stationPhotoPreviewRef.current !== entry) return;
      stationPhotoPreviewRef.current = undefined;
      setStationPhotoPreview(undefined);
      allowChatRemoval.current = true;
      try {
        goBackFrom('StationPhotoPreview');
      } finally {
        allowChatRemoval.current = false;
      }
    };
  };
  const { chatGroupAnnouncementReadEnabled } = session;
  const openGroupAnnouncement = useCallback(
    (thread: ChatThread) => {
      if (
        !sessionToken ||
        !sessionUserId ||
        !chatGroupAnnouncementReadEnabled ||
        workspaceOwnerRef.current !== workspaceOwner ||
        !thread.groupId ||
        callExpanded ||
        appCallLayerBlocking ||
        !navigationRef.isReady()
      )
        return;
      const source = navigationRef.getCurrentRoute();
      if (
        !source ||
        source.key !== focusedRoute?.key ||
        (source.name === 'Root'
          ? thread.groupMembershipStatus !== 'active' || thread.hidden
          : source.name !== 'Chat' ||
            thread.id !== openedThreadId ||
            groupMembershipForThread(thread) !== 'active')
      )
        return;
      if (source.name === 'Chat') Keyboard.dismiss();
      navigationRef.navigate('GroupAnnouncement', {
        ownerId: sessionUserId,
        threadId: thread.id,
        groupId: thread.groupId,
      });
    },
    [
      appCallLayerBlocking,
      callExpanded,
      chatGroupAnnouncementReadEnabled,
      focusedRoute?.key,
      openedThreadId,
      sessionToken,
      sessionUserId,
      workspaceOwner,
    ],
  );
  const openChatForward = (source: ChatForwardSource, sourceKey: string) => {
    const origin = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    const threadId = openedThread?.id;
    if (
      !session.token ||
      !threadId ||
      workspaceOwnerRef.current !== workspaceOwner ||
      callExpanded ||
      appCallLayerBlocking ||
      origin?.key !== sourceKey ||
      (origin.name !== 'Chat' && origin.name !== 'Butler')
    )
      return;
    const entry = { ...source, sourceKey, threadId, owner: workspaceOwner };
    Keyboard.dismiss();
    forwardRequestRef.current = entry;
    setForwardRequest(entry);
    navigationRef.navigate('ChatForward', { sourceKey, threadId });
    return () => {
      if (forwardRequestRef.current !== entry) return;
      forwardRequestRef.current = undefined;
      setForwardRequest(undefined);
      allowChatRemoval.current = true;
      try {
        goBackFrom('ChatForward');
      } finally {
        allowChatRemoval.current = false;
      }
    };
  };
  const openChatMediaPage = (page: ChatMediaPage, sourceKey: string) => {
    const origin = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    const threadId = openedThread?.id;
    if (
      !session.token ||
      !threadId ||
      workspaceOwnerRef.current !== workspaceOwner ||
      origin?.key !== sourceKey ||
      (origin.name !== 'Chat' && origin.name !== 'Butler')
    )
      return;
    const entry = { ...page, sourceKey, threadId, owner: workspaceOwner };
    Keyboard.dismiss();
    chatMediaPageRef.current = entry;
    setChatMediaPage(entry);
    navigationRef.navigate(entry.name, { sourceKey, threadId });
    return () => {
      if (chatMediaPageRef.current !== entry) return;
      allowChatRemoval.current = true;
      try {
        goBackFrom(entry.name);
      } finally {
        allowChatRemoval.current = false;
        if (chatMediaPageRef.current === entry) {
          chatMediaPageRef.current = undefined;
          setChatMediaPage(undefined);
        }
      }
    };
  };
  const toast =
    toastMessage && !launchOverlayVisible ? (
      <Toast message={toastMessage} palette={palette} />
    ) : null;
  const endCall = async () => {
    const notice = await callController?.end();
    if (notice) showToast(notice);
  };
  const callPresentation = (
    <ThemeProvider scheme="xunV3" appearance={appearance}>
      <VoiceCallSheet
        display={callExpanded && !launchOverlayVisible ? callDisplay : null}
        onMinimize={() => setCallMinimized(true)}
        palette={conversationPalette}
        language={session.language}
        onAccept={() => callController?.accept()}
        onDecline={endCall}
        onEnd={endCall}
        onToggleMute={() => callController?.mute()}
        onDismiss={() => callController?.dismiss()}
      />
    </ThemeProvider>
  );
  const callOverlay = callBar ? (
    <ThemeProvider scheme="xunV3" appearance={appearance}>
      {React.cloneElement(callBar, {
        topInset:
          stationPhotoPreviewOpen ||
          (!taskOpen &&
            (rootFocused ||
              chatFocused ||
              qrOpen ||
              Boolean(activeMessageMenu) ||
              routeName === 'Scan')),
      })}
    </ThemeProvider>
  ) : null;

  const requestComposerContent =
    session.token && requestComposerOpen ? (
      <AIRequestComposer
        ref={requestComposerHandle}
        presentation={requestComposer?.presentation}
        palette={palette}
        language={session.language}
        token={session.token}
        draft={requestDraft}
        scene={selectedRequest?.scene}
        context={selectedRequest?.object}
        references={selectedRequest?.references}
        onRemoveReference={index =>
          setRequestContext(value =>
            value?.owner === workspaceOwner
              ? {
                  ...value,
                  references: value.references?.filter(
                    (_ref, i) => i !== index,
                  ),
                }
              : value,
          )
        }
        onRemoveContext={() =>
          setRequestContext(value =>
            value ? { ...value, object: undefined } : null,
          )
        }
        recovery={
          session.user ? (
            <WorkspaceSubmissionRecovery
              token={session.token}
              userId={session.user.id}
              palette={requestComposerPalette(palette, miaoKeyboardComposer)}
              language={session.language}
              onCreated={workspace => {
                if (workspaceOwnerRef.current !== workspaceOwner) return;
                setRequestComposer(null);
                setSelectedWorkspace({
                  owner: workspaceOwner,
                  workspace,
                });
              }}
            />
          ) : undefined
        }
        onChangeDraft={updateRequestDraft}
        onClose={closeRequestComposer}
        onContinue={continueRequestWithButler}
      />
    ) : null;

  const requestCloseTask = () => {
    if (
      requestComposerOpen &&
      requestComposerHandle.current?.dismissAndroidKeyboard()
    )
      return;
    setRequestComposer(null);
    setSelectedMiaoTask(null);
    if (agentWorkspace) closeWorkspace();
  };
  const taskBackgroundColor = workspacePalette(palette).background;
  const taskContent =
    session.token && taskOpen ? (
      <>
        {requestComposerOpen ? (
          requestComposerContent
        ) : agentWorkspace ? (
          <AgentWorkspaceScreen
            token={session.token}
            userId={session.user?.id || ''}
            workspace={agentWorkspace}
            initialContinuationDraft={
              selectedWorkspace?.owner === workspaceOwner
                ? selectedWorkspace.continuationDraft
                : undefined
            }
            onContinuationDraftConsumed={() =>
              setSelectedWorkspace(current =>
                current?.owner === workspaceOwner &&
                current.workspace.id === agentWorkspace.id
                  ? {
                      owner: current.owner,
                      workspace: current.workspace,
                    }
                  : current,
              )
            }
            agents={session.agents}
            palette={palette}
            language={session.language}
            onClose={closeWorkspace}
            onManageAgents={openAgentManagement}
            onOpenSource={async workspace => {
              if (
                workspaceOwnerRef.current !== workspaceOwner ||
                workspaceChatScopeRef.current !== workspaceChatScope ||
                !workspace.origin
              )
                return;
              const origin = workspace.origin;
              const thread = session.threads.find(
                item =>
                  item.id === origin.threadId &&
                  item.agentId === origin.agentId,
              );
              if (!thread) {
                showToast(
                  textFor(
                    session.language,
                    '原会话已不可用，请刷新后重试。',
                    'The original conversation is unavailable. Refresh and try again.',
                  ),
                );
                return;
              }
              try {
                await session.refreshThreadMessages(thread.id);
                if (
                  workspaceOwnerRef.current !== workspaceOwner ||
                  workspaceChatScopeRef.current !== workspaceChatScope
                )
                  return;
                setSelectedWorkspace(null);
                openThread(thread);
              } catch (issue) {
                if (workspaceOwnerRef.current === workspaceOwner)
                  showToast(
                    appErrorText(
                      session.language,
                      issue,
                      '无法读取原会话，请重试。',
                      'Unable to load the original conversation. Try again.',
                    ),
                  );
              }
            }}
            onNewTask={workspace => {
              if (workspaceOwnerRef.current !== workspaceOwner) return;
              if (workspace.executionMode === 'direct' && workspace.origin) {
                const origin = workspace.origin;
                const thread = session.threads.find(
                  item =>
                    item.id === origin.threadId &&
                    item.agentId === origin.agentId,
                );
                if (!thread) {
                  showToast(
                    textFor(
                      session.language,
                      '原专业 Agent 会话已不可用，请刷新后重试。',
                      'The original Agent conversation is unavailable. Refresh and try again.',
                    ),
                  );
                  return;
                }
                setAccessDrafts(current => ({
                  owner: workspaceOwner,
                  threads: {
                    ...(current.owner === workspaceOwner
                      ? current.threads
                      : {}),
                    [thread.id]: {
                      text: [
                        ...new Set(
                          [
                            workspace.goal,
                            ...workspace.followups,
                            ...workspace.rounds
                              .slice(1)
                              .map(round => round.instruction),
                          ].filter(Boolean),
                        ),
                      ].join('\n\n'),
                      references: workspace.contextRefs.map(reference => ({
                        ...reference,
                      })),
                      agentContextReset: true,
                    },
                  },
                }));
                setSelectedWorkspace(null);
                openThread(thread);
                return;
              }
              setRequestContext({
                owner: workspaceOwner,
                scene: {
                  page: 'miao.workspace',
                  label: textFor(
                    session.language,
                    '妙 · 协作详情',
                    'Miao · Workspace',
                  ),
                  module: {
                    key: 'workspace-details',
                    label: textFor(
                      session.language,
                      '重新发起任务',
                      'Restart a task',
                    ),
                  },
                },
                references: workspace.contextRefs.map(ref => ({
                  ...ref,
                })),
              });
              updateRequestDraft(
                [
                  workspace.goal,
                  ...workspace.followups.map(
                    text =>
                      `${textFor(
                        session.language,
                        '已补充要求',
                        'Additional requirements',
                      )}：${text}`,
                  ),
                ].join('\n\n'),
              );
              setSelectedWorkspace(null);
              setRequestComposer({ owner: workspaceOwner });
            }}
          />
        ) : miaoTask ? (
          <MiaoTaskWorkspace
            token={session.token}
            task={miaoTask}
            agents={session.agents}
            palette={palette}
            language={session.language}
            onClose={() => setSelectedMiaoTask(null)}
            onOpenSource={task => {
              setSelectedMiaoTask(null);
              openTask(task);
            }}
          />
        ) : null}
      </>
    ) : null;
  const taskElement = (
    <TaskScreen
      open={taskOpen}
      owner={workspaceOwner}
      backgroundColor={taskBackgroundColor}
      allowRemoval={() => allowChatRemoval.current}
      onRequestClose={requestCloseTask}
      callExpanded={callExpanded}
      callOwnsBack={callExpanded || appCallLayerBlocking}
      callOverlay={taskCallHostReady ? callOverlay : null}
    >
      {taskContent}
    </TaskScreen>
  );

  const shellElement = (
    <SafeAreaProvider>
      <View
        testID="app-background-root"
        style={[styles.safeArea, { backgroundColor: palette.background }]}
      >
        <SafeAreaView
          edges={['top']}
          testID="app-top-safe-area"
          accessibilityElementsHidden={launchOverlayVisible}
          importantForAccessibility={
            launchOverlayVisible ? 'no-hide-descendants' : 'auto'
          }
          style={[styles.safeArea, { backgroundColor: topSafeAreaColor }]}
        >
          <SafeAreaView
            edges={session.token ? [] : ['bottom']}
            testID="app-bottom-safe-area"
            style={[styles.safeArea, { backgroundColor: bottomSafeAreaColor }]}
          >
            {session.isRestoring ? null : session.restoreStatus ===
              'networkError' ? (
              <RestoreErrorScreen
                palette={palette}
                language={session.language}
                message={session.errorMessage}
                isBusy={session.isBusy}
                onRetry={() => {
                  session.retryRestoreSession().catch(error => {
                    showToast(
                      appErrorText(
                        session.language,
                        error,
                        '同步失败',
                        'Sync failed',
                      ),
                    );
                  });
                }}
                onSignOut={() => {
                  session.signOut().catch(error => {
                    showToast(
                      appErrorText(
                        session.language,
                        error,
                        '退出登录失败',
                        'Logout failed',
                      ),
                    );
                  });
                }}
              />
            ) : session.token ? (
              <>
                <View
                  testID="app-shell"
                  onLayout={event => {
                    const { width, height } = event.nativeEvent.layout;
                    setSecondFloorViewport(previous =>
                      previous.width === width && previous.height === height
                        ? previous
                        : { width, height },
                    );
                  }}
                  style={[
                    styles.shell,
                    {
                      backgroundColor: workspacePalette(palette).background,
                    },
                  ]}
                  pointerEvents={
                    isChatRoute || miaoKeyboardComposer ? 'none' : 'auto'
                  }
                  accessibilityElementsHidden={
                    isChatRoute || miaoKeyboardComposer
                  }
                  importantForAccessibility={
                    isChatRoute || miaoKeyboardComposer
                      ? 'no-hide-descendants'
                      : 'auto'
                  }
                >
                  {selectedTab === 'agents' ? (
                    <MiaoTaskFeed
                      key={workspaceOwner}
                      token={session.token}
                      active={
                        !isChatRoute &&
                        rootFocused &&
                        !requestComposerOpen &&
                        !miaoTask &&
                        !agentWorkspace &&
                        !isPostComposerOpen
                      }
                      palette={palette}
                      voiceMenuExpanded={miaoVoiceExpanded}
                      language={session.language}
                      agents={session.agents}
                      waterfall={miaoWaterfall}
                      onKeyboard={object =>
                        openObjectRequest(object, 'miaoCard')
                      }
                      onOpenWorkspace={workspace =>
                        setSelectedWorkspace({
                          owner: workspaceOwner,
                          workspace,
                        })
                      }
                      onOpenTask={task =>
                        setSelectedMiaoTask({ owner: workspaceOwner, task })
                      }
                      onOpenAgentParticipant={openAgentWorkspaceParticipant}
                      uiPreferences={session.uiPreferences}
                    />
                  ) : null}
                  {selectedTab === 'messages' ? (
                    <View
                      key={workspaceOwner}
                      testID="messages-underlay"
                      style={appStyles.retained}
                      pointerEvents={secondFloorOpen ? 'none' : 'auto'}
                      accessibilityElementsHidden={secondFloorOpen}
                      importantForAccessibility={
                        secondFloorOpen ? 'no-hide-descendants' : 'auto'
                      }
                    >
                      <ThemeProvider scheme="xunV3" appearance={appearance}>
                        <MessagesScreen
                          token={session.token}
                          chatSyncFailed={session.chatSyncFailed}
                          onRetryChatSync={session.incrementalSync}
                          active={
                            !secondFloorOpen &&
                            !isChatRoute &&
                            rootFocused &&
                            !isPostComposerOpen &&
                            !requestComposerOpen &&
                            !miaoTask &&
                            !agentWorkspace
                          }
                          onOpenTask={openTask}
                          onOpenWorkspace={workspace => {
                            if (workspaceOwnerRef.current !== workspaceOwner)
                              return;
                            setSelectedWorkspace({
                              owner: workspaceOwner,
                              workspace,
                            });
                          }}
                          onOpenAgentParticipant={openAgentWorkspaceParticipant}
                          onOpenSecondFloor={openSecondFloor}
                          secondFloorProgress={secondFloorProgress}
                          secondFloorViewport={secondFloorViewport}
                          onSecondFloorPreviewChange={setSecondFloorPreview}
                          uiPreferences={session.uiPreferences}
                          messageActionsOpen={
                            Boolean(activeMessageMenu) || miaoVoiceExpanded
                          }
                          palette={conversationPalette}
                          language={session.language}
                          threadList={session.threadList}
                          agents={session.agents}
                          notices={conversationNotices}
                          groupJoinTasks={groupJoinTasks}
                          unreadNoticeCount={session.unreadNoticeCount}
                          selectedMessageTab={selectedMessageTab}
                          renderUserAvatar={renderUserAvatar}
                          onOpenThread={openThread}
                          onOpenGroupAnnouncement={
                            session.chatGroupAnnouncementReadEnabled
                              ? openGroupAnnouncement
                              : undefined
                          }
                          onOpenUnreadMention={
                            session.chatGroupUnreadMentionNavigationEnabled &&
                            session.chatHistoryPaginationEnabled
                              ? openUnreadMention
                              : undefined
                          }
                          onManageConversation={
                            session.chatConversationManagementEnabled
                              ? manageConversation
                              : undefined
                          }
                          onOpenMessageActions={openMessageMenu}
                          onOpenSearch={openMessageSearch}
                          onSelectMessageTab={setSelectedMessageTab}
                          onMarkNotificationRead={session.markNotificationRead}
                          onAcceptFriendRequest={async requestId => {
                            try {
                              await session.acceptFriendRequest(requestId);
                              await session.refreshBootstrap(undefined, false);
                              showToast(
                                textFor(
                                  session.language,
                                  '已通过好友申请',
                                  'Friend request accepted',
                                ),
                              );
                            } catch (error) {
                              showToast(
                                appErrorText(
                                  session.language,
                                  error,
                                  '操作失败',
                                  'Action failed',
                                ),
                              );
                            }
                          }}
                          onRejectFriendRequest={async requestId => {
                            try {
                              await session.rejectFriendRequest(requestId);
                              await session.refreshNotifications();
                              showToast(
                                textFor(
                                  session.language,
                                  '已拒绝好友申请',
                                  'Friend request rejected',
                                ),
                              );
                            } catch (error) {
                              showToast(
                                appErrorText(
                                  session.language,
                                  error,
                                  '操作失败',
                                  'Action failed',
                                ),
                              );
                            }
                          }}
                        />
                      </ThemeProvider>
                    </View>
                  ) : null}
                  {stationVisited || selectedTab === 'station' ? (
                    <View
                      style={[
                        appStyles.retained,
                        selectedTab !== 'station' && appStyles.hidden,
                      ]}
                      pointerEvents={
                        selectedTab === 'station' ? 'auto' : 'none'
                      }
                      accessibilityElementsHidden={selectedTab !== 'station'}
                      importantForAccessibility={
                        selectedTab === 'station'
                          ? 'auto'
                          : 'no-hide-descendants'
                      }
                    >
                      <ThemeProvider scheme="station" appearance={appearance}>
                        <StationScreen
                          key={session.user?.id}
                          active={
                            selectedTab === 'station' &&
                            !isChatRoute &&
                            rootFocused &&
                            !isPostComposerOpen &&
                            !requestComposerOpen &&
                            !miaoTask &&
                            !agentWorkspace
                          }
                          pollAvatar3d={
                            routeName === 'StationContent' ||
                            routeName === 'StationOutfit'
                              ? stationVisible
                              : undefined
                          }
                          palette={palette}
                          language={session.language}
                          session={session}
                          selectedStationTab={selectedStationTab}
                          onSelectStationTab={setSelectedStationTab}
                          renderUserAvatar={renderUserAvatar}
                          onOpenLocation={() =>
                            navigationRef.navigate('StationLocation')
                          }
                          onOpenProfileEdit={() =>
                            navigationRef.navigate('StationProfileEdit')
                          }
                          onOpenAvatar3d={openStationAvatar3d}
                          onOpenOutfit={() => {
                            if (
                              session.user &&
                              workspaceOwnerRef.current === workspaceOwner &&
                              navigationRef.getCurrentRoute()?.name === 'Root'
                            ) {
                              navigationRef.navigate('StationOutfit', {
                                ownerId: session.user.id,
                              });
                            }
                          }}
                          onOpenStationContent={entry => {
                            if (
                              session.user &&
                              workspaceOwnerRef.current === workspaceOwner &&
                              navigationRef.getCurrentRoute()?.name === 'Root'
                            ) {
                              navigationRef.navigate('StationContent', {
                                entry,
                                ownerId: session.user.id,
                              });
                            }
                          }}
                          onCopyFriendCode={copyFriendCode}
                          onOpenQRCode={profileFlows.openQRCode}
                          onOpenAgentThread={openAgentThread}
                          onActionMessage={showToast}
                          onActionError={error =>
                            showToast(
                              appErrorText(
                                session.language,
                                error,
                                '操作失败',
                                'Action failed',
                              ),
                            )
                          }
                        />
                      </ThemeProvider>
                    </View>
                  ) : null}

                  <View
                    testID="root-navigation"
                    pointerEvents={
                      selectedTab === 'messages' && secondFloorOpen
                        ? 'none'
                        : undefined
                    }
                    accessibilityElementsHidden={
                      (selectedTab === 'messages' && secondFloorOpen) ||
                      undefined
                    }
                    importantForAccessibility={
                      selectedTab === 'messages' && secondFloorOpen
                        ? 'no-hide-descendants'
                        : 'auto'
                    }
                  >
                    <ThemeProvider
                      scheme={
                        selectedTab === 'messages' ? 'xunV3' : rootThemeScheme
                      }
                      appearance={appearance}
                    >
                      <BottomBar
                        palette={
                          selectedTab === 'messages'
                            ? conversationPalette
                            : palette
                        }
                        language={session.language}
                        selectedTab={selectedTab}
                        onSelectTab={tab => {
                          closeSecondFloor();
                          setSelectedTab(tab);
                        }}
                      />
                    </ThemeProvider>
                  </View>
                  {selectedTab === 'messages' && !secondFloorOpen ? (
                    <VoiceShortcutDock
                      key={`assistant:${workspaceOwner}`}
                      active={
                        !voiceCallOpen &&
                        !isChatRoute &&
                        rootFocused &&
                        !isPostComposerOpen &&
                        !requestComposerOpen &&
                        !miaoTask &&
                        !agentWorkspace
                      }
                      palette={palette}
                      language={session.language}
                      tone="xun"
                      bottomOffset={voiceDockBottomOffset}
                      onCompose={composeWithButler}
                      onOpenButler={composeWithButler}
                      onToggleFeed={openTaskInbox}
                      onExpandedChange={setMiaoVoiceExpanded}
                    />
                  ) : null}
                  {selectedTab === 'agents' ? (
                    <VoiceShortcutDock
                      key={`voice:${workspaceOwner}`}
                      active={miaoVoiceActive}
                      palette={palette}
                      language={session.language}
                      bottomOffset={voiceDockBottomOffset}
                      onExpandedChange={setMiaoVoiceExpanded}
                      onToggleFeed={() => setMiaoWaterfall(value => !value)}
                      onCompose={() => {
                        if (!selectedRequest)
                          setRequestContext({
                            owner: workspaceOwner,
                            scene: currentScene,
                          });
                        setRequestComposer({
                          owner: workspaceOwner,
                          presentation: 'miaoCard',
                        });
                      }}
                      butlerVoiceRequest={activeMiaoVoiceRequest}
                      onSubmitButlerVoice={submitMiaoVoice}
                      onCancelButlerVoiceRequest={request =>
                        setMiaoVoiceRequest(current =>
                          current === request ? null : current,
                        )
                      }
                    />
                  ) : null}
                  {selectedTab === 'messages' &&
                  (secondFloorOpen || secondFloorPreview) ? (
                    <SecondFloorEntranceLayer
                      progress={secondFloorProgress}
                      open={secondFloorOpen}
                      preview={secondFloorPreview}
                      viewport={secondFloorViewport}
                    >
                      <ThemeProvider scheme="floor" appearance={appearance}>
                        <SecondFloorScreen
                          progress={secondFloorProgress}
                          viewport={secondFloorViewport}
                          active={
                            secondFloorOpen &&
                            !isChatRoute &&
                            rootFocused &&
                            !isPostComposerOpen &&
                            !requestComposerOpen
                          }
                          onToolChange={
                            secondFloorOpen ? setSecondFloorTool : undefined
                          }
                          key={workspaceOwner}
                          language={session.language}
                          session={session}
                          onClose={closeSecondFloor}
                          onOpenFriendThread={openFriendThread}
                          onOpenProfile={profileFlows.openPublicProfileByAiId}
                          onOpenSettings={() =>
                            navigationRef.navigate('Settings')
                          }
                          onOpenDeleteAccount={() =>
                            navigationRef.navigate('DeleteAccount')
                          }
                          onOpenPostComposer={() => openPostComposer()}
                          onOpenNotices={() => {
                            closeSecondFloor();
                            setSelectedMessageTab('notice');
                          }}
                          onOpenFileAgent={reference => {
                            const thread = session.threads.find(
                              item => item.agentId === 'file-preprocessor',
                            );
                            if (!thread) {
                              openAgentThread('file-preprocessor');
                              return;
                            }
                            setAccessDrafts({
                              owner: workspaceOwner,
                              threads: {
                                [thread.id]: {
                                  text: '',
                                  references: [reference],
                                  agentContextReset: true,
                                },
                              },
                            });
                            openThread(thread);
                          }}
                        />
                      </ThemeProvider>
                    </SecondFloorEntranceLayer>
                  ) : null}
                </View>
                {miaoKeyboardComposer ? requestComposerContent : null}
              </>
            ) : (
              <AuthScreen
                palette={palette}
                language={session.language}
                isBusy={session.isBusy}
                errorMessage={session.errorMessage}
                accountDeletionReviewNeeded={
                  session.accountDeletionStatus === 'session-expired'
                }
                onSignIn={session.signIn}
                onSignUp={async (...args) => {
                  await session.signUp(...args);
                  showToast(
                    textFor(
                      session.language,
                      '注册成功，已登录妙讯',
                      'Account created and signed in',
                    ),
                  );
                }}
              />
            )}
          </SafeAreaView>
        </SafeAreaView>
        {!taskOpen && rootFocused ? callOverlay : null}
        {launchOverlayVisible ? (
          <LaunchAnimation
            showIntro={showLaunchAnimation}
            isRestoring={session.isRestoring}
            onDismiss={dismissLaunch}
            palette={palette}
            language={session.language}
          />
        ) : null}
      </View>
    </SafeAreaProvider>
  );
  const showVoiceCallEntry =
    !voiceCallOpen &&
    routeName === 'Chat' &&
    openedThread?.kind === 'direct' &&
    Boolean(openedThread.peerUserId) &&
    !openedThread.agentId &&
    !openedThread.groupId;
  const chatElement =
    session.token && openedThread ? (
      <ChatScreen
        token={session.token}
        threadSettingsOpen={threadSettingsOpen}
        onOpenThreadSettings={() => {
          if (
            !session.user ||
            workspaceChatScopeRef.current !== workspaceChatScope ||
            callExpanded ||
            appCallLayerBlocking ||
            !navigationRef.isReady() ||
            !chatFocused ||
            navigationRef.getCurrentRoute()?.key !== focusedRoute?.key
          )
            return;
          navigationRef.navigate('ThreadSettings', {
            ownerId: session.user.id,
            threadId: openedThread.id,
          });
        }}
        renderThreadSettings={settings => (
          <ThreadSettingsRegistration
            source={threadSettingsSource}
            settings={settings}
          />
        )}
        chatMessageText={session.chatMessageText}
        chatVideoEnabled={session.chatVideoEnabled}
        chatLocationEnabled={session.chatLocationEnabled}
        chatOriginalImageEnabled={session.chatOriginalImageEnabled}
        chatImageAIEnabled={session.chatImageAIEnabled}
        mergedForwardEntry={
          mergedForwardRoute?.params as
            | RootStackParamList['MergedForward']
            | undefined
        }
        onOpenMergedForward={entry => {
          if (!navigationRef.isReady()) return;
          const source = navigationRef.getCurrentRoute();
          if (
            !session.user ||
            workspaceChatScopeRef.current !== workspaceChatScope ||
            source?.key !== focusedRoute?.key ||
            (source?.name !== 'Chat' && source?.name !== 'Butler') ||
            entry.threadId !== openedThread.id ||
            callExpanded ||
            appCallLayerBlocking
          ) {
            return;
          }
          Keyboard.dismiss();
          navigationRef.navigate('MergedForward', {
            ...entry,
            ownerId: session.user.id,
          });
        }}
        onInvalidateMergedForward={() => {
          const state = navigationRef.isReady()
            ? navigationRef.getRootState()
            : undefined;
          if (!mergedForwardRoute || !state) return;
          const sourceIndex = state.routes.findIndex(
            item => item.key === mergedForwardRoute.key,
          );
          if (
            sourceIndex < 0 ||
            (sourceIndex !== state.index &&
              (sourceIndex !== state.index - 1 || !attachmentPreviewOpen))
          )
            return;
          allowChatRemoval.current = true;
          try {
            navigationRef.dispatch(
              StackActions.pop(state.index - sourceIndex + 1),
            );
          } finally {
            allowChatRemoval.current = false;
          }
        }}
        onStartVoiceCall={
          callController && showVoiceCallEntry
            ? () => callController.start(openedThread.id, openedThread.title)
            : undefined
        }
        showVoiceCallEntry={showVoiceCallEntry}
        voiceCallUnavailableReason={
          !callController && showVoiceCallEntry
            ? session.chatVoiceCalls?.enabled
              ? textFor(
                  session.language,
                  '此设备暂时无法发起语音通话。',
                  'Voice calls are unavailable on this device.',
                )
              : textFor(
                  session.language,
                  '当前服务尚未开放语音通话。',
                  'Voice calls are currently disabled on the server.',
                )
            : undefined
        }
        voiceCallOpen={voiceCallOpen}
        chatMessageReceipts={session.chatMessageReceipts}
        chatGroupMessageReceipts={session.chatGroupMessageReceipts}
        chatHistoryFiltersEnabled={session.chatHistoryFiltersEnabled}
        chatImageHistoryEnabled={session.chatImageHistoryEnabled}
        chatGroupManagementEnabled={session.chatGroupManagementEnabled}
        groupJoinApprovalEnabled={session.chatGroupJoinApprovalEnabled}
        groupMentionsEnabled={session.chatGroupMentionsEnabled}
        groupMentionAllEnabled={session.chatGroupMentionAllEnabled}
        groupModeratedRecallEnabled={session.chatGroupModeratedRecallEnabled}
        groupMemberMuteEnabled={session.chatGroupMemberMuteEnabled}
        onGroupMuteRejection={session.applyGroupMuteRejection}
        groupMessagePinEnabled={session.chatGroupMessagePinEnabled}
        groupMessagePinSyncVersion={session.groupMessagePinSyncVersion}
        groupAnnouncementReadEnabled={session.chatGroupAnnouncementReadEnabled}
        groupAnnouncementSyncVersion={session.groupAnnouncementSyncVersion}
        onOpenGroupAnnouncement={openGroupAnnouncement}
        onGroupAnnouncementChanged={state => {
          if (openedGroupId)
            session.applyGroupAnnouncementState(
              openedGroupId,
              state.version,
              state.needsConfirmation,
            );
        }}
        openUnreadMention={Boolean(openedUnreadMention)}
        onUnreadMentionRead={acknowledgeUnreadMention}
        onUnreadMentionReturnToLatest={returnFromUnreadMention}
        receiptActive={receiptActive}
        receiptObscured={appCallLayerBlocking || overlayBlocking}
        receiptScope={receiptScope}
        onTimelineReadable={onTimelineReadable}
        onReadVisibleMessages={
          useViewportRead ? readVisibleMessages : undefined
        }
        typingActive={Boolean(typingThreadId)}
        typingParticipants={
          typingSnapshot?.threadId === typingThreadId
            ? typingSnapshot.participants
            : undefined
        }
        onTypingChange={
          typingThreadId && session.canPublishTyping
            ? active => {
                if (isCurrentTypingThread())
                  reportTyping(typingThreadId, active);
              }
            : undefined
        }
        onConfirmUIPreferences={session.confirmUIPreferences}
        workspaceContribution={openedContribution}
        onOpenWorkspace={(workspace, continuationDraft) => {
          if (workspaceChatScopeRef.current !== workspaceChatScope) return;
          setSelectedWorkspace({
            owner: workspaceOwner,
            workspace,
            ...(continuationDraft ? { continuationDraft } : {}),
          });
        }}
        onAuthorizeAlbumAI={async () => openAgentManagement()}
        onAlbumChangeApplied={() => {
          if (workspaceOwnerRef.current !== workspaceOwner) return;
          session.refreshStationContent().catch(error => {
            if (workspaceOwnerRef.current !== workspaceOwner) return;
            showToast(
              appErrorText(
                session.language,
                error,
                '相册操作已完成，小站同步失败。',
                'The album change was saved. Refresh Station to sync.',
              ),
            );
          });
        }}
        onOpenAgentAccess={openAgentManagement}
        onPublishComic={draft => {
          if (
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          openPostComposer(draft);
        }}
        albums={session.stationContent.albums}
        mediaAssets={session.stationContent.mediaAssets}
        onPrepareComposerTool={prepareComposerTool}
        agentGrantedScopes={
          session.ownedAgents.find(
            agent => agent.id === openedThread.agentId && agent.enabled,
          )?.grantedScopes || []
        }
        key={`${workspaceOwner}:${openedThread.id}${contributionScope}`}
        onPreserveDraftForAccess={draft => {
          if (
            openedContribution ||
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          setAccessDrafts(current => ({
            owner: workspaceOwner,
            threads: {
              ...(current.owner === workspaceOwner ? current.threads : {}),
              [openedThread.id]: {
                ...draft,
                references: draft.references.map(reference => ({
                  ...reference,
                })),
                ...(draft.groupMentions?.length
                  ? {
                      groupMentions: draft.groupMentions.map(mention => ({
                        ...mention,
                      })),
                    }
                  : {}),
                ...(draft.source ? { source: { ...draft.source } } : {}),
                ...(draft.workspaceContext
                  ? {
                      workspaceContext: {
                        ...draft.workspaceContext,
                      },
                    }
                  : {}),
              },
            },
          }));
        }}
        initialDraft={hasButlerDraft ? butlerDraft : accessDraft?.text}
        initialGroupMentions={accessDraft?.groupMentions}
        initialContextRefs={
          hasButlerDraft ? butlerReferences : accessDraft?.references
        }
        initialAssistSource={
          hasButlerDraft ? butlerSource : accessDraft?.source
        }
        initialWorkspaceContext={
          hasButlerDraft
            ? butlerWorkspaceContext
            : accessDraft?.workspaceContext
        }
        initialReplyTarget={
          hasButlerDraft ? undefined : accessDraft?.replyTarget
        }
        initialAgentContextReset={accessDraft?.agentContextReset}
        initialContentPreviewContext={accessDraft?.contentPreviewContext}
        initialButlerContextReset={
          hasButlerDraft
            ? !butlerWorkspaceContext &&
              Boolean(
                butlerReferences.length &&
                  pendingButlerClarification(openedThread),
              )
            : accessDraft?.butlerContextReset
        }
        onInitialDraftConsumed={() => {
          if (
            openedContribution ||
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          setAccessDrafts(current => {
            if (
              current.owner !== workspaceOwner ||
              !current.threads[openedThread.id]
            )
              return current;
            const threads = { ...current.threads };
            delete threads[openedThread.id];
            return { owner: workspaceOwner, threads };
          });
          setButlerDraft('');
          setButlerReferences([]);
          setButlerSource(undefined);
          setButlerWorkspaceContext(undefined);
          setButlerDraftOwner('');
        }}
        onRefreshThread={signal =>
          session.refreshThreadMessages(openedThread.id, signal)
        }
        onLoadHistory={
          session.chatHistoryPaginationEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? request =>
                session.loadConversationHistory(openedThread.id, request)
            : undefined
        }
        forwardTargets={session.threads.filter(
          candidate =>
            candidate.id !== openedThread.id &&
            !candidate.hidden &&
            !candidate.agentId &&
            ((candidate.kind === 'direct' && Boolean(candidate.peerUserId)) ||
              (Boolean(candidate.groupId) &&
                groupMembershipForThread(candidate) === 'active')),
        )}
        chatMergedForwardEnabled={session.chatMergedForwardEnabled}
        onForwardComplete={(destination, messages) => {
          if (workspaceOwnerRef.current !== workspaceOwner) return;
          session.applyForwardReceipt(destination.id, messages);
        }}
        onForwardSuccess={() =>
          showToast(textFor(session.language, '已转发', 'Forwarded'))
        }
        palette={chatPalette}
        language={session.language}
        currentUserId={session.user?.id || ''}
        currentUserName={session.user?.displayName || ''}
        currentUserAvatarConfig={session.profile.avatarConfig}
        thread={openedThread}
        agents={session.agents}
        renderUserAvatar={renderUserAvatar}
        onBack={closeThread}
        routeFocused={chatFocused}
        renderBackGuard={onBack => (
          <ChatBackGuard
            allowRemoval={() =>
              allowChatRemoval.current ||
              workspaceOwnerRef.current !== workspaceOwner
            }
            onBack={onBack}
          />
        )}
        onSend={(...args) => session.sendMessage(openedThread.id, ...args)}
        onDeleteMessage={messageId =>
          session.deleteMessage(openedThread.id, messageId)
        }
        getDeletedMessageIds={session.getDeletedMessageIds}
        onBatchDeleteMessages={
          session.chatBatchDeleteEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? messageIds =>
                session.batchDeleteMessages(openedThread.id, messageIds)
            : undefined
        }
        onRecallMessage={(messageId, mode) =>
          mode
            ? session.recallMessage(openedThread.id, messageId, mode)
            : session.recallMessage(openedThread.id, messageId)
        }
        onSetMuted={muted => session.setThreadMuted(openedThread.id, muted)}
        onClearHistory={
          session.chatConversationManagementEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? () => session.clearConversationHistory(openedThread.id)
            : undefined
        }
        onGroupLeft={applyOpenedGroupLeave}
        onGroupChanged={refreshOpenedGroup}
        onActionError={message =>
          showToast(
            appErrorText(
              session.language,
              message,
              '操作失败',
              'Action failed',
            ),
          )
        }
        onOpenPeerProfile={
          openedThread.peerAiId
            ? () => {
                if (
                  workspaceChatScopeRef.current !== workspaceChatScope ||
                  !navigationRef.isReady() ||
                  navigationRef.getCurrentRoute()?.key !== taskSourceRoute?.key
                )
                  return;
                profileFlows
                  .openPublicProfileByAiId(openedThread.peerAiId || '')
                  .catch(() => undefined);
              }
            : undefined
        }
      />
    ) : null;
  const screenCallOverlay =
    (!taskOpen || workspacePhotoOpen) && !rootFocused ? callOverlay : null;
  const stackScreenProps = { palette, session };
  const searchElement = (
    <SearchStackScreen
      {...stackScreenProps}
      active={routeName === 'Search'}
      voiceCallOverlay={routeName === 'Search' ? screenCallOverlay : null}
      searchQuery={searchQuery}
      renderUserAvatar={renderUserAvatar}
      onCloseModal={() => goBackFrom('Search')}
      onOpenThread={openThread}
      onSelectTab={tab => {
        closeSecondFloor();
        setSelectedTab(tab);
      }}
      onComposeWithButler={composeWithButler}
      onOpenTaskInbox={openTaskInbox}
      onAssistantExpandedChange={setMiaoVoiceExpanded}
      onSearchQueryChange={setSearchQuery}
      onOpenFriendThread={openFriendThread}
      onToast={showToast}
    />
  );
  const groupJoinElement = activeGroupJoin ? (
    <GroupJoinStackScreen
      {...stackScreenProps}
      code={activeGroupJoin.code}
      targetRequestId={activeGroupJoin.targetRequestId}
      voiceCallOverlay={routeName === 'GroupJoin' ? screenCallOverlay : null}
      isGroupJoinCurrent={isGroupJoinCurrent}
      onCloseGroupJoin={closeGroupJoin}
      onOpenApprovedGroupThread={openApprovedGroupThread}
    />
  ) : null;
  const addFriendElement = session.token ? (
    <AddFriendScreen
      key={workspaceOwner}
      active={routeName === 'AddFriend'}
      token={session.token}
      palette={resolveMessagePalette(palette)}
      language={language}
      onBack={() => goBackFrom('AddFriend')}
      onOpenProfile={profile => {
        if (
          workspaceOwnerRef.current === workspaceOwner &&
          navigationRef.getCurrentRoute()?.name === 'AddFriend'
        ) {
          profileFlows.openResolvedPublicProfile(profile);
        }
      }}
      voiceCallOverlay={routeName === 'AddFriend' ? screenCallOverlay : null}
    />
  ) : null;
  const publicProfileElement = (
    <PublicProfileStackScreen
      {...stackScreenProps}
      voiceCallOverlay={
        routeName === 'PublicProfile' ? screenCallOverlay : null
      }
      profileFlows={profileFlows}
      renderUserAvatar={renderUserAvatar}
      onOpenFriendThread={openFriendThread}
      onToast={showToast}
    />
  );
  const assistRouteKey = `${
    session.user?.id || ''
  }:${selectedTab}:${selectedStationTab}:${
    focusedRoute?.key || 'Root'
  }:${isPostComposerOpen}:${secondFloorOpen}:${requestComposerOpen}:${
    miaoTask?.id || agentWorkspace?.id || ''
  }:${secondFloorTool || ''}:${openedThread?.id || ''}:${selectedMessageTab}:${
    session.token
  }`;

  const settingsElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <SettingsScreen
        active
        palette={palette}
        userName={session.user?.displayName || '未登录'}
        userRole={session.user?.role || 'user'}
        language={session.language}
        appearance={session.appearance}
        profileVisibility={session.profileVisibility}
        blockedUsersToken={session.token}
        uiPreferences={session.uiPreferences}
        onPreviewUIPreferences={session.previewUIPreferences}
        onConfirmUIPreferences={session.confirmUIPreferences}
        onResetUIPreferences={session.resetUIPreferences}
        onUndoUIPreferences={session.undoUIPreferences}
        onBack={() => goBackFrom('Settings')}
        onSetLanguage={session.setLanguage}
        onSetAppearance={session.setAppearance}
        onUpdateProfileVisibility={session.updateProfileVisibility}
        onActionError={showToast}
        onChangePassword={async (currentPassword, newPassword) => {
          await appApi.changePassword(
            session.token,
            currentPassword,
            newPassword,
          );
          showToast(
            textFor(session.language, '密码已修改', 'Password changed'),
          );
        }}
        onDeleteAccount={() => {
          navigationRef.navigate('DeleteAccount');
        }}
        onSignOut={async () => {
          try {
            await session.signOut();
          } catch (error) {
            showToast(
              appErrorText(
                session.language,
                error,
                '退出登录失败',
                'Logout failed',
              ),
            );
          }
        }}
      />
    </SafeAreaView>
  ) : null;

  const deleteAccountElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <DeleteAccountSheet
        palette={palette}
        language={session.language}
        isBusy={deletionBusy as boolean}
        status={session.accountDeletionStatus}
        onBack={() => goBackFrom('DeleteAccount')}
        onRecheck={session.recheckAccountDeletion}
        onDeleteAccount={async password => {
          if (!(await session.deleteAccount(password))) return;
          showToast(textFor(session.language, '账号已注销', 'Account deleted'));
        }}
      />
    </SafeAreaView>
  ) : null;

  const stationLocationElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StationLocationScreen
        palette={palette}
        language={session.language}
        profile={session.profile}
        onBack={() => goBackFrom('StationLocation')}
        onResolveLocation={session.resolveLocation}
        onUpdateProfile={session.updateProfile}
        onActionError={showToast}
      />
    </SafeAreaView>
  ) : null;

  const stationProfileEditElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StationProfileEditScreen
        palette={palette}
        language={session.language}
        profile={session.profile}
        onResolveLocation={session.resolveLocation}
        onBack={() => goBackFrom('StationProfileEdit')}
        onUpdateProfile={session.updateProfile}
        onActionError={showToast}
      />
    </SafeAreaView>
  ) : null;

  const ownsStationAvatar3d = useCallback(
    () =>
      activeStationAvatar3d !== null &&
      stationAvatar3dRef.current === activeStationAvatar3d &&
      workspaceOwnerRef.current === activeStationAvatar3d.owner,
    [activeStationAvatar3d],
  );
  const closeStationAvatar3d = useCallback(() => {
    if (ownsStationAvatar3d()) goBackFrom('StationAvatar3d');
  }, [ownsStationAvatar3d]);
  const refreshStationAvatar3d = useCallback(() => {
    if (ownsStationAvatar3d()) activeStationAvatar3d?.onChanged();
  }, [activeStationAvatar3d, ownsStationAvatar3d]);
  const stationAvatar3dElement = activeStationAvatar3d ? (
    <StationAvatar3dStackScreen
      backgroundColor={resolveStationColors(palette).surface}
      callOwnsBack={callExpanded || appCallLayerBlocking}
      onBack={closeStationAvatar3d}
      voiceCallOverlay={screenCallOverlay}
    >
      <Avatar3DCreateScreen
        initialBootstrap={activeStationAvatar3d.initialBootstrap}
        language={session.language}
        onBack={closeStationAvatar3d}
        onChanged={refreshStationAvatar3d}
        onSelectModel={modelId => {
          if (!ownsStationAvatar3d()) return;
          activeStationAvatar3d.onSelectModel(modelId);
          closeStationAvatar3d();
        }}
        palette={palette}
        token={session.token}
      />
    </StationAvatar3dStackScreen>
  ) : null;

  const createGroupElement = session.token ? (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: palette.background }]}
      >
        <GroupChatCreateScreen
          token={session.token}
          palette={resolveMessagePalette(palette)}
          language={session.language}
          onBack={() => goBackFrom('CreateGroup')}
          onActionError={showToast}
          onCreated={result => {
            if (navigationRef.getCurrentRoute()?.name === 'CreateGroup')
              openThread({ ...result.thread, messages: result.messages });
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  ) : null;

  const rootStatusBarStyle =
    isV6Scheme(rootThemeScheme) ||
    (rootThemeScheme === 'auth' && appearance === 'dark')
      ? 'light'
      : 'dark';
  const chatStatusBarStyle = isXunScheme(chatThemeScheme) ? 'dark' : 'light';
  const activeChatMediaPage =
    chatMediaPage?.owner === workspaceOwner &&
    chatMediaPage.threadId === openedThread?.id
      ? chatMediaPage
      : undefined;
  const activeStationPhotoPreview =
    stationPhotoPreview?.owner === workspaceOwner &&
    ('workspaceId' in stationPhotoPreview.origin
      ? stationPhotoPreview.origin.workspaceId === agentWorkspace?.id
      : stationPhotoPreview.origin.threadId === openedThread?.id)
      ? stationPhotoPreview
      : undefined;
  const chatMediaRouteOptions = {
    reduceMotion,
    callOwnsBack: callExpanded || appCallLayerBlocking,
    allowRemoval: () => allowChatRemoval.current,
  };
  const fadeAnimation = reduceMotion ? 'none' : 'fade';
  const chatRouteOptions: NativeStackNavigationOptions = {
    ...(Platform.OS === 'ios'
      ? { presentation: 'transparentModal', animation: 'none' }
      : {}),
    gestureEnabled: false,
    statusBarStyle: chatStatusBarStyle,
    animationTypeForReplace: routeName === 'Task' ? 'pop' : 'push',
  };
  const chatPageOptions = (
    routeKey: string,
    statusBarStyle: 'light' | 'dark',
  ): NativeStackNavigationOptions => ({
    presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
    // The former iOS Modal opened before its motion preference resolved.
    animation:
      Platform.OS === 'ios' && presentedChatPageKey !== routeKey
        ? 'none'
        : fadeAnimation,
    gestureEnabled: false,
    statusBarStyle,
  });
  const chatPageListeners = {
    transitionEnd: ({
      data,
      target,
    }: {
      data: { closing: boolean };
      target?: string;
    }) => {
      if (Platform.OS === 'ios' && !data.closing)
        setPresentedChatPageKey(target);
    },
  };
  const restorePhotoSourceFocus = ({
    data,
    target,
  }: {
    data: { closing: boolean };
    target?: string;
  }) => {
    const photo = photoFocusOnReturn.current;
    if (data.closing || !photo || photo.sourceKey !== target) return;
    photoFocusOnReturn.current = undefined;
    if (
      photo.owner === workspaceOwnerRef.current &&
      navigationRef.getCurrentRoute()?.key === target &&
      !callExpanded &&
      !appCallLayerBlocking
    )
      photo.restoreFocus?.();
  };

  return (
    <AIAssistProvider
      onAskButler={askButler}
      scene={currentScene}
      routeKey={
        activeMessageMenu ? `${assistRouteKey}:message-actions` : assistRouteKey
      }
    >
      <RouteElementsProvider
        shell={shellElement}
        chat={chatElement}
        settings={settingsElement}
        deleteAccount={deleteAccountElement}
        stationLocation={stationLocationElement}
        stationProfileEdit={stationProfileEditElement}
        stationAvatar3d={stationAvatar3dElement}
        stationOutfit={{
          ownerId: session.user?.id,
          owner: session.token ? workspaceOwner : '',
          palette,
          language: session.language,
          isSaving: stationOutfitSave.isSaving,
          onSave: stationOutfitSave.save,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
        }}
        stationPostComposer={{
          session,
          palette,
          language: session.language,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
          onPublished: () => {
            setSelectedTab('station');
            setSelectedStationTab('posts');
            showToast(
              textFor(session.language, '动态已发布', 'Post published'),
            );
          },
          onActionError: error =>
            showToast(
              appErrorText(
                session.language,
                error,
                '发布失败，请稍后重试',
                'Could not publish. Try again.',
              ),
            ),
        }}
        stationContent={{
          session,
          palette,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
          onSaved: () => setSelectedStationTab('posts'),
          onActionMessage: showToast,
          onActionError: error =>
            showToast(
              appErrorText(
                session.language,
                error,
                '操作失败',
                'Action failed',
              ),
            ),
        }}
        createGroup={createGroupElement}
        addFriend={addFriendElement}
        search={searchElement}
        groupJoin={groupJoinElement}
        publicProfile={publicProfileElement}
        task={taskElement}
        mergedForward={{
          ownerId: session.user?.id,
          token: session.token,
          threadId: openedThread?.id,
          language: session.language,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        groupAnnouncement={{
          token: session.token,
          screenFor: ({ ownerId, threadId, groupId }, source, scope) => {
            if (
              !session.token ||
              ownerId !== session.user?.id ||
              !session.chatGroupAnnouncementReadEnabled
            )
              return null;
            const thread = session.threads.find(item => item.id === threadId);
            if (
              thread?.groupId !== groupId ||
              (source === 'Root'
                ? thread.groupMembershipStatus !== 'active' || thread.hidden
                : source !== 'Chat' ||
                  openedThread?.id !== threadId ||
                  groupMembershipForThread(thread) !== 'active')
            )
              return null;
            return {
              scope,
              groupId,
              palette:
                source === 'Root'
                  ? conversationPalette
                  : resolveMessagePalette(chatPalette),
              language: session.language,
              minimumVersion: thread.groupAnnouncementVersion,
              syncVersion: session.groupAnnouncementSyncVersion,
              voiceCallOverlay: screenCallOverlay,
              reduceMotion,
              callOwnsBack: callExpanded || appCallLayerBlocking,
              allowRemoval: () => allowChatRemoval.current,
              onChanged: state => {
                if (workspaceOwnerRef.current !== workspaceOwner) return;
                session.applyGroupAnnouncementState(
                  groupId,
                  state.version,
                  state.needsConfirmation,
                );
              },
            };
          },
        }}
        threadSettings={{
          source: threadSettingsSource,
          ownerId: session.user?.id,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        chatAttachmentPreview={{
          request: activeAttachmentPreview
            ? {
                ...activeAttachmentPreview,
                language: session.language,
                palette: resolveMessagePalette(chatPalette),
                reduceMotion,
              }
            : undefined,
          open: openChatAttachmentPreview,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        stationPhotoPreview={{
          request: activeStationPhotoPreview,
          open: openStationPhotoPreview,
          ...chatMediaRouteOptions,
        }}
        chatForward={{
          request:
            forwardRequest?.owner === workspaceOwner &&
            forwardRequest?.threadId === openedThread?.id
              ? forwardRequest
              : undefined,
          open: openChatForward,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        chatAttachmentReview={{
          request:
            activeChatMediaPage?.name === 'ChatAttachmentReview'
              ? {
                  ...activeChatMediaPage.source,
                  sourceKey: activeChatMediaPage.sourceKey,
                  threadId: activeChatMediaPage.threadId,
                }
              : undefined,
          open: (source, sourceKey) =>
            openChatMediaPage(
              { name: 'ChatAttachmentReview', source },
              sourceKey,
            ),
          ...chatMediaRouteOptions,
        }}
        chatPhotoAlbum={{
          request:
            activeChatMediaPage?.name === 'ChatPhotoAlbum'
              ? {
                  ...activeChatMediaPage.source,
                  sourceKey: activeChatMediaPage.sourceKey,
                  threadId: activeChatMediaPage.threadId,
                }
              : undefined,
          open: (source, sourceKey) =>
            openChatMediaPage({ name: 'ChatPhotoAlbum', source }, sourceKey),
          ...chatMediaRouteOptions,
        }}
        callOverlay={screenCallOverlay}
      >
        <GestureHandlerRootView style={styles.safeArea}>
          <KeyboardProvider>
            {Platform.OS === 'android' ? (
              <StatusBar
                barStyle={
                  (isChatRoute ? chatStatusBarStyle : rootStatusBarStyle) ===
                  'light'
                    ? 'light-content'
                    : 'dark-content'
                }
              />
            ) : null}
            <OverlayProvider
              scope={assistRouteKey}
              suspendSheets={launchOverlayVisible || callExpanded}
            >
              <OverlayContent accessibilityHidden={callExpanded}>
                <NavigationContainer
                  ref={navigationRef}
                  onReady={() => setStackState(navigationRef.getRootState())}
                  onStateChange={updateStackState}
                >
                  <Stack.Navigator
                    screenOptions={({
                      route,
                      navigation,
                    }): ThemedScreenOptions => {
                      const routes = navigation.getState().routes;
                      const index = routes.findIndex(
                        item => item.key === route.key,
                      );
                      return {
                        headerShown: false,
                        animation: 'slide_from_right',
                        statusBarStyle: rootStatusBarStyle,
                        themeAppearance: appearance,
                        themeScheme: routeThemeScheme(
                          route.name,
                          routes[index - 1]?.name,
                          rootThemeScheme,
                          chatThemeScheme,
                        ),
                      };
                    }}
                    screenLayout={renderThemedRoute}
                  >
                    <Stack.Screen
                      name="Root"
                      component={RootNavScreen}
                      options={{ freezeOnBlur: false }}
                    />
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
                      options={({ route }) =>
                        chatPageOptions(route.key, chatStatusBarStyle)
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="GroupAnnouncement"
                      component={GroupAnnouncementNavScreen}
                      options={({ route }) =>
                        chatPageOptions(
                          route.key,
                          isChatRoute ? chatStatusBarStyle : rootStatusBarStyle,
                        )
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="ThreadSettings"
                      component={ThreadSettingsNavScreen}
                      options={({ route }) =>
                        chatPageOptions(route.key, chatStatusBarStyle)
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="ChatForward"
                      component={ChatForwardNavScreen}
                      options={({ route }) =>
                        chatPageOptions(route.key, chatStatusBarStyle)
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="ChatAttachmentReview"
                      component={ChatAttachmentReviewNavScreen}
                      options={({ route }) =>
                        chatPageOptions(route.key, chatStatusBarStyle)
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="ChatPhotoAlbum"
                      component={ChatPhotoAlbumNavScreen}
                      options={({ route }) =>
                        chatPageOptions(route.key, chatStatusBarStyle)
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="ChatFilePreview"
                      component={ChatAttachmentPreviewNavScreen}
                      options={{
                        presentation:
                          Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
                        animation: fadeAnimation,
                        gestureEnabled: false,
                        statusBarStyle: chatStatusBarStyle,
                      }}
                    />
                    <Stack.Screen
                      name="ChatImagePreview"
                      component={ChatAttachmentPreviewNavScreen}
                      options={{
                        presentation:
                          Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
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
                        presentation:
                          Platform.OS === 'ios' ? 'transparentModal' : 'card',
                      })}
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="StationPhotoPreview"
                      component={StationPhotoPreviewNavScreen}
                      options={({ route }) =>
                        chatPageOptions(route.key, 'light')
                      }
                      listeners={chatPageListeners}
                    />
                    <Stack.Screen
                      name="Settings"
                      component={SettingsNavScreen}
                      options={{
                        presentation: 'formSheet',
                        gestureEnabled: true,
                      }}
                    />
                    <Stack.Screen
                      name="DeleteAccount"
                      component={DeleteAccountNavScreen}
                      options={{
                        presentation: 'formSheet',
                        gestureEnabled: false,
                      }}
                    />
                    <Stack.Screen
                      name="StationLocation"
                      component={StationLocationNavScreen}
                      options={{
                        presentation: 'formSheet',
                        gestureEnabled: true,
                      }}
                    />
                    <Stack.Screen
                      name="StationProfileEdit"
                      component={StationProfileEditNavScreen}
                      options={{
                        presentation: 'formSheet',
                        gestureEnabled: false,
                      }}
                    />
                    <Stack.Screen
                      name="StationAvatar3d"
                      component={StationAvatar3dNavScreen}
                      options={
                        Platform.OS === 'android'
                          ? androidFullScreenSlideOptions(reduceMotion)
                          : {
                              presentation: 'fullScreenModal',
                              animation: 'default',
                              gestureEnabled: false,
                              statusBarStyle: 'light',
                            }
                      }
                    />
                    <Stack.Screen
                      name="StationContent"
                      component={StationContentNavScreen}
                      options={{
                        presentation:
                          Platform.OS === 'android'
                            ? 'transparentModal'
                            : 'fullScreenModal',
                        animation:
                          Platform.OS === 'android' ? fadeAnimation : 'fade',
                        gestureEnabled: false,
                        statusBarStyle: 'light',
                      }}
                    />
                    <Stack.Screen
                      name="StationOutfit"
                      component={StationOutfitNavScreen}
                      options={
                        Platform.OS === 'android'
                          ? androidFullScreenSlideOptions(reduceMotion)
                          : {
                              presentation: 'pageSheet',
                              animation: 'default',
                              gestureEnabled: true,
                              statusBarStyle: 'light',
                            }
                      }
                    />
                    <Stack.Screen
                      name="StationPostComposer"
                      component={StationPostComposerNavScreen}
                      options={{
                        ...(Platform.OS === 'android'
                          ? androidFullScreenSlideOptions(reduceMotion)
                          : {
                              presentation: 'fullScreenModal' as const,
                              animation: 'default' as const,
                              gestureEnabled: false,
                            }),
                        statusBarStyle: isChatRoute
                          ? chatStatusBarStyle
                          : rootStatusBarStyle,
                      }}
                    />
                    <Stack.Screen
                      name="CreateGroup"
                      component={CreateGroupNavScreen}
                      options={{ presentation: 'fullScreenModal' }}
                    />
                    <Stack.Screen
                      name="AddFriend"
                      component={AddFriendNavScreen}
                      options={{ presentation: 'fullScreenModal' }}
                    />
                    <Stack.Screen
                      name="Search"
                      component={SearchNavScreen}
                      options={{
                        presentation: 'fullScreenModal',
                        animation: fadeAnimation,
                        gestureEnabled: false,
                      }}
                    />
                    <Stack.Screen
                      name="GroupJoin"
                      component={GroupJoinNavScreen}
                      options={{
                        presentation: 'fullScreenModal',
                        animation: fadeAnimation,
                        gestureEnabled: false,
                      }}
                    />
                    <Stack.Screen
                      name="Scan"
                      component={ScanNavScreen}
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        gestureEnabled: false,
                      }}
                      listeners={{
                        transitionEnd: ({ data, target }) => {
                          if (!data.closing && target)
                            startPendingScan('Scan', target);
                        },
                      }}
                    />
                    <Stack.Screen
                      name="PublicProfile"
                      component={PublicProfileNavScreen}
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        gestureEnabled: false,
                        statusBarStyle: isChatRoute
                          ? chatStatusBarStyle
                          : rootStatusBarStyle,
                      }}
                    />
                    <Stack.Screen
                      name="Task"
                      component={TaskNavScreen}
                      options={{
                        ...(Platform.OS === 'android'
                          ? androidFullScreenSlideOptions(reduceMotion)
                          : {
                              presentation: 'fullScreenModal' as const,
                              animation: 'default' as const,
                              gestureEnabled: false,
                            }),
                        statusBarStyle: isChatRoute
                          ? chatStatusBarStyle
                          : rootStatusBarStyle,
                      }}
                      listeners={{
                        transitionEnd: event => {
                          restorePhotoSourceFocus(event);
                          if (!event.data.closing) setTaskCallHostReady(true);
                        },
                      }}
                    />
                  </Stack.Navigator>
                </NavigationContainer>
              </OverlayContent>
              {activeMessageMenu ? (
                <ThemeProvider scheme="xunV3" appearance={appearance}>
                  <MessageActionsOverlay
                    palette={palette}
                    language={session.language}
                    anchorTop={activeMessageMenu.anchorTop}
                    pullHintVisible={activeMessageMenu.pullHintVisible}
                    reduceMotion={reduceMotion}
                    callOverlay={callOverlay}
                    animateExit={() =>
                      dismissingMessageMenu.current?.entry ===
                        activeMessageMenu &&
                      messageMenuSourceIsCurrent(activeMessageMenu)
                    }
                    onDismiss={() => onMessageMenuDismiss(activeMessageMenu)}
                    onBack={() =>
                      handleMessageMenuAction(activeMessageMenu, 'close')
                    }
                    onStartChat={() =>
                      handleMessageMenuAction(activeMessageMenu, 'search')
                    }
                    onCreateGroup={() =>
                      handleMessageMenuAction(activeMessageMenu, 'create-group')
                    }
                    onScanQRCode={() =>
                      handleMessageMenuAction(activeMessageMenu, 'scan')
                    }
                    groupJoinAvailable={chatGroupJoinApprovalEnabled}
                    onAddFriend={() =>
                      handleMessageMenuAction(activeMessageMenu, 'add-friend')
                    }
                  />
                </ThemeProvider>
              ) : null}
              {activeQR ? (
                <ThemeProvider scheme="station" appearance={appearance}>
                  <PersonalQRCodeOverlay
                    aiId={activeQR.aiId}
                    payload={activeQR.payload}
                    palette={palette}
                    language={session.language}
                    callOverlay={callOverlay}
                    onBack={() => {
                      if (
                        qrEntryRef.current !== activeQR ||
                        callExpanded ||
                        appCallLayerBlocking
                      )
                        return;
                      dismissedQR.current = activeQR;
                      qrEntryRef.current = undefined;
                      setQREntry(undefined);
                    }}
                    animateExit={() =>
                      dismissedQR.current === activeQR &&
                      workspaceOwnerRef.current === activeQR.owner
                    }
                    onDismiss={() => {
                      if (dismissedQR.current !== activeQR) return;
                      dismissedQR.current = undefined;
                      if (
                        workspaceOwnerRef.current === activeQR.owner &&
                        navigationRef.getCurrentRoute()?.key ===
                          activeQR.sourceKey
                      )
                        activeQR.restoreFocus?.();
                    }}
                  />
                </ThemeProvider>
              ) : null}
              <OverlayHost
                onBlockingChange={setOverlayBlocking}
                handleAndroidBack={!appCallLayerBlocking}
              >
                {toast}
              </OverlayHost>
            </OverlayProvider>
            <VoiceCallLayer
              scope={workspaceOwner}
              onBlockingChange={setAppCallLayerBlocking}
              restoreKeyboardScope={
                Platform.OS === 'android' ||
                routeName === 'Task' ||
                threadSettingsOpen ||
                chatForwardOpen ||
                chatAttachmentReviewOpen ||
                routeName === 'StationContent' ||
                routeName === 'StationOutfit' ||
                isPostComposerOpen
                  ? assistRouteKey
                  : undefined
              }
            >
              {callPresentation}
            </VoiceCallLayer>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </RouteElementsProvider>
    </AIAssistProvider>
  );
}

const appStyles = StyleSheet.create({
  hidden: { display: 'none' },
  chatLayer: { ...StyleSheet.absoluteFill, zIndex: 2 },
  retained: { flex: 1 },
});
