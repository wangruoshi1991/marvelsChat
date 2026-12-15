import {
  createNavigationContainerRef,
  type EventListenerCallback,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationEventMap,
  type NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import type { GroupAnnouncementEntry } from '../ChatRouteContext';
import type { MergedForwardEntry } from '../../features/messages/ChatMergedForward';
import type { StationContentEntry } from '../../features/station/stationTypes';
import type { ComicPublishDraft } from '../../models/chatContentPreview';
import type { Appearance } from '../../shared/theme';
import type { ThemeScheme } from '../../shared/theme/tokens';
import type { RootTab } from '../../shared/ui';

export type RootStackParamList = {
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
export type RootStackRoute = keyof RootStackParamList;
type RouteTheme =
  | ThemeScheme
  | 'root'
  | 'chat'
  | 'announcement'
  | 'search'
  | 'photoSource';
export type ThemedScreenOptions = NativeStackNavigationOptions & {
  themeScheme: ThemeScheme;
  themeAppearance: Appearance;
};

export const rootTabThemes = {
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

export function routeThemeScheme(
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

export const Stack = createNativeStackNavigator<RootStackParamList>();

// Module-level ref so RootScreen can call navigate/goBack without useNavigation.
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function goBackFrom(route: RootStackRoute) {
  if (
    navigationRef.isReady() &&
    navigationRef.getCurrentRoute()?.name === route &&
    navigationRef.canGoBack()
  ) {
    navigationRef.goBack();
  }
}

export type OverlayRouteOptions = {
  statusBarStyle: 'light' | 'dark';
  fadeAnimation: 'fade' | 'none';
};

export type ChatPageTransitions = {
  chatPageOptions: (
    routeKey: string,
    statusBarStyle: 'light' | 'dark',
  ) => NativeStackNavigationOptions;
  chatPageListeners: {
    transitionEnd: EventListenerCallback<
      NativeStackNavigationEventMap,
      'transitionEnd'
    >;
  };
};
