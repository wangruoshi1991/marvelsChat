import React from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Modal,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import TestRenderer, { act } from 'react-test-renderer';
import QRCode from 'react-native-qrcode-svg';
import { QRCodeSheet } from '../src/features/qr/QRCodeSheet';
import { MessageActionSheet } from '../src/features/messages/MessageActionSheet';
import App from '../src/App';
import {
  BottomBar,
  MessageInlineAction,
  SegmentedControl,
  SheetHeader,
} from '../src/shared/ui';
import { SettingsActionButton } from '../src/shared/settingsUi';
import { ThemeProvider } from '../src/shared/theme/ThemeProvider';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { AuthScreen } from '../src/features/auth/AuthScreen';
import { appNavigation } from '../__fixtures__/appNavigation';
import { agentWorkspace } from '../__fixtures__/agentWorkspace';
import { AIAssistGestureSurface } from '../src/features/assist/AIAssistGestureSurface';
import type { AIAssistAction } from '../src/features/assist/aiAssistTypes';
import { MiaoTaskFeed } from '../src/features/miao/MiaoTaskFeed';
import { AgentWorkspaceScreen } from '../src/features/workspaces/AgentWorkspaceScreen';
import { SiteBuilder } from '../src/features/station/SiteBuilder';
import { agentWorkspaceApi } from '../src/services/api/agentWorkspaceApi';
import { PublicProfilePage } from '../src/features/profile/PublicProfilePage';
import { SearchScreen } from '../src/features/search/SearchScreen';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import type { UIPreferences } from '../src/models/uiPreferences';
import { StationPostsPanel } from '../src/features/station/StationPostsPanel';
import { semanticColors } from '../src/shared/theme/tokens';
import { SecondFloorPublish } from '../src/features/second-floor/SecondFloorPublish';
import { SecondFloorScreen } from '../src/features/second-floor/SecondFloorScreen';
import { StationPostComposerScreen } from '../src/features/station/StationPostComposerScreen';
import { StationPostComposerContent } from '../src/features/station/StationPostComposerContent';
import { Avatar3DCreateScreen } from '../src/features/station/Avatar3DCreateScreen';
import { StationAvatarSpace } from '../src/features/station/StationAvatarSpace';
import { StationContentEditorHeader } from '../src/features/station/StationContentEditorUi';
import { StationContentListScreen } from '../src/features/station/StationContentListScreen';
import { StationContentManageSheet } from '../src/features/station/StationContentManageSheet';
import { StationCreateSheet } from '../src/features/station/StationCreateSheet';
import { StationMediaPreviewScreen } from '../src/features/station/StationMediaPreviewScreen';
import * as avatar3dWorkflow from '../src/features/station/useAvatar3dWorkflow';
import { VoiceCallBar } from '../src/features/voiceCalls/VoiceCallBar';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { ChatHistoryCell } from '../src/features/messages/useChatHistoryAnchor';
import { ChatMessageItem } from '../src/features/messages/ChatMessageItem';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import { ChatAttachmentViewer } from '../src/features/messages/ChatAttachmentViewer';
import { RetrievalResultCard } from '../src/features/media-retrieval/RetrievalResultCard';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import type {
  ChatHistoryPage,
  ChatHistoryRequest,
} from '../src/features/messages/chat/useChatHistory';
import {
  defaultProfileVisibility,
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import { VoiceCallSheet } from '../src/features/voiceCalls/VoiceCallSheet';
import { createVoiceCallController } from '../src/features/voiceCalls/voiceCallController';
import type { VoiceCallDisplay } from '../src/features/voiceCalls/voiceCallPresentation';
import type {
  Avatar3DBootstrapDTO,
  ChatAttachmentDTO,
  MergedForwardItemDTO,
  PublicProfileDTO,
  StationAlbumDTO,
  StationDiaryEntryDTO,
  StationOutfitDTO,
  StationPostDTO,
} from '../src/models/api';
import { apiClient, MiaoxunApiError } from '../src/services/apiClient';
import {
  groupAnnouncementApi,
  type GroupAnnouncementState,
} from '../src/services/api/groupAnnouncementApi';
import { messageApi } from '../src/services/api/messageApi';
import * as http from '../src/services/api/http';
import { stationContentApi } from '../src/services/api/stationContentApi';
import * as chatAttachmentsApi from '../src/services/api/chatAttachmentApi';
import * as chatPhotoLibrary from '../src/services/chatPhotoLibrary';
import type { GroupMessageReceiptAvailability } from '../src/models/messageReceipts';
import * as groupReceiptsApi from '../src/services/api/groupMessageReceiptApi';
import * as stationMediaPicker from '../src/services/stationMediaPicker';
import {
  releaseVoiceCallResources,
  reserveVoiceCallResources,
} from '../src/services/voiceCall/voiceCallResources';

jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../src/features/session/useMiaoxunSession', () => ({
  useMiaoxunSession: () => ({
    ...mockSession,
    threadList: mockThreadList(mockSession.threads),
  }),
}));
jest.mock('../src/features/ai/useAITasks', () => ({
  useAITasks: () => ({
    tasks: [],
    loading: false,
    hasLoaded: true,
    error: '',
    refresh: jest.fn(),
  }),
}));
jest.mock('../src/services/api/chatContentApi', () => ({
  chatContentApi: { comics: jest.fn(async () => []) },
}));
jest.mock('../src/services/api/customStickerApi', () => ({
  customStickerApi: { list: jest.fn(async () => []) },
}));
jest.mock('../src/features/station/StationScreen', () => {
  const ReactModule = require('react');
  const NativeView = require('react-native').View;
  return {
    StationScreen: (props: unknown) =>
      mockUseRealStation
        ? ReactModule.createElement(
            jest.requireActual('../src/features/station/StationScreen')
              .StationScreen,
            props,
          )
        : ReactModule.createElement(NativeView, {
            ...(props as object),
            testID: 'retained-station-screen',
          }),
  };
});
jest.mock('../src/services/voiceCall/voiceCallMedia', () => ({
  voiceCallMediaAvailable: () => true,
}));
jest.mock('../src/features/voiceCalls/voiceCallController', () => ({
  createVoiceCallController: jest.fn(
    (options: { onDisplay: (display: VoiceCallDisplay | null) => void }) => {
      mockPublishDisplay = options.onDisplay;
      return mockCallController;
    },
  ),
}));

const first: ChatThread = {
  id: 'voice-call-first-chat',
  title: 'First chat',
  kind: 'direct',
  peerUserId: 'peer-1',
  peerAiId: 'A12345678901',
  pinned: false,
  avatarText: 'F',
  lastContent: '',
  unreadCount: 0,
  unreadSequence: 0,
  readSequence: 0,
  messages: [],
};
const second: ChatThread = {
  ...first,
  id: 'voice-call-second-chat',
  title: 'Second chat',
  peerUserId: 'peer-2',
  peerAiId: 'A12345678902',
};
const mergedForwardMessage: ChatMessage = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  threadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  senderName: 'First peer',
  senderType: 'user',
  content: '聊天记录',
  createdAt: '2026-12-07T01:00:00.000Z',
  metadata: { forwarded: true, mergedForward: { itemCount: 2 } },
};
const mergedForwardThread = {
  ...first,
  id: mergedForwardMessage.threadId,
  messages: [mergedForwardMessage],
};
const textAttachment: ChatAttachmentDTO = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  kind: 'file',
  filename: 'details.txt',
  title: 'details.txt',
  mimeType: 'text/plain',
  byteSize: 42,
  durationMs: null,
  downloadPath:
    '/api/chat-attachments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/content',
  data: {},
};
const announcementThread: ChatThread = {
  ...first,
  id: 'group-announcement-thread',
  title: 'Announcement group',
  kind: 'group',
  peerUserId: undefined,
  peerAiId: undefined,
  groupId: 'announcement-group',
  groupMembershipStatus: 'active',
  groupAnnouncementVersion: 2,
  groupAnnouncementUnread: true,
  unreadCount: 3,
};
const announcement: GroupAnnouncementState = {
  version: 2,
  content: '周末的合成群公告',
  updatedAt: '2026-12-07T01:00:00.000Z',
  needsConfirmation: true,
  confirmed: false,
};
const confirmedAnnouncement: GroupAnnouncementState = {
  ...announcement,
  needsConfirmation: false,
  confirmed: true,
};
const connected: VoiceCallDisplay = {
  peerName: first.title,
  phase: 'connected',
  muted: true,
  connectedAt: 1_700_000_000_000,
};
const diary: StationDiaryEntryDTO = {
  id: 'diary-1',
  userId: 'account-1',
  title: '今天的日记',
  body: '今天记录了小站的变化。',
  mood: '',
  visibility: 'private',
  source: 'manual',
  createdAt: '2026-12-07T01:00:00.000Z',
};
const privateAlbum: StationAlbumDTO = {
  id: 'album-1',
  userId: 'account-1',
  title: '周末的相册',
  description: '山间散步',
  visibility: 'private',
  mediaCount: 0,
  createdAt: '2026-12-07T01:00:00.000Z',
};
const outfit: StationOutfitDTO = {
  id: 'outfit-1',
  userId: 'account-1',
  title: '12/7 今日穿搭',
  note: '',
  avatarConfig: emptyProfile.avatarConfig,
  visibility: 'private',
  source: 'manual',
};
const publishedPost: StationPostDTO = {
  id: 'post-1',
  userId: 'account-1',
  body: '二楼的新动态',
  locationLabel: '',
  visibility: 'public',
  agentCapabilities: [],
  likeCount: 0,
  commentCount: 0,
  favoriteCount: 0,
  likedByMe: false,
  favoritedByMe: false,
  media: [],
};
const sessionDefaults = {
  token: 'unit-test-token',
  user: { id: 'account-1' },
  appearance: 'light',
  language: 'zh',
  isRestoring: false,
  restoreStatus: 'authenticated',
  profile: emptyProfile,
  profileVisibility: defaultProfileVisibility,
  refreshRelationships: jest.fn(async () => emptyRelationships),
  listMiaoPointLedger: jest.fn(async () => []),
  stationContent: emptyStationContent,
  relationships: emptyRelationships,
  agents: [],
  agentReadiness: {},
  ownedAgents: [],
  threads: [first, second],
  notices: [],
  searchHistory: [],
  unreadNoticeCount: 0,
  chatVoiceCalls: { enabled: true, iceServers: [] },
  chatConversationManagementEnabled: false,
  chatHistoryPaginationEnabled: false,
  chatHistoryFiltersEnabled: false,
  chatImageHistoryEnabled: false,
  chatGroupManagementEnabled: false,
  chatGroupMessageReceipts: undefined as
    | GroupMessageReceiptAvailability
    | undefined,
  chatGroupAnnouncementReadEnabled: false,
  groupAnnouncementSyncVersion: 0,
  applyGroupAnnouncementState: jest.fn(),
  applyForwardReceipt: jest.fn(),
  sendMessage: jest.fn(async () => true),
  loadConversationHistory: jest.fn<
    Promise<ChatHistoryPage>,
    [string, ChatHistoryRequest?]
  >(),
  hideConversation: jest.fn(async () => undefined),
  setActiveThreadId: jest.fn(),
  markThreadRead: jest.fn(),
  refreshStationContent: jest.fn(async () => emptyStationContent),
  refreshBootstrap: jest.fn(async () => undefined),
  loadPublicProfileByAiId: jest.fn<Promise<PublicProfileDTO>, [string]>(),
  createStationDiary: jest.fn(async () => diary),
  updateStationDiary: jest.fn(async () => diary),
  deleteStationDiary: jest.fn(async () => undefined),
  createStationOutfit: jest.fn(async () => outfit),
  createStationPost: jest.fn(async () => publishedPost),
};
let mockSession: typeof sessionDefaults & { uiPreferences?: UIPreferences } =
  sessionDefaults;
let mockUseRealStation = false;
let mockPublishDisplay: (display: VoiceCallDisplay | null) => void;
const mockCallController = {
  start: jest.fn(async () => undefined),
  accept: jest.fn(async () => undefined),
  end: jest.fn(async () => mockPublishDisplay(null)),
  mute: jest.fn(),
  dismiss: jest.fn(() => mockPublishDisplay(null)),
  setForeground: jest.fn(),
  dispose: jest.fn(),
};
let renderer: TestRenderer.ReactTestRenderer;
const originalAppState = AppState.currentState;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSession = { ...sessionDefaults, threads: [first, second] };
  mockUseRealStation = false;
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  AppState.currentState = originalAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function renderApp() {
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() => jest.advanceTimersByTime(1800));
  act(() => jest.advanceTimersByTime(300));
}
const sheet = () => renderer.root.findByType(VoiceCallSheet);
const chat = () => renderer.root.findByType(ChatScreen);
const input = () =>
  chat()
    .findAllByType(TextInput)
    .find(node => node.props.accessibilityLabel === '消息输入框')!;
const open = (thread: ChatThread) =>
  act(async () => {
    renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread);
  });
const openThreadSettings = () =>
  act(async () =>
    chat()
      .findAllByProps({ accessibilityLabel: '聊天设置' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );
const closeChat = () =>
  act(async () => {
    const back = chat()
      .findAllByProps({ accessibilityLabel: '返回' })
      .find(node => typeof node.props.onPress === 'function');
    expect(back).toBeDefined();
    back!.props.onPress();
  });
const press = (testID: string) =>
  act(async () => {
    const button = renderer.root
      .findAllByProps({ testID })
      .find(node => typeof node.props.onPress === 'function');
    expect(button).toBeDefined();
    await button!.props.onPress();
  });
const publish = (display: VoiceCallDisplay | null) =>
  act(async () => mockPublishDisplay(display));
const openSearch = () =>
  act(async () =>
    renderer.root.findByType(ThreadListScreen).props.onOpenSearch(),
  );
const searchPage = () =>
  renderer.root.findByProps({ testID: 'app-modal-search' });
const rootOverlay = () =>
  renderer.root.findByProps({ testID: 'app-overlay-host' });

const postEditor = () => renderer.root.findByType(StationPostComposerScreen);
const postComposer = () =>
  postEditor().findByType(StationPostComposerContent).props.composer;
const postRouteView = () =>
  renderer.root.findByProps({ testID: 'stack-screen-StationPostComposer' });
const openComicPost = (body: string, mediaAssetIds: string[] = []) =>
  act(async () => chat().props.onPublishComic({ body, mediaAssetIds }));
const postBack = () =>
  act(async () =>
    postEditor()
      .findAllByProps({ accessibilityLabel: '返回' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );

async function openSecondFloorPublish() {
  await act(async () =>
    renderer.root.findByType(ThreadListScreen).props.onOpenSecondFloor(),
  );
  await press('floor-tool-publish');
  const panel = renderer.root.findByType(SecondFloorPublish);
  await act(async () =>
    panel
      .findAllByProps({ accessibilityLabel: '发布动态' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );
  return panel;
}

test.each([
  'albums',
  'files',
  'relationships',
  'assets',
  'information',
  'publish',
  'permissions',
  'settings',
])(
  'Me opens the existing %s panel and returns to its retained menu',
  async tool => {
    readyStationWithoutAvatar();
    await renderApp();
    await selectMe();
    const menu = renderer.root.findByProps({ testID: 'me-home' });
    const shortcut = menu.findByProps({ testID: 'me-tool-' + tool });
    expect(shortcut.props.accessibilityRole).toBe('button');
    await press('me-tool-' + tool);
    const floor = renderer.root.findByType(SecondFloorScreen);
    expect(
      floor.findByProps({ testID: 'floor-tool-' + tool }).props
        .accessibilityState.selected,
    ).toBe(true);
    expect(
      floor.findByProps({ testID: 'floor-header-back' }).props
        .accessibilityLabel,
    ).toBe('返回我');
    expect(renderer.root.findByType(BottomBar).props.isFloating).toBe(true);
    expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe(
      'station',
    );
    await press('floor-header-back');
    await act(async () => jest.advanceTimersByTime(500));
    expect(renderer.root.findAllByType(SecondFloorScreen)).toHaveLength(0);
    expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe(
      'station',
    );
    expect(renderer.root.findByProps({ testID: 'me-home' })).toBe(menu);
  },
);

const contentList = () => renderer.root.findByType(StationContentListScreen);
const pressListButton = (accessibilityLabel: string) =>
  act(async () => {
    await contentList().findByProps({ accessibilityLabel }).props.onPress();
  });

test.each([
  { kind: 'diary', name: '日记', item: diary },
  { kind: 'album', name: '相册', item: privateAlbum },
])(
  'Me opens the owned $kind list and isolates it across accounts',
  async ({ kind, name, item }) => {
    readyStationWithoutAvatar();
    const uiPreferences = defaultUIPreferences();
    uiPreferences.hiddenModules.secondFloor = ['albums'];
    mockSession.uiPreferences = uiPreferences;
    mockSession.stationContent = {
      ...emptyStationContent,
      diaryEntries: [diary],
      albums: [privateAlbum],
    };
    await renderApp();
    await selectMe();
    const navigation = appNavigation(renderer);
    const menu = renderer.root.findByProps({ testID: 'me-home' });
    const testID = `me-${kind}-list`;
    const shortcut = menu.findByProps({ testID });
    expect(shortcut.props.accessibilityLabel).toBe(`我的${name}`);
    expect(menu.findAllByProps({ testID: 'me-tool-albums' })).toHaveLength(0);
    expect(mockSession.refreshBootstrap).toHaveBeenCalledWith(
      mockSession.token,
      false,
    );
    await press(testID);
    expect(navigation.getCurrentRoute()).toMatchObject({
      name: 'StationContent',
      params: { ownerId: item.userId, entry: { type: 'list', kind } },
    });
    expect(renderer.root.findAllByType(SecondFloorScreen)).toHaveLength(0);
    await pressListButton(item.title);
    const detail = () => renderer.root.findByType(StationContentManageSheet);
    expect(detail().props.target).toEqual({ kind, id: item.id });
    expect(detail().props.mode).toBe('detail');
    await diaryAction();
    expect(detail().props.mode).toBe('edit');
    await act(async () => navigation.goBack());
    expect(detail().props.mode).toBe('detail');
    await diaryBack();
    expect(contentList().props.kind).toBe(kind);
    await pressListButton('返回');
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
    expect(renderer.root.findByProps({ testID: 'me-home' })).toBe(menu);
    expect(menu.props.pointerEvents).toBe('auto');

    await press(testID);
    const oldOpen = shortcut.props.onPress;
    mockSession = {
      ...mockSession,
      user: { id: 'account-2' },
      token: 'second-list-account-token',
      stationContent: emptyStationContent,
    };
    await act(async () => renderer.update(<App />));
    expect(renderer.root.findAllByType(StationContentListScreen)).toHaveLength(
      0,
    );
    await selectMe();
    await act(async () => oldOpen());
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
    await press(testID);
    expect(navigation.getCurrentRoute()?.params).toMatchObject({
      ownerId: 'account-2',
    });
    expect(
      contentList().findByProps({ children: `暂无${name}` }),
    ).toBeDefined();
    expect(
      contentList().findAllByProps({ accessibilityLabel: item.title }),
    ).toHaveLength(0);
    await pressListButton(`新建${name}`);
    expect(renderer.root.findByType(StationCreateSheet).props.kind).toBe(kind);
    await diaryBack();
    expect(contentList().props.kind).toBe(kind);
  },
);

test('saving a new diary from its list returns to the list and then Me', async () => {
  readyStationWithoutAvatar();
  await renderApp();
  await selectMe();
  await press('me-diary-list');
  await pressListButton('新建日记');
  await act(async () => diaryBody().props.onChangeText(diary.body));
  await diaryAction();
  expect(mockSession.createStationDiary).toHaveBeenCalledTimes(1);
  expect(contentList().props.kind).toBe('diary');
  await pressListButton('返回');
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  expect(
    renderer.root.findByProps({ testID: 'me-home' }).props.pointerEvents,
  ).toBe('auto');
});

test('Me opens saved creations on demand and returns from the original workspace', async () => {
  readyDiaryStation();
  AppState.currentState = 'active';
  const workspace = agentWorkspace({
    status: 'succeeded',
    allowedActions: [],
    result: { kind: 'text_result', id: 'story', title: '分镜' },
  });
  jest.spyOn(agentWorkspaceApi, 'list').mockResolvedValue([workspace]);
  jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(workspace);
  await renderApp();
  await selectMe();
  const refresh = mockSession.refreshStationContent;
  refresh.mockClear();
  await press('me-creations');
  expect(refresh).toHaveBeenCalledWith(expect.any(AbortSignal));
  await press('outcome-text:story');
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Task');
  const task = renderer.root.findByType(AgentWorkspaceScreen);
  expect(task.props.workspace).toEqual(workspace);
  await act(async () => task.props.onClose());
  expect(
    renderer.root.findAllByProps({ testID: 'outcome-text:story' }).length,
  ).toBeGreaterThan(0);
});

test('the site builder is reachable through creations and retains an unsent draft on return', async () => {
  readyStationWithoutAvatar();
  AppState.currentState = 'active';
  mockSession.profile = { ...emptyProfile, userId: mockSession.user.id };
  jest.spyOn(agentWorkspaceApi, 'list').mockResolvedValue([]);
  await renderApp();
  await selectMe();
  await press('me-creations');
  expect(renderer.root.findAllByType(SiteBuilder)).toHaveLength(0);
  await press('open-site-builder');
  const field = () =>
    renderer.root.findByType(SiteBuilder).findByType(TextInput);
  act(() => field().props.onChangeText('暂存需求'));
  await act(async () =>
    renderer.root
      .findAllByProps({ accessibilityLabel: '返回我的成果' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );
  await press('open-site-builder');
  expect(field().props.value).toBe('暂存需求');
});

test('Me reflects profile counts independently of post favorites and opens the live timeline', async () => {
  readyDiaryStation();
  mockSession = {
    ...mockSession,
    profile: {
      ...emptyProfile,
      nickname: '测试昵称',
      bio: '简介',
      collectionsCount: 13,
    },
    stationContent: {
      ...mockSession.stationContent,
      posts: [{ ...publishedPost, favoritedByMe: true, favoriteCount: 98 }],
    },
  };
  await renderApp();
  await selectMe();
  const count = () => renderer.root.findByProps({ testID: 'me-collections' });
  expect(count().props.accessibilityLabel).toBe('我的收藏 13');
  expect(count().props.accessibilityRole).toBe('button');
  expect(count().findByProps({ children: 13 })).toBeDefined();
  await press('me-collections');
  expectToast(rootOverlay(), '收藏列表暂未开放');
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  expect(
    renderer.root.findByProps({ testID: 'me-home' }).props.pointerEvents,
  ).toBe('auto');
  await press('me-posts');
  const posts = renderer.root.findByType(StationPostsPanel);
  expect(posts.props.stationContent).toBe(mockSession.stationContent);
  expect(posts.props.mediaActive).toBe(true);
  expect(
    renderer.root.findByProps({ testID: 'station-diary-' + diary.id }),
  ).toBeDefined();
  await press('me-back');
  expect(posts.props.mediaActive).toBe(false);
  mockSession = {
    ...mockSession,
    profile: { ...mockSession.profile, collectionsCount: 0 },
  };
  await act(async () => renderer.update(<App />));
  expect(count().props.accessibilityLabel).toBe('我的收藏 0');
  expect(count().findByProps({ children: 0 })).toBeDefined();
});

test('Me announces zero favorites and shows the availability message in English', async () => {
  readyStationWithoutAvatar();
  mockSession.language = 'en';
  await renderApp();
  await selectMe();
  const menu = renderer.root.findByProps({ testID: 'me-home' });
  expect(
    menu.findByProps({ testID: 'me-collections' }).props.accessibilityLabel,
  ).toBe('My favorites 0');
  await press('me-collections');
  expectToast(rootOverlay(), 'The favorites list is not available yet.');
  expect(menu.props.pointerEvents).toBe('auto');
});

test('Me follows saved tool visibility and order and keeps permissions accessible in dark mode', async () => {
  readyStationWithoutAvatar();
  const uiPreferences = defaultUIPreferences();
  uiPreferences.layout.secondFloor.moduleOrder = ['assets', 'albums'];
  uiPreferences.hiddenModules.secondFloor = ['files', 'permissions'];
  mockSession = {
    ...mockSession,
    appearance: 'dark',
    uiPreferences,
  };
  await renderApp();
  await selectMe();
  const menu = renderer.root.findByProps({ testID: 'me-home' });
  const visible = menu
    .findAll(
      node =>
        node.props.testID?.startsWith('me-tool-') &&
        typeof node.props.onPress === 'function',
    )
    .map(node => node.props.testID);
  expect(visible).not.toContain('me-tool-files');
  expect(visible).toContain('me-tool-permissions');
  expect(visible.indexOf('me-tool-assets')).toBeLessThan(
    visible.indexOf('me-tool-albums'),
  );
  expect(StyleSheet.flatten(menu.props.style).backgroundColor).toBe(
    semanticColors.dark.surface,
  );
});

test('Me uses the account image path and restores its text when the image fails', async () => {
  readyStationWithoutAvatar();
  mockSession = {
    ...mockSession,
    profile: {
      ...emptyProfile,
      avatarUrl: '/api/avatar/test',
      avatarText: '岚',
    },
  };
  await renderApp();
  await selectMe();
  const avatar = renderer.root.findByProps({ testID: 'me-avatar-image' });
  expect(avatar.props.source.uri).toMatch(/\/api\/avatar\/test$/);
  await act(async () => avatar.props.onError());
  const menu = renderer.root.findByProps({ testID: 'me-home' });
  expect(menu.findAllByProps({ testID: 'me-avatar-image' })).toHaveLength(0);
  expect(
    menu.findAllByType(Text).some(node => node.props.children === '岚'),
  ).toBe(true);
});

test('Me keeps the publish draft pending confirmation and returns to its source on discard', async () => {
  readyStationWithoutAvatar();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderApp();
  await selectMe();
  await press('me-tool-publish');
  const panel = renderer.root.findByType(SecondFloorPublish);
  await act(async () =>
    panel
      .findAllByProps({ accessibilityLabel: '发布动态' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );
  await act(async () => postComposer().setBody('尚未发送的编辑内容'));
  await postBack();
  const discard = confirmPostDiscard(alert);
  expect(postComposer().body).toBe('尚未发送的编辑内容');
  expect(mockSession.createStationPost).not.toHaveBeenCalled();
  await act(async () => discard());
  expect(renderer.root.findByType(SecondFloorPublish)).toBe(panel);
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
});

test('Me opens 3D creation with the current bootstrap', async () => {
  readyAvatarStation();
  await renderApp();
  await selectMe();
  await press('me-avatar3d');
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe(
    'StationAvatar3d',
  );
  expect(avatarEditor()).toBeDefined();
});

function confirmPostDiscard(alert: jest.SpiedFunction<typeof Alert.alert>) {
  expect(alert.mock.lastCall?.[0]).toBe('放弃此次编辑？');
  const discard = alert.mock.lastCall?.[2]?.find(
    button => button.text === '放弃',
  )?.onPress;
  expect(discard).toEqual(expect.any(Function));
  return discard!;
}

function readyAvatarStation() {
  mockUseRealStation = true;
  const bootstrap: Avatar3DBootstrapDTO = {
    user: {
      id: mockSession.user.id,
      aiId: 'A12345678999',
      email: 'avatar@example.test',
      displayName: 'Avatar test',
      role: 'user',
    },
    feature: {
      enabled: true,
      generationAvailable: true,
      dailyLimit: 3,
      retentionDays: 7,
      costVersion: 'test',
      referenceGenerationEstimatedCostFen: 200,
      defaultQualityPreset: 'ultra',
      qualityPresets: [
        {
          id: 'ultra',
          label: '超精细',
          description: '测试精度',
          estimatedCostFen: 420,
        },
      ],
    },
    quota: { dailyUsed: 0, dailyRemaining: 3, hasActiveJob: false },
    jobs: [],
    activeJob: null,
    models: [],
  };
  jest.spyOn(apiClient, 'avatar3dBootstrap').mockResolvedValue(bootstrap);
  const discardDraft = jest.fn(async () => undefined);
  const realWorkflow = avatar3dWorkflow.useAvatar3dWorkflow;
  jest
    .spyOn(avatar3dWorkflow, 'useAvatar3dWorkflow')
    .mockImplementation(options => ({
      ...realWorkflow(options),
      discardDraft,
    }));
  return discardDraft;
}

const selectMe = () =>
  act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('station'),
  );
const selectStation = async () => {
  await selectMe();
  await press('me-station');
};
const openAvatarEditor = async () => {
  await selectStation();
  await press('avatar3d-create-empty');
};

const avatarEditor = () => renderer.root.findByType(Avatar3DCreateScreen);
const avatarDescription = () => avatarEditor().findByType(TextInput);
const avatarHeaderBack = () =>
  avatarEditor()
    .findAllByProps({ accessibilityLabel: '返回' })
    .find(node => typeof node.props.onPress === 'function')!;

function readyStationWithoutAvatar() {
  mockUseRealStation = true;
  jest
    .spyOn(apiClient, 'avatar3dBootstrap')
    .mockRejectedValue(
      new MiaoxunApiError('Unavailable in this fixture', { status: 404 }),
    );
}

function readyDiaryStation() {
  readyStationWithoutAvatar();
  mockSession.stationContent = {
    ...emptyStationContent,
    diaryEntries: [diary],
  };
}

function readyOutfitStation() {
  readyStationWithoutAvatar();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
}

async function openOutfitComposer() {
  const stage = renderer.root
    .findByType(StationAvatarSpace)
    .findByType(AIAssistGestureSurface);
  const actions: AIAssistAction[] = stage.props.actions;
  const more = actions.find(action => action.direction === 'left');
  expect(more?.label).toBe('更多');
  await act(async () => more!.onSelect(stage.props.object));
  const [title, , buttons] = jest.mocked(Alert.alert).mock.lastCall!;
  expect(title).toBe('更多');
  expect(buttons?.[0].text).toBe('今日穿搭');
  await act(async () => buttons![0].onPress!());
}

const outfitComposer = () => renderer.root.findByType(StationCreateSheet);
const outfitNote = () => outfitComposer().findByType(TextInput);
const outfitVisibility = () => outfitComposer().findByType(SegmentedControl);
const outfitAction = (title: string) =>
  outfitComposer()
    .findAllByType(SettingsActionButton)
    .find(button => button.props.title === title)!;

const openDiaryComposer = () =>
  act(async () =>
    renderer.root.findByType(StationAvatarSpace).props.onOpenDiary(),
  );
const diaryComposer = () => renderer.root.findByType(StationCreateSheet);
const diaryBody = () => diaryComposer().findByType(TextInput);
const diaryHeader = () => renderer.root.findByType(StationContentEditorHeader);
const diaryAction = () => act(async () => diaryHeader().props.onAction());
const diaryBack = () => act(async () => diaryHeader().props.onBack());

function expectToast(host: TestRenderer.ReactTestInstance, message: string) {
  const toast = host.findByProps({ testID: 'app-toast' });
  expect(toast.props.pointerEvents).toBe('none');
  expect(toast.findByType(Text).props.children).toBe(message);
  expect(
    renderer.root
      .findAllByType(Text)
      .filter(node => node.props.children === message),
  ).toHaveLength(1);
}

function themeScope(node: TestRenderer.ReactTestInstance) {
  let parent = node.parent;
  while (parent && parent.type !== ThemeProvider) parent = parent.parent;
  if (!parent) throw new Error('Expected a scoped theme');
  return parent.props.scheme;
}

function routeTheme(name: string) {
  const route = renderer.root.findByProps({ testID: `stack-screen-${name}` });
  const scheme = route.props.screenOptions.themeScheme;
  expect(route.findAllByType(ThemeProvider)[0].props.scheme).toBe(scheme);
  return scheme;
}

test('retains the inbox theme under chat settings and scopes call controls separately', async () => {
  await renderApp();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute()!.key;
  const inbox = renderer.root.findByType(ThreadListScreen);
  await open(first);
  await act(async () => input().props.onChangeText('主题切换保留草稿'));
  const composer = chat().findByType(ChatComposer);
  await openThreadSettings();

  expect(routeTheme('Root')).toBe('xunV3');
  expect(routeTheme('Chat')).toBe('xun');
  expect(routeTheme('ThreadSettings')).toBe('xun');
  expect(themeScope(inbox)).toBe('xunV3');
  expect(chat().props.palette.background).toBe('#f3f6f9');
  await publish(connected);
  expect(themeScope(sheet())).toBe('xunV3');
  await press('voice-call-minimize');
  expect(themeScope(renderer.root.findByType(VoiceCallBar))).toBe('xunV3');
  await publish(null);
  await act(async () => jest.advanceTimersByTime(300));
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.name).toBe('Chat');
  expect(chat().findByType(ChatComposer)).toBe(composer);
  expect(input().props.value).toBe('主题切换保留草稿');
  await closeChat();
  expect(navigation.getCurrentRoute()?.key).toBe(root);
  expect(renderer.root.findByType(ThreadListScreen)).toBe(inbox);
});

test('keeps the inbox beneath the floor while its settings inherit the floor theme', async () => {
  await renderApp();
  const inbox = renderer.root.findByType(ThreadListScreen);
  const bottom = () => renderer.root.findByType(BottomBar);
  await act(async () =>
    inbox.props.onSecondFloorPreviewChange({
      direction: 'down',
      reduceMotion: false,
      distance: 45,
    }),
  );
  expect(routeTheme('Root')).toBe('xunV3');
  expect(themeScope(renderer.root.findByType(SecondFloorScreen))).toBe('floor');
  await act(async () => inbox.props.onOpenSecondFloor());
  const floor = renderer.root.findByType(SecondFloorScreen);
  expect(routeTheme('Root')).toBe('floor');
  expect(themeScope(floor)).toBe('floor');
  expect(themeScope(inbox)).toBe('xunV3');
  expect(themeScope(bottom())).toBe('xunV3');

  await act(async () => floor.props.onOpenSettings());
  expect(routeTheme('Settings')).toBe('floor');
  const settings = renderer.root.findByType(SettingsScreen);
  expect(settings.props.palette.background).toBe('#f3f6f9');
  await act(async () => settings.props.onBack());
  expect(renderer.root.findByType(SecondFloorScreen)).toBe(floor);
  await act(async () => floor.props.onClose());
  expect(routeTheme('Root')).toBe('xunV3');
  expect(renderer.root.findByType(ThreadListScreen)).toBe(inbox);
  await act(async () => bottom().props.onSelectTab('agents'));
  expect(routeTheme('Root')).toBe('miao');
  await selectMe();
  expect(routeTheme('Root')).toBe('station');
});

test('uses the signed-out appearance and resets to the new account inbox theme', async () => {
  mockSession = { ...mockSession, token: '', appearance: 'dark' };
  await renderApp();
  const auth = renderer.root.findByType(AuthScreen);
  expect(routeTheme('Root')).toBe('auth');
  expect(themeScope(auth)).toBe('auth');
  expect(auth.props.palette.background).toBe('#0e100f');

  mockSession = { ...sessionDefaults, token: 'next-test-token' };
  await act(async () => renderer.update(<App />));
  expect(routeTheme('Root')).toBe('xunV3');
  expect(themeScope(renderer.root.findByType(ThreadListScreen))).toBe('xunV3');
});

test('minimized calls retain the owner while chats, drafts and root navigation remain usable', async () => {
  await renderApp();
  await open(first);
  await publish(connected);
  const foregroundChanges = mockCallController.setForeground.mock.calls.length;

  await press('voice-call-minimize');
  expect(sheet().props.display).toBeNull();
  expect(chat().props.voiceCallOpen).toBe(true);
  await act(async () => input().props.onChangeText('通话时保留的草稿'));
  await closeChat();
  expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);
  await open(second);
  expect(input().props.value).toBe('');
  await act(async () => input().props.onChangeText('另一会话的草稿'));
  await closeChat();

  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('station'),
  );
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
  expect(
    renderer.root.findAllByProps({ testID: 'retained-station-screen' }).length,
  ).toBeGreaterThan(0);
  await press('voice-call-bar');
  expect(sheet().props.display).toBe(connected);
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
  expect(
    renderer.root.findAllByProps({ testID: 'voice-call-bar' }),
  ).toHaveLength(0);

  await press('voice-call-minimize');
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('messages'),
  );
  await open(first);
  expect(input().props.value).toBe('通话时保留的草稿');
  await closeChat();
  await open(second);
  expect(input().props.value).toBe('另一会话的草稿');
  await press('voice-call-bar');
  expect(sheet().props.display).toBe(connected);
  expect(chat().props.thread.id).toBe(second.id);
  expect(createVoiceCallController).toHaveBeenCalledTimes(1);
  expect(mockCallController.setForeground).toHaveBeenCalledTimes(
    foregroundChanges,
  );
  expect(mockCallController.start).not.toHaveBeenCalled();
  expect(mockCallController.end).not.toHaveBeenCalled();
  expect(mockCallController.mute).not.toHaveBeenCalled();
  expect(mockCallController.dismiss).not.toHaveBeenCalled();
  expect(mockCallController.dispose).not.toHaveBeenCalled();

  await press('voice-call-mute');
  expect(mockCallController.mute).toHaveBeenCalledTimes(1);
  await press('voice-call-end');
  expect(mockCallController.end).toHaveBeenCalledTimes(1);
  expect(mockCallController.dismiss).not.toHaveBeenCalled();
  expect(sheet().props.display).toBeNull();
  expect(chat().props.thread.id).toBe(second.id);
  expect(input().props.value).toBe('另一会话的草稿');
});

test('expanded call controls suppress read receipts until the visible chat is restored', async () => {
  await renderApp();
  await open(first);
  await publish(connected);
  expect(chat().props.receiptActive).toBe(false);
  mockSession = {
    ...mockSession,
    threads: [
      {
        ...first,
        unreadCount: 3,
        unreadSequence: 3,
        messages: [
          {
            id: 'new-message-during-call',
            threadId: first.id,
            unreadSequence: 3,
            senderType: 'user',
            senderName: first.title,
            content: '通话界面覆盖期间收到的消息',
            metadata: { senderUserId: first.peerUserId },
          },
        ],
      },
      second,
    ],
  };
  await act(async () => renderer.update(<App />));
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();

  await press('voice-call-minimize');
  expect(chat().props.receiptActive).toBe(true);
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();
  await act(async () => chat().props.onReadVisibleMessages(3));
  expect(mockSession.markThreadRead).toHaveBeenCalledWith(
    first.id,
    3,
    expect.any(Function),
  );
  const currentReadScreen = mockSession.markThreadRead.mock.calls.at(-1)![2];
  expect(currentReadScreen()).toBe(true);
  mockSession.markThreadRead.mockClear();
  await press('voice-call-bar');
  expect(currentReadScreen()).toBe(false);
  expect(chat().props.receiptActive).toBe(false);
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();
});

test.each(['ended', 'failed'] as const)(
  'a minimized %s call clears once and the next incoming call opens above the current chat',
  async phase => {
    await renderApp();
    await open(second);
    await publish(connected);
    await press('voice-call-minimize');
    await act(async () => input().props.onChangeText('保持当前输入'));

    const message = phase === 'ended' ? '对方已挂断' : '语音连接已断开';
    await publish({ ...connected, phase, message });
    expect(mockCallController.dismiss).toHaveBeenCalledTimes(1);
    expect(mockCallController.end).not.toHaveBeenCalled();
    expect(sheet().props.display).toBeNull();
    expect(
      renderer.root.findAllByProps({ testID: 'voice-call-bar' }),
    ).toHaveLength(0);
    expect(chat().props.thread.id).toBe(second.id);
    expect(input().props.value).toBe('保持当前输入');
    expectToast(rootOverlay(), message);
    await act(async () => renderer.update(<App />));
    expect(mockCallController.dismiss).toHaveBeenCalledTimes(1);
    expectToast(rootOverlay(), message);

    const incoming: VoiceCallDisplay = {
      peerName: 'Another caller',
      phase: 'incoming',
      muted: false,
    };
    await publish(incoming);
    expect(sheet().props.display).toBe(incoming);
    expect(chat().props.thread.id).toBe(second.id);
    expect(chat().props.receiptActive).toBe(false);
    await press('voice-call-accept');
    expect(mockCallController.accept).toHaveBeenCalledTimes(1);
    expect(createVoiceCallController).toHaveBeenCalledTimes(1);
    expect(mockCallController.dispose).not.toHaveBeenCalled();
  },
);

function expectOwnedSheet() {
  expect(renderer.root.findAllByType(VoiceCallSheet)).toHaveLength(1);
  const layer = renderer.root.findByProps({
    testID: 'voice-call-overlay-host',
  });
  expect(layer.findByProps({ testID: 'voice-call-sheet' })).toBeDefined();
  expect(sheet().props.display).toBe(connected);
}

test('search owns the only call controls and preserves its query on repeated restore', async () => {
  await renderApp();
  await publish(connected);
  await press('voice-call-minimize');
  await openSearch();
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Search');
  await act(async () =>
    renderer.root.findByType(SearchScreen).props.onChangeQuery('保留搜索条件'),
  );
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await press('voice-call-bar');
    expectOwnedSheet();
    expect(searchPage().findAllByType(VoiceCallSheet)).toHaveLength(0);
    expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Search');
    expect(renderer.root.findByType(SearchScreen).props.query).toBe(
      '保留搜索条件',
    );
    await press('voice-call-minimize');
  }
  const notice = '搜索操作反馈';
  await act(async () =>
    renderer.root.findByType(SearchScreen).props.onError(notice),
  );
  const overlay = rootOverlay();
  expectToast(overlay, notice);
  await act(async () => renderer.root.findByType(SearchScreen).props.onBack());
  expect(rootOverlay()).toBe(overlay);
  expectToast(overlay, notice);
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  expect(renderer.root.findAllByType(VoiceCallSheet)).toHaveLength(1);
  await press('voice-call-bar');
  expect(sheet().props.display).toBe(connected);
  expect(mockCallController.end).not.toHaveBeenCalled();
  expect(mockCallController.dispose).not.toHaveBeenCalled();
});

test('the comic post editor preserves its draft through calls and returns to the original chat', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  await renderApp();
  await open(first);
  const navigation = appNavigation(renderer);
  const chatRoute = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('聊天中独立保留的草稿'));
  await publish(connected);
  await press('voice-call-minimize');
  await openComicPost('保留动态草稿', ['existing-comic-image']);
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('StationPostComposer');
  expect(postEditor().findAllByType(Modal)).toHaveLength(0);
  expect(postComposer().body).toBe('保留动态草稿');
  expect(postComposer().visibility).toBe('private');
  expect(postComposer().attachments[0]).toMatchObject({
    source: 'existingAsset',
    assetId: 'existing-comic-image',
  });
  expect(postRouteView().findByType(VoiceCallBar)).toBeDefined();
  await act(async () => postComposer().setBody('通话期间继续编辑'));
  await press('voice-call-bar');
  expectOwnedSheet();
  expect(postRouteView().findAllByType(VoiceCallSheet)).toHaveLength(0);
  expect(postComposer().body).toBe('通话期间继续编辑');
  await press('voice-call-minimize');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(postComposer().body).toBe('通话期间继续编辑');
  expect(mockCallController.end).not.toHaveBeenCalled();
  await postBack();
  await act(async () => confirmPostDiscard(alert)());
  expect(navigation.getCurrentRoute()?.key).toBe(chatRoute?.key);
  expect(input().props.value).toBe('聊天中独立保留的草稿');
  expect(renderer.root.findAllByType(StationPostComposerScreen)).toHaveLength(
    0,
  );
});

test('incoming and expanded call controls take precedence over an open conversation confirmation', async () => {
  mockSession.chatConversationManagementEnabled = true;
  await renderApp();
  const row = renderer.root
    .findAllByProps({ testID: `conversation-row-${first.id}` })
    .find(node => typeof node.props.onLongPress === 'function');
  expect(row).toBeDefined();
  await act(async () => row!.props.onLongPress());
  await press('conversation-menu-hide');

  const activeOverlay = () =>
    rootOverlay().findByProps({ testID: 'overlay-top-sheet' });
  const confirmation = () =>
    rootOverlay().findByProps({ testID: 'conversation-actions-panel' });
  expect(activeOverlay().props.pointerEvents).toBe('auto');
  expect(
    confirmation().findByProps({ testID: 'conversation-actions-title' }),
  ).toBeDefined();

  const incoming: VoiceCallDisplay = {
    peerName: 'Another caller',
    phase: 'incoming',
    muted: false,
  };
  await publish(incoming);
  expect(sheet().props.display).toBe(incoming);
  expect(activeOverlay().props.pointerEvents).toBe('none');
  expect(activeOverlay().props.accessibilityElementsHidden).toBe(true);
  await press('voice-call-accept');
  expect(mockCallController.accept).toHaveBeenCalledTimes(1);

  await publish(connected);
  expect(sheet().props.display).toBe(connected);
  expect(activeOverlay().props.pointerEvents).toBe('none');
  await press('voice-call-minimize');
  expect(sheet().props.display).toBeNull();
  expect(activeOverlay().props.pointerEvents).toBe('auto');
  expect(activeOverlay().props.accessibilityElementsHidden).toBe(false);
  expect(
    confirmation().findByProps({ testID: 'conversation-actions-title' }).props
      .children,
  ).toBe('删除会话');
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  expect(mockSession.hideConversation).not.toHaveBeenCalled();
  await press('conversation-confirm-submit');
  expect(mockSession.hideConversation).toHaveBeenCalledWith(first.id);
  expect(mockSession.threads).toEqual([first, second]);
  await act(async () => jest.advanceTimersByTime(450));
  expect(
    renderer.root.findAllByProps({ testID: 'conversation-actions-panel' }),
  ).toHaveLength(0);
  expect(renderer.root.findByType(VoiceCallBar)).toBeDefined();
});

test('the handle position belongs to one call and clears before the next call', async () => {
  await renderApp();
  await publish(connected);
  await press('voice-call-minimize');
  const position = { x: 0.25, y: 0.75 };
  await act(async () =>
    renderer.root.findByType(VoiceCallBar).props.onPositionChange(position),
  );
  await press('voice-call-bar');
  await press('voice-call-minimize');
  expect(renderer.root.findByType(VoiceCallBar).props.position).toBe(position);
  await publish({ ...connected, phase: 'ended' });
  await publish({ ...connected, connectedAt: connected.connectedAt! + 10000 });
  await press('voice-call-minimize');
  expect(renderer.root.findByType(VoiceCallBar).props.position).toBeUndefined();
});

test('a profile pushed over a chat owns call controls and pops back to the same chat draft', async () => {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  mockSession.loadPublicProfileByAiId.mockResolvedValueOnce({
    user: { id: 'peer-1', aiId: first.peerAiId!, displayName: 'First peer' },
    profile: { ...emptyProfile, userId: 'peer-1', nickname: 'First peer' },
    relation: { isSelf: false, isFollowing: false, isFriend: false },
  });
  await renderApp();
  await open(first);
  const navigation = appNavigation(renderer);
  const originalChatKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('主页下方的聊天草稿'));
  await publish(connected);
  await press('voice-call-minimize');
  await act(async () => chat().props.onOpenPeerProfile());
  expect(mockSession.loadPublicProfileByAiId).toHaveBeenCalledWith(
    first.peerAiId,
  );
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
    'Chat',
    'PublicProfile',
  ]);
  expect(chat().props.receiptActive).toBe(false);
  const profile = renderer.root.findByType(PublicProfilePage);
  await press('voice-call-bar');
  expectOwnedSheet();
  expect(profile.findAllByType(VoiceCallSheet)).toHaveLength(0);
  expect(navigation.getCurrentRoute()?.name).toBe('PublicProfile');
  await press('voice-call-minimize');
  expect(profile.findByType(VoiceCallBar)).toBeDefined();
  const back = profile
    .findAllByProps({ accessibilityLabel: '返回' })
    .find(node => typeof node.props.onPress === 'function');
  expect(back).toBeDefined();
  await act(async () => back!.props.onPress());
  expect(navigation.getCurrentRoute()).toMatchObject({
    name: 'Chat',
    key: originalChatKey,
  });
  expect(chat().props.thread.id).toBe(first.id);
  expect(input().props.value).toBe('主页下方的聊天草稿');
});

test('viewing a profile from native thread settings returns to the original chat when closed', async () => {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  mockSession.loadPublicProfileByAiId.mockResolvedValueOnce({
    user: { id: 'peer-1', aiId: first.peerAiId!, displayName: 'First peer' },
    profile: { ...emptyProfile, userId: 'peer-1', nickname: 'First peer' },
    relation: { isSelf: false, isFollowing: false, isFriend: false },
  });
  await renderApp();
  await open(first);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('切换主页时保留的草稿'));
  await openThreadSettings();
  expect(navigation.getCurrentRoute()?.name).toBe('ThreadSettings');
  const settings = renderer.root.findByProps({
    testID: 'stack-screen-ThreadSettings',
  });
  expect(settings.findAllByType(Modal)).toHaveLength(0);
  expect(mockSession.loadPublicProfileByAiId).not.toHaveBeenCalled();
  const openProfile = settings
    .findAllByProps({ accessibilityLabel: '查看主页' })
    .find(node => typeof node.props.onPress === 'function')!;
  await act(async () => openProfile.props.onPress());
  expect(mockSession.loadPublicProfileByAiId).toHaveBeenCalledWith(
    first.peerAiId,
  );
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
    'Chat',
    'PublicProfile',
  ]);
  const back = renderer.root
    .findByType(PublicProfilePage)
    .findAllByProps({ accessibilityLabel: '返回' })
    .find(node => typeof node.props.onPress === 'function')!;
  await act(async () => back.props.onPress());
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(input().props.value).toBe('切换主页时保留的草稿');
});

test('group thread settings retain receipt controls and return from a call and date filter to the same draft', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  mockSession = {
    ...mockSession,
    threads: [announcementThread],
    chatHistoryPaginationEnabled: true,
    chatHistoryFiltersEnabled: true,
    chatGroupManagementEnabled: true,
    chatGroupMessageReceipts: { version: 1 },
  };
  const receipt = { shareReadReceipts: false, preferenceRevision: 1 };
  jest
    .spyOn(groupReceiptsApi, 'loadGroupReceiptPreference')
    .mockResolvedValue(receipt);
  const update = jest
    .spyOn(groupReceiptsApi, 'updateGroupReceiptPreference')
    .mockResolvedValue({ shareReadReceipts: true, preferenceRevision: 2 });
  mockSession.loadConversationHistory.mockResolvedValue({
    items: [],
    nextCursor: null,
    historyRevision: 0,
  });

  await renderApp();
  await open(announcementThread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('会话设置后的原群聊草稿'));
  await openThreadSettings();
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('ThreadSettings');
  expect(chat().props.receiptActive).toBe(false);
  const settings = () =>
    renderer.root.findByProps({
      testID: 'stack-screen-ThreadSettings',
    });
  const sharing = () =>
    settings()
      .findAllByProps({ testID: 'chat-group-read-receipts-switch' })
      .find(node => typeof node.props.onValueChange === 'function')!;
  expect(sharing().props.value).toBe(false);
  await act(async () => sharing().props.onValueChange(true));
  expect(update).toHaveBeenCalledWith(
    announcementThread.id,
    true,
    receipt.preferenceRevision,
    mockSession.token,
  );
  expect(sharing().props.value).toBe(true);

  await press('chat-settings-search');
  await press('chat-search-filter-date');
  expect(
    settings().findAllByProps({ testID: 'chat-search-submit' }),
  ).toHaveLength(0);
  await publish(connected);
  expectOwnedSheet();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  await press('voice-call-minimize');
  await act(async () => navigation.goBack());
  expect(
    settings().findAllByProps({ testID: 'chat-search-submit' }),
  ).toHaveLength(0);
  act(() => jest.advanceTimersByTime(300));
  expect(settings().findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);

  const escape = () =>
    act(async () => {
      const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
        .mock.lastCall?.[0];
      expect(owner).toEqual(expect.any(String));
      DeviceEventEmitter.emit('miaoxunOverlayEscape', owner);
    });
  await escape();
  expect(
    settings().findAllByProps({ testID: 'chat-search-submit' }).length,
  ).toBeGreaterThan(0);
  await act(async () => navigation.goBack());
  expect(sharing().props.value).toBe(true);
  await escape();
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(input().props.value).toBe('会话设置后的原群聊草稿');
});

test('the conversation-list announcement reads directly from the root and only confirms on request', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  mockSession.threads = [announcementThread];
  mockSession.chatGroupAnnouncementReadEnabled = true;
  const read = jest
    .spyOn(groupAnnouncementApi, 'get')
    .mockResolvedValue(announcement);
  const confirm = jest
    .spyOn(groupAnnouncementApi, 'confirmRead')
    .mockResolvedValue(confirmedAnnouncement);

  await renderApp();
  const navigation = appNavigation(renderer);
  const rootRoute = navigation.getCurrentRoute();
  const list = renderer.root.findByType(ThreadListScreen);
  const event = { stopPropagation: jest.fn() };
  const openAnnouncement = list
    .findAllByProps({
      testID: `conversation-announcement-${announcementThread.id}`,
    })
    .find(node => typeof node.props.onPress === 'function');
  expect(openAnnouncement).toBeDefined();
  expect(read).not.toHaveBeenCalled();
  await act(async () => openAnnouncement!.props.onPress(event));

  expect(event.stopPropagation).toHaveBeenCalled();
  expect(navigation.getCurrentRoute()).toMatchObject({
    name: 'GroupAnnouncement',
    params: {
      ownerId: mockSession.user.id,
      groupId: announcementThread.groupId,
      threadId: announcementThread.id,
    },
  });
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
    'GroupAnnouncement',
  ]);
  expect(routeTheme('GroupAnnouncement')).toBe('xunV3');
  expect(JSON.stringify(navigation.getCurrentRoute()?.params)).not.toContain(
    mockSession.token,
  );
  expect(read).toHaveBeenCalledWith(
    announcementThread.groupId,
    mockSession.token,
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();
  expect(mockSession.setActiveThreadId).not.toHaveBeenCalledWith(
    announcementThread.id,
  );

  const detail = () =>
    renderer.root.findByProps({ testID: 'stack-screen-GroupAnnouncement' });
  expect(detail().findAllByType(Modal)).toHaveLength(0);
  await press('group-announcement-confirm');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(confirm).toHaveBeenCalledWith(
    announcementThread.groupId,
    { version: announcement.version },
    mockSession.token,
  );
  expect(mockSession.applyGroupAnnouncementState).toHaveBeenLastCalledWith(
    announcementThread.groupId,
    announcement.version,
    false,
  );
  await act(async () =>
    detail()
      .findAllByProps({ accessibilityLabel: '返回' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress(),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(rootRoute?.key);
  expect(renderer.root.findByType(ThreadListScreen)).toBe(list);
  expect(
    list.findAllByProps({
      testID: `conversation-unread-indicator-${announcementThread.id}`,
    }).length,
  ).toBeGreaterThan(0);
});

test('the in-chat announcement stays open through a call and preserves the original draft on Android Escape', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  mockSession.threads = [announcementThread];
  mockSession.chatGroupAnnouncementReadEnabled = true;
  const read = jest
    .spyOn(groupAnnouncementApi, 'get')
    .mockResolvedValue(announcement);
  const confirm = jest.spyOn(groupAnnouncementApi, 'confirmRead');

  await renderApp();
  await open(announcementThread);
  const navigation = appNavigation(renderer);
  const chatRoute = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('群聊尚未发送的草稿'));
  await press('chat-group-announcement-banner');
  const detailRoute = navigation.getCurrentRoute();
  expect(detailRoute?.name).toBe('GroupAnnouncement');
  expect(routeTheme('GroupAnnouncement')).toBe('xun');
  expect(chat().props.receiptActive).toBe(false);
  await publish(connected);
  expectOwnedSheet();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(detailRoute?.key);
  await press('voice-call-minimize');
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(detailRoute?.key);
  act(() => jest.advanceTimersByTime(300));

  const detail = renderer.root.findByProps({
    testID: 'stack-screen-GroupAnnouncement',
  });
  expect(detail.findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  expect(read).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  const escapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
  ).mock.lastCall?.[0];
  expect(escapeOwner).toEqual(expect.any(String));
  await act(async () =>
    DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(chatRoute?.key);
  expect(input().props.value).toBe('群聊尚未发送的草稿');
});

test('loss of group membership closes the announcement and drops its pending confirmation', async () => {
  mockSession.threads = [announcementThread];
  mockSession.chatGroupAnnouncementReadEnabled = true;
  jest.spyOn(groupAnnouncementApi, 'get').mockResolvedValue(announcement);
  let finish!: (state: GroupAnnouncementState) => void;
  const confirm = jest
    .spyOn(groupAnnouncementApi, 'confirmRead')
    .mockImplementation(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );

  await renderApp();
  await open(announcementThread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await press('chat-group-announcement-banner');
  await act(async () => {
    renderer.root
      .findAllByProps({ testID: 'group-announcement-confirm' })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress();
  });
  expect(confirm).toHaveBeenCalledTimes(1);
  mockSession.applyGroupAnnouncementState.mockClear();
  mockSession = {
    ...mockSession,
    threads: [{ ...announcementThread, groupMembershipStatus: 'removed' }],
  };
  await act(async () => renderer.update(<App />));
  await act(async () => finish(confirmedAnnouncement));
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(mockSession.applyGroupAnnouncementState).not.toHaveBeenCalled();
});

test('a merged-forward card opens an authenticated route, keeps the chat draft through a call, and closes when recalled', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const message = mergedForwardMessage;
  const { threadId } = message;
  const items: MergedForwardItemDTO[] = [
    {
      senderName: 'Original author',
      content: 'The original message',
      createdAt: null,
      attachments: [],
    },
    {
      senderName: 'Another author',
      content: 'The second message',
      createdAt: null,
      attachments: [
        {
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          kind: 'image',
          filename: 'record.jpg',
          title: 'Original image',
          mimeType: 'image/jpeg',
          byteSize: 256,
          durationMs: null,
          downloadPath:
            '/api/chat-attachments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/content',
          data: {},
        },
      ],
    },
  ];
  let resolvePending!: (result: { items: MergedForwardItemDTO[] }) => void;
  const read = jest
    .spyOn(messageApi, 'mergedForwardDetails')
    .mockResolvedValueOnce({ items })
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolvePending = resolve;
        }),
    );
  mockSession.threads = [mergedForwardThread, second];
  await renderApp();
  await open(mergedForwardThread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('详情打开前的聊天草稿'));
  expect(read).not.toHaveBeenCalled();
  await publish(connected);
  await press('voice-call-minimize');
  act(() => jest.advanceTimersByTime(300));

  const cardId = `chat-merged-forward-${message.id}`;
  await press(cardId);
  const route = navigation.getCurrentRoute();
  expect(route).toMatchObject({
    name: 'MergedForward',
    params: {
      threadId,
      messageId: message.id,
      count: 2,
      ownerId: mockSession.user.id,
    },
  });
  expect(JSON.stringify(route?.params)).not.toContain(mockSession.token);
  expect(read).toHaveBeenNthCalledWith(
    1,
    threadId,
    message.id,
    mockSession.token,
  );
  expect(chat().props.receiptActive).toBe(false);
  const detail = () =>
    renderer.root.findByProps({ testID: 'stack-screen-MergedForward' });
  expect(detail().props.screenOptions.animation).toBe('none');
  await act(async () => detail().props.onTransitionEnd(false));
  expect(detail().props.screenOptions.animation).toBe('fade');
  expect(detail().findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  await press('chat-attachment-image');
  const imageRoute = navigation.getCurrentRoute();
  expect(imageRoute?.name).toBe('ChatImagePreview');
  const imageScreen = renderer.root.findByProps({
    testID: 'stack-screen-ChatImagePreview',
  });
  expect(imageScreen.props.screenOptions).toMatchObject({
    animation: 'fade',
    presentation: 'fullScreenModal',
    statusBarStyle: 'light',
  });
  expect(imageScreen.findAllByType(Modal)).toHaveLength(0);
  expect(imageScreen.findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  await publish(null);
  await publish(connected);
  expectOwnedSheet();
  expect(detail().findAllByType(VoiceCallSheet)).toHaveLength(0);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(imageRoute?.key);
  await press('voice-call-minimize');
  act(() => jest.advanceTimersByTime(300));
  await press('chat-attachment-viewer-close');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(detail().findByType(VoiceCallBar)).toBeDefined();
  await press('chat-merged-forward-close');
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(input().props.value).toBe('详情打开前的聊天草稿');

  await press(cardId);
  expect(detail().props.screenOptions.animation).toBe('none');
  expect(read).toHaveBeenCalledTimes(2);
  const recalled = {
    ...message,
    metadata: undefined,
    recalledAt: '2026-12-07T01:10:00.000Z',
  };
  mockSession.threads = [
    { ...mergedForwardThread, messages: [recalled] },
    second,
  ];
  await act(async () => renderer.update(<App />));
  await act(async () => resolvePending({ items }));
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-merged-forward-detail' }),
  ).toHaveLength(0);
  expect(input().props.value).toBe('详情打开前的聊天草稿');
});

test('a merged-forward card from an isolated quote history page returns to that page', async () => {
  const record = mergedForwardMessage;
  const quote = {
    ...record,
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    content: '引用这条聊天记录',
    metadata: {
      replyTo: {
        messageId: record.id,
        senderName: record.senderName,
        content: record.content,
      },
    },
  };
  const thread: ChatThread = {
    ...mergedForwardThread,
    messages: [quote],
    historyRevision: 1,
    historyPage: { historyRevision: 1, nextCursor: 'older' },
  };
  const cardId = `chat-merged-forward-${record.id}`;
  const quoteId = `chat-message-open-quote-${quote.id}`;
  mockSession = {
    ...mockSession,
    threads: [thread, second],
    chatHistoryPaginationEnabled: true,
  };
  mockSession.loadConversationHistory.mockResolvedValueOnce({
    historyRevision: 1,
    items: [record],
    nextCursor: null,
    hasNewer: true,
  });
  const read = jest
    .spyOn(messageApi, 'mergedForwardDetails')
    .mockResolvedValue({
      items: ['First original message', 'Second original message'].map(
        content => ({
          content,
          senderName: 'Original author',
          createdAt: null,
          attachments: [],
        }),
      ),
    });
  await renderApp();
  await open(thread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  expect(renderer.root.findAllByProps({ testID: cardId })).toHaveLength(0);

  await press(quoteId);
  expect(mockSession.loadConversationHistory).toHaveBeenCalledWith(
    thread.id,
    expect.objectContaining({ around: record.id }),
  );
  expect(read).not.toHaveBeenCalled();
  expect(chat().props.thread.messages).toEqual([quote]);

  await press(cardId);
  expect(navigation.getCurrentRoute()?.name).toBe('MergedForward');
  expect(read).toHaveBeenCalledWith(thread.id, record.id, mockSession.token);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-merged-forward-item-0' })
      .length,
  ).toBeGreaterThan(0);

  await press('chat-merged-forward-close');
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(
    renderer.root.findAllByProps({ testID: cardId }).length,
  ).toBeGreaterThan(0);
  await press('chat-history-return-latest');
  expect(renderer.root.findAllByProps({ testID: cardId })).toHaveLength(0);
  expect(
    renderer.root.findAllByProps({ testID: quoteId }).length,
  ).toBeGreaterThan(0);
});

test.each([
  ['switching accounts', 'account-2', [second]],
  [
    'signing back into the same account',
    sessionDefaults.user.id,
    [mergedForwardThread, second],
  ],
] as const)(
  '%s closes the pending merged-forward route without refetching',
  async (_scenario, accountId, threads) => {
    let resolvePending!: (result: { items: MergedForwardItemDTO[] }) => void;
    const read = jest
      .spyOn(messageApi, 'mergedForwardDetails')
      .mockImplementation(
        () =>
          new Promise(resolve => {
            resolvePending = resolve;
          }),
      );
    mockSession.threads = [mergedForwardThread, second];
    await renderApp();
    await open(mergedForwardThread);
    await press(`chat-merged-forward-${mergedForwardMessage.id}`);
    const navigation = appNavigation(renderer);
    expect(navigation.getCurrentRoute()?.name).toBe('MergedForward');
    expect(read).toHaveBeenCalledTimes(1);

    mockSession = {
      ...mockSession,
      token: 'replacement-session',
      user: { id: accountId },
      threads: [...threads],
    };
    await act(async () => renderer.update(<App />));
    await act(async () => resolvePending({ items: [] }));
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
    expect(read).toHaveBeenCalledTimes(1);
    expect(
      renderer.root.findAllByProps({ testID: 'chat-merged-forward-detail' }),
    ).toHaveLength(0);
  },
);

test('Android merged-forward text preview owns one call bar and returns to the same record and draft', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  jest.spyOn(messageApi, 'mergedForwardDetails').mockResolvedValue({
    items: [
      {
        senderName: 'First author',
        content: 'One message',
        createdAt: null,
        attachments: [],
      },
      {
        senderName: 'Second author',
        content: 'Another message',
        createdAt: null,
        attachments: [textAttachment],
      },
    ],
  });
  const read = jest
    .spyOn(chatAttachmentsApi, 'readChatAttachmentText')
    .mockResolvedValue('合成的转发文件内容');
  mockSession.threads = [mergedForwardThread, second];
  await renderApp();
  await open(mergedForwardThread);
  const navigation = appNavigation(renderer);
  const chatKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('文件预览中的原会话草稿'));
  await press(`chat-merged-forward-${mergedForwardMessage.id}`);
  const detailKey = navigation.getCurrentRoute()?.key;
  expect(read).not.toHaveBeenCalled();
  await press('chat-attachment-file');
  const fileRoute = navigation.getCurrentRoute();
  expect(fileRoute).toMatchObject({
    name: 'ChatFilePreview',
    params: { attachmentId: textAttachment.id, sourceKey: detailKey },
  });
  expect(Object.keys(fileRoute?.params ?? {}).sort()).toEqual([
    'attachmentId',
    'sourceKey',
  ]);
  expect(read).toHaveBeenCalledWith({
    attachment: textAttachment,
    token: mockSession.token,
  });
  const fileScreen = () =>
    renderer.root.findByProps({ testID: 'stack-screen-ChatFilePreview' });
  expect(fileScreen().props.screenOptions.animation).toBe('fade');
  expect(fileScreen().findAllByType(Modal)).toHaveLength(0);
  expect(
    fileScreen().findByProps({ testID: 'chat-attachment-file-body' }).props
      .children,
  ).toBe('合成的转发文件内容');

  await publish(connected);
  expectOwnedSheet();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(fileRoute?.key);
  await press('voice-call-minimize');
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(fileRoute?.key);
  act(() => jest.advanceTimersByTime(300));
  expect(fileScreen().findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
    .mock.lastCall?.[0];
  expect(owner).toEqual(expect.any(String));
  await act(async () => DeviceEventEmitter.emit('miaoxunOverlayEscape', owner));
  expect(navigation.getCurrentRoute()?.key).toBe(detailKey);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-attachment-file-body' }),
  ).toHaveLength(0);
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  await press('chat-merged-forward-close');
  expect(navigation.getCurrentRoute()?.key).toBe(chatKey);
  expect(input().props.value).toBe('文件预览中的原会话草稿');

  await press(`chat-merged-forward-${mergedForwardMessage.id}`);
  await press('chat-attachment-file');
  expect(navigation.getCurrentRoute()?.name).toBe('ChatFilePreview');
  mockSession.threads = [
    {
      ...mergedForwardThread,
      messages: [
        {
          ...mergedForwardMessage,
          metadata: undefined,
          recalledAt: '2026-12-07T01:10:00.000Z',
        },
      ],
    },
    second,
  ];
  await act(async () => renderer.update(<App />));
  expect(navigation.getCurrentRoute()?.key).toBe(chatKey);
  expect(
    navigation
      .getRootState()
      ?.routes.some(route => route.name === 'MergedForward'),
  ).toBe(false);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-attachment-file-body' }),
  ).toHaveLength(0);
});

test('recalling a chat file closes its preview without presenting a late download', async () => {
  const message: ChatMessage = {
    ...mergedForwardMessage,
    id: 'direct-file-message',
    threadId: first.id,
    content: '',
    metadata: { attachments: [textAttachment] },
  };
  const thread: ChatThread = { ...first, messages: [message] };
  let resolveRead!: (value: string) => void;
  const read = jest
    .spyOn(chatAttachmentsApi, 'readChatAttachmentText')
    .mockImplementation(
      () =>
        new Promise(resolve => {
          resolveRead = resolve;
        }),
    );
  mockSession.threads = [thread, second];
  await renderApp();
  await open(thread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await press('chat-attachment-file');
  expect(navigation.getCurrentRoute()?.name).toBe('ChatFilePreview');
  expect(read).toHaveBeenCalledTimes(1);

  mockSession.threads = [
    {
      ...thread,
      messages: [
        {
          ...message,
          metadata: undefined,
          recalledAt: '2026-12-07T01:10:00.000Z',
        },
      ],
    },
    second,
  ];
  await act(async () => renderer.update(<App />));
  await act(async () => resolveRead('已撤回文件的迟到正文'));
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-attachment-file-preview' }),
  ).toHaveLength(0);
  expect(
    renderer.root.findAllByProps({ testID: 'chat-attachment-file-body' }),
  ).toHaveLength(0);
});

test('merged-forward video releases its file and yields to a call above the same record', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const video: ChatAttachmentDTO = {
    ...textAttachment,
    kind: 'video',
    filename: 'archive.mp4',
    title: 'archive.mp4',
    mimeType: 'video/mp4',
    durationMs: 2000,
  };
  jest.spyOn(messageApi, 'mergedForwardDetails').mockResolvedValue({
    items: [
      {
        senderName: 'First author',
        content: 'First message',
        createdAt: null,
        attachments: [video],
      },
      {
        senderName: 'Second author',
        content: 'Second message',
        createdAt: null,
        attachments: [],
      },
    ],
  });
  const download = jest
    .spyOn(chatAttachmentsApi, 'downloadChatVideo')
    .mockResolvedValue('file:///synthetic/archived-video.mp4');
  const release = jest
    .spyOn(chatAttachmentsApi, 'releaseChatVideo')
    .mockImplementation(() => undefined);
  mockSession.threads = [mergedForwardThread, second];
  await renderApp();
  await open(mergedForwardThread);
  const navigation = appNavigation(renderer);
  const chatKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('原会话的草稿'));
  expect(download).not.toHaveBeenCalled();
  await press(`chat-merged-forward-${mergedForwardMessage.id}`);
  const recordKey = navigation.getCurrentRoute()?.key;
  expect(download).not.toHaveBeenCalled();

  await press('chat-video-attachment');
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('ChatVideoPreview');
  expect(route?.params).toEqual({
    attachmentId: video.id,
    sourceKey: recordKey,
  });
  expect(download).toHaveBeenCalledTimes(1);
  const key = download.mock.calls[0][2];
  expect(download).toHaveBeenCalledWith(video.id, mockSession.token, key);
  const preview = renderer.root.findByProps({
    testID: 'stack-screen-ChatVideoPreview',
  });
  expect(preview.findAllByType(Modal)).toHaveLength(0);
  const videoPlayer = preview
    .findAllByProps({ testID: 'native-video' })
    .find(node => typeof node.props.pause === 'function')!;
  await act(async () => videoPlayer.props.onFullscreenPlayerWillPresent());

  const call = {};
  try {
    await act(async () => {
      reserveVoiceCallResources(call);
      mockPublishDisplay(connected);
    });
    expect(videoPlayer.props.pause).toHaveBeenCalled();
    expect(videoPlayer.props.dismissFullscreenPlayer).toHaveBeenCalled();
    expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
    expect(release).not.toHaveBeenCalled();
    await act(async () => videoPlayer.props.onFullscreenPlayerDidDismiss());
    expect(navigation.getCurrentRoute()?.key).toBe(recordKey);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(key);
    expectOwnedSheet();
    await press('voice-call-minimize');
    act(() => jest.advanceTimersByTime(300));
    expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
    expect(navigation.getCurrentRoute()?.key).toBe(recordKey);
    await press('chat-merged-forward-close');
    expect(navigation.getCurrentRoute()?.key).toBe(chatKey);
    expect(input().props.value).toBe('原会话的草稿');
  } finally {
    await act(async () => releaseVoiceCallResources(call));
  }
});

const previewPhoto: ChatAttachmentDTO = {
  ...textAttachment,
  kind: 'image',
  filename: 'fixture.jpg',
  title: 'fixture.jpg',
  mimeType: 'image/jpeg',
};

const forwardMessage: ChatMessage = {
  ...mergedForwardMessage,
  threadId: first.id,
  metadata: undefined,
  content: '用于转发的合成消息',
};
const forwardThread = { ...first, messages: [forwardMessage] };

test('a standalone album stays open under a call and direct send failure hands off to the same chat review', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(chatPhotoLibrary, 'chatPhotoAccess').mockResolvedValue('granted');
  jest
    .spyOn(chatPhotoLibrary, 'listChatPhotoAlbums')
    .mockResolvedValue({ access: 'granted', albums: [] });
  jest
    .spyOn(chatPhotoLibrary, 'listChatPhotos')
    .mockResolvedValue({ items: [{ id: 'synthetic-photo' }], hasMore: false });
  jest
    .spyOn(chatPhotoLibrary, 'readChatPhoto')
    .mockResolvedValue('data:image/jpeg;base64,eA==');
  jest.spyOn(chatPhotoLibrary, 'exportChatPhoto').mockResolvedValue({
    kind: 'image',
    uri: 'file:///synthetic/album-direct.jpg',
    originalFilename: 'album-direct.jpg',
    mimeType: 'image/jpeg',
    byteSize: 10,
    width: 40,
    height: 60,
    chatAlbumKey: 'synthetic-album-export',
  });
  const release = jest
    .spyOn(chatPhotoLibrary, 'releaseChatAlbumPhoto')
    .mockResolvedValue(undefined);
  const upload = jest
    .spyOn(chatAttachmentsApi, 'uploadChatImage')
    .mockRejectedValueOnce(new Error('temporary upload failure'))
    .mockResolvedValueOnce(previewPhoto);
  await renderApp();
  await open(first);
  const navigation = appNavigation(renderer);
  const sourceKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('独立相册里的原聊天草稿'));
  await act(async () =>
    chat().findByType(ChatComposer).props.onComposerTool('相册'),
  );
  const album = navigation.getCurrentRoute();
  expect(album).toMatchObject({
    name: 'ChatPhotoAlbum',
    params: { sourceKey, threadId: first.id },
  });
  const albumPage = renderer.root.findByProps({
    testID: 'stack-screen-ChatPhotoAlbum',
  });
  expect(albumPage.findAllByType(Modal)).toHaveLength(0);
  await press('chat-album-select-0');
  await act(async () =>
    albumPage.findByProps({ accessibilityLabel: '预览照片 1' }).props.onPress(),
  );
  expect(
    albumPage.findByProps({ testID: 'chat-album-preview-toggle' }),
  ).toBeDefined();
  await publish(connected);
  expectOwnedSheet();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(album?.key);
  expect(
    albumPage.findByProps({ testID: 'chat-album-preview-toggle' }),
  ).toBeDefined();
  await press('voice-call-minimize');
  act(() => jest.advanceTimersByTime(300));
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(album?.key);
  expect(
    albumPage.findAllByProps({ testID: 'chat-album-preview-toggle' }),
  ).toHaveLength(0);

  await press('chat-album-send');
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
    'Chat',
    'ChatAttachmentReview',
  ]);
  expect(upload).toHaveBeenCalledTimes(1);
  expect(release).not.toHaveBeenCalled();
  await press('chat-attachment-review-send');
  expect(upload.mock.calls[1][0].idempotencyKey).toBe(
    upload.mock.calls[0][0].idempotencyKey,
  );
  expect(mockSession.sendMessage).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);
  expect(input().props.value).toBe('独立相册里的原聊天草稿');
});

test('an automatic camera upload failure opens its retry page under an active call and keeps the chat draft', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(stationMediaPicker, 'takeChatPhoto').mockResolvedValue({
    kind: 'image',
    uri: 'file:///synthetic/camera-retry.jpg',
    originalFilename: 'camera-retry.jpg',
    mimeType: 'image/jpeg',
    byteSize: 10,
    width: 40,
    height: 60,
    chatCameraKey: 'synthetic-camera-capture',
  });
  const release = jest
    .spyOn(stationMediaPicker, 'releaseChatCameraPhoto')
    .mockResolvedValue(undefined);
  let rejectUpload!: (cause: Error) => void;
  const upload = jest
    .spyOn(chatAttachmentsApi, 'uploadChatImage')
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectUpload = reject;
      }),
    )
    .mockResolvedValueOnce(previewPhoto);
  await renderApp();
  await open(first);
  const navigation = appNavigation(renderer);
  const sourceKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('保留聊天里的文字草稿'));
  await act(async () =>
    chat().findByType(ChatComposer).props.onComposerTool('拍摄'),
  );
  expect(upload).toHaveBeenCalledTimes(1);
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);

  await publish(connected);
  expectOwnedSheet();
  await act(async () => rejectUpload(new Error('temporary upload failure')));
  const review = navigation.getCurrentRoute();
  expect(review).toMatchObject({
    name: 'ChatAttachmentReview',
    params: { sourceKey, threadId: first.id },
  });
  expectOwnedSheet();
  expect(mockSession.sendMessage).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(review?.key);
  await press('voice-call-minimize');
  act(() => jest.advanceTimersByTime(300));
  const screen = renderer.root.findByProps({
    testID: 'stack-screen-ChatAttachmentReview',
  });
  expect(screen.findAllByType(Modal)).toHaveLength(0);
  expect(screen.findByType(VoiceCallBar)).toBeDefined();
  await act(async () =>
    screen
      .findByProps({ testID: 'chat-photo-caption' })
      .props.onChangeText('这张照片的说明'),
  );
  await press('chat-attachment-review-send');
  expect(mockSession.sendMessage).toHaveBeenCalledTimes(1);
  expect(mockSession.sendMessage.mock.calls[0]).toEqual(
    expect.arrayContaining([first.id, '这张照片的说明', [previewPhoto.id]]),
  );
  expect(upload.mock.calls[1][0].idempotencyKey).toBe(
    upload.mock.calls[0][0].idempotencyKey,
  );
  expect(release).toHaveBeenCalledTimes(1);
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);
  expect(input().props.value).toBe('保留聊天里的文字草稿');
});
async function openBubbleToolbar() {
  jest
    .spyOn(View.prototype, 'measureInWindow')
    .mockImplementation(callback => callback(0, 80, 390, 600));
  await act(async () => {
    chat()
      .findByType(ChatMessageItem)
      .props.onOpenMessageMenu(
        forwardMessage,
        true,
        { x: 100, y: 100 },
        { x: 50, y: 50, width: 200, height: 120 },
      );
  });
}

async function openSingleForward() {
  await openBubbleToolbar();
  const action = renderer.root
    .findAllByType(MessageInlineAction)
    .find(node => node.props.title === '转发');
  expect(action).toBeDefined();
  await act(async () => action?.props.onPress());
}

test('the chat bubble popover yields its controls to a call and closes before the chat on Escape', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  mockSession.threads = [forwardThread, second];
  await renderApp();
  await open(forwardThread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  const timeline = chat().findByType(FlatList);
  const lastCell = timeline.findByType(ChatHistoryCell).findAllByType(View)[0];
  await act(async () => {
    timeline.props.onLayout({ nativeEvent: { layout: { height: 600 } } });
    timeline.props.onContentSizeChange(390, 176);
    lastCell.props.onLayout({
      nativeEvent: { layout: { x: 0, y: 40, width: 390, height: 120 } },
    });
    jest.advanceTimersByTime(32);
  });
  expect(timeline.props.accessibilityElementsHidden).toBe(false);
  await act(async () => input().props.onChangeText('气泡工具栏草稿'));
  await openBubbleToolbar();
  const popover = () =>
    chat()
      .findAllByProps({ testID: 'chat-message-popover' })
      .find(node => typeof node.props.accessibilityViewIsModal === 'boolean')!;
  expect(popover().props).toMatchObject({
    pointerEvents: 'box-none',
    accessibilityViewIsModal: true,
  });
  expect(chat().findByType(FlatList).props.accessibilityElementsHidden).toBe(
    true,
  );
  await publish(connected);
  expectOwnedSheet();
  expect(popover().props).toMatchObject({
    pointerEvents: 'none',
    accessibilityElementsHidden: true,
  });
  await press('voice-call-minimize');
  await act(async () => jest.advanceTimersByTime(450));
  expect(popover().props.pointerEvents).toBe('box-none');
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
    .mock.lastCall?.[0];
  expect(owner).toEqual(expect.any(String));
  await act(async () => DeviceEventEmitter.emit('miaoxunOverlayEscape', owner));
  expect(popover()).toBeUndefined();
  expect(chat().findByType(FlatList).props.accessibilityElementsHidden).toBe(
    false,
  );
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(input().props.value).toBe('气泡工具栏草稿');
});

test('a pending Android forward blocks Back and Escape, and success returns under the expanded call', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  let complete!: (receipt: { messages: [] }) => void;
  const submit = jest.spyOn(messageApi, 'forwardMessage').mockImplementation(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  mockSession.threads = [forwardThread, second];
  await renderApp();
  await open(forwardThread);
  const navigation = appNavigation(renderer);
  const sourceKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('原会话的转发草稿'));
  await openSingleForward();
  const route = navigation.getCurrentRoute();
  expect(route).toMatchObject({
    name: 'ChatForward',
    params: { sourceKey, threadId: first.id },
  });
  expect(Object.keys(route?.params ?? {}).sort()).toEqual([
    'sourceKey',
    'threadId',
  ]);
  const page = renderer.root.findByProps({
    testID: 'stack-screen-ChatForward',
  });
  expect(page.findAllByType(Modal)).toHaveLength(0);
  expect(chat().props.receiptActive).toBe(false);
  await press(`chat-forward-choice-${second.id}`);
  expect(submit).not.toHaveBeenCalled();
  await act(async () => {
    page.findByProps({ testID: 'chat-forward-confirm' }).props.onPress();
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith(
    first.id,
    forwardMessage.id,
    mockSession.token,
    second.id,
    expect.any(String),
  );
  await act(async () => navigation.goBack());
  const escapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
  ).mock.lastCall?.[0];
  await act(async () =>
    DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);

  await publish(connected);
  expectOwnedSheet();
  await act(async () => complete({ messages: [] }));
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);
  expect(mockSession.applyForwardReceipt).toHaveBeenCalledTimes(1);
  expect(mockSession.applyForwardReceipt).toHaveBeenCalledWith(second.id, []);
  expectOwnedSheet();
  await press('voice-call-minimize');
  act(() => jest.advanceTimersByTime(300));
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  expect(input().props.value).toBe('原会话的转发草稿');
});

test('changing the source history revision invalidates an in-flight forward and ignores its late receipt', async () => {
  let complete!: (receipt: { messages: [] }) => void;
  const submit = jest.spyOn(messageApi, 'forwardMessage').mockImplementation(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  mockSession.threads = [forwardThread, second];
  await renderApp();
  await open(forwardThread);
  const navigation = appNavigation(renderer);
  const sourceKey = navigation.getCurrentRoute()?.key;
  await openSingleForward();
  expect(navigation.getCurrentRoute()?.name).toBe('ChatForward');
  await press(`chat-forward-choice-${second.id}`);
  await act(async () => {
    const button = renderer.root.findByProps({
      testID: 'chat-forward-confirm',
    });
    button.props.onPress();
  });
  expect(submit).toHaveBeenCalledTimes(1);
  mockSession.threads = [
    { ...forwardThread, historyRevision: 1, messages: [] },
    second,
  ];
  await act(async () => renderer.update(<App />));
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);
  await act(async () => complete({ messages: [] }));
  expect(mockSession.applyForwardReceipt).not.toHaveBeenCalled();
  expect(navigation.getCurrentRoute()?.key).toBe(sourceKey);
});

test('Android merged-forward images stay under the call and dismiss back to the same record', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(messageApi, 'mergedForwardDetails').mockResolvedValue({
    items: [
      {
        senderName: 'First author',
        content: 'First message',
        createdAt: null,
        attachments: [previewPhoto],
      },
      {
        senderName: 'Second author',
        content: 'Second message',
        createdAt: null,
        attachments: [],
      },
    ],
  });
  mockSession.threads = [mergedForwardThread, second];
  await renderApp();
  await open(mergedForwardThread);
  const navigation = appNavigation(renderer);
  const chatKey = navigation.getCurrentRoute()?.key;
  await act(async () => input().props.onChangeText('原聊天的图片草稿'));
  await press(`chat-merged-forward-${mergedForwardMessage.id}`);
  const recordKey = navigation.getCurrentRoute()?.key;
  await press('chat-attachment-image');
  const route = navigation.getCurrentRoute();
  expect(route).toMatchObject({
    name: 'ChatImagePreview',
    params: { sourceKey: recordKey, attachmentId: previewPhoto.id },
  });
  expect(Object.keys(route?.params ?? {}).sort()).toEqual([
    'attachmentId',
    'sourceKey',
  ]);
  const preview = renderer.root.findByProps({
    testID: 'stack-screen-ChatImagePreview',
  });
  expect(preview.findAllByType(Modal)).toHaveLength(0);

  await publish(connected);
  expectOwnedSheet();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  await press('voice-call-minimize');
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  act(() => jest.advanceTimersByTime(300));
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  const escapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
  ).mock.lastCall?.[0];
  expect(escapeOwner).toEqual(expect.any(String));
  await act(async () =>
    DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(recordKey);
  await press('chat-attachment-image');
  expect(navigation.getCurrentRoute()?.name).toBe('ChatImagePreview');
  await press('chat-attachment-viewer-close');
  expect(navigation.getCurrentRoute()?.key).toBe(recordKey);
  await press('chat-merged-forward-close');
  expect(navigation.getCurrentRoute()?.key).toBe(chatKey);
  expect(input().props.value).toBe('原聊天的图片草稿');
});

test('a recalled conversation photo changes the focused image route to its unavailable state', async () => {
  const message: ChatMessage = {
    ...mergedForwardMessage,
    id: 'direct-image-message',
    threadId: first.id,
    content: '',
    metadata: { attachments: [previewPhoto] },
  };
  const thread: ChatThread = { ...first, messages: [message] };
  const history = jest
    .spyOn(messageApi, 'imageHistoryAround')
    .mockResolvedValue({
      items: [{ messageId: message.id, images: [previewPhoto] }],
      historyRevision: 0,
      olderCursor: null,
      newerCursor: null,
    });
  mockSession.chatImageHistoryEnabled = true;
  mockSession.threads = [thread, second];
  await renderApp();
  await open(thread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await press('chat-attachment-image');
  const route = navigation.getCurrentRoute();
  expect(route).toMatchObject({
    name: 'ChatImagePreview',
    params: { sourceKey: source?.key, attachmentId: previewPhoto.id },
  });
  expect(history).toHaveBeenCalledWith(
    thread.id,
    mockSession.token,
    message.id,
  );
  const preview = renderer.root.findByProps({
    testID: 'stack-screen-ChatImagePreview',
  });
  expect(
    preview.findByProps({ testID: 'chat-attachment-viewer' }),
  ).toBeDefined();
  mockSession.threads = [
    {
      ...thread,
      messages: [
        {
          ...message,
          metadata: undefined,
          recalledAt: '2026-12-07T01:10:00.000Z',
        },
      ],
    },
    second,
  ];
  await act(async () => renderer.update(<App />));
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(
    preview.findAllByProps({ testID: 'chat-attachment-viewer' }),
  ).toHaveLength(0);
  expect(
    preview.findByProps({ testID: 'chat-image-history-unavailable' }),
  ).toBeDefined();
  expect(preview.findAllByType(Modal)).toHaveLength(0);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
});

test('Android system Back and Escape close the 3D editor without invoking the header draft discard', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const discardDraft = readyAvatarStation();
  await renderApp();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  await openAvatarEditor();
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('StationAvatar3d');
  expect(avatarEditor()).toBeDefined();
  expect(
    renderer.root
      .findAllByType(Modal)
      .some(modal => modal.findAllByType(Avatar3DCreateScreen).length > 0),
  ).toBe(false);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(discardDraft).not.toHaveBeenCalled();

  await openAvatarEditor();
  const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
    .mock.lastCall?.[0];
  expect(owner).toEqual(expect.any(String));
  await act(async () => DeviceEventEmitter.emit('miaoxunOverlayEscape', owner));
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(discardDraft).not.toHaveBeenCalled();

  await openAvatarEditor();
  await act(async () => avatarHeaderBack().props.onPress());
  expect(discardDraft).toHaveBeenCalledTimes(1);
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(renderer.root.findAllByType(Avatar3DCreateScreen)).toHaveLength(0);
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');

  let finishDiscard!: () => void;
  discardDraft.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishDiscard = () => resolve(undefined);
      }),
  );
  await openAvatarEditor();
  await act(async () => {
    avatarHeaderBack().props.onPress();
  });
  await act(async () => navigation.goBack());
  await openAvatarEditor();
  const reopened = navigation.getCurrentRoute();
  await act(async () => finishDiscard());
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(avatarEditor()).toBeDefined();
});

test.each(['ios', 'android'] as const)(
  'on %s the 3D editor keeps its draft while the app call panel and its floating handle take turns',
  async platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    const discardDraft = readyAvatarStation();
    await renderApp();
    await openAvatarEditor();
    const navigation = appNavigation(renderer);
    const route = navigation.getCurrentRoute();
    expect(route?.name).toBe('StationAvatar3d');
    const routeView = () =>
      renderer.root.findByProps({ testID: 'stack-screen-StationAvatar3d' });
    await act(async () =>
      avatarDescription().props.onChangeText('通话期间保留的 3D 补充要求'),
    );

    const incoming: VoiceCallDisplay = {
      peerName: '来电联系人',
      phase: 'incoming',
      muted: false,
    };
    await publish(incoming);
    expect(sheet().props.display).toBe(incoming);
    expect(
      renderer.root
        .findByProps({ testID: 'voice-call-overlay-host' })
        .findByProps({ testID: 'voice-call-sheet' }),
    ).toBeDefined();
    expect(routeView().findAllByType(VoiceCallSheet)).toHaveLength(0);
    await press('voice-call-accept');
    expect(mockCallController.accept).toHaveBeenCalledTimes(1);
    await publish(connected);
    expectOwnedSheet();
    await press('voice-call-minimize');
    expect(routeView().findByType(VoiceCallBar)).toBeDefined();
    expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
    await press('voice-call-bar');
    expectOwnedSheet();
    await press('voice-call-minimize');
    expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
    expect(avatarDescription().props.value).toBe('通话期间保留的 3D 补充要求');
    expect(discardDraft).not.toHaveBeenCalled();
    expect(mockCallController.end).not.toHaveBeenCalled();
  },
);

test('switching accounts removes the old 3D editor and its call controls', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const discardDraft = readyAvatarStation();
  await renderApp();
  await openAvatarEditor();
  const navigation = appNavigation(renderer);
  expect(navigation.getCurrentRoute()?.name).toBe('StationAvatar3d');
  await act(async () => avatarDescription().props.onChangeText('旧账号草稿'));
  await publish(connected);
  expectOwnedSheet();

  mockSession = {
    ...mockSession,
    token: 'second-avatar-account-token',
    user: { id: 'second-avatar-account' },
  };
  await act(async () => renderer.update(<App />));
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
  ]);
  expect(renderer.root.findAllByType(Avatar3DCreateScreen)).toHaveLength(0);
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(0);
  expect(sheet().props.display).toBeNull();
  expect(discardDraft).not.toHaveBeenCalled();
  expect(mockCallController.dispose).toHaveBeenCalledTimes(1);
});

test('Android diary creation preserves confirmation, Back, and pending save behavior', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  readyDiaryStation();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const create = mockSession.createStationDiary;
  await renderApp();
  await selectStation();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  await openDiaryComposer();
  expect(navigation.getCurrentRoute()?.name).toBe('StationContent');
  expect(diaryComposer().props.fullScreen).toBe(true);
  expect(
    renderer.root
      .findAllByType(Modal)
      .some(modal => modal.findAllByType(StationCreateSheet).length > 0),
  ).toBe(false);
  await act(async () => diaryBody().props.onChangeText('旧草稿'));
  await diaryBack();
  expect(alert.mock.lastCall?.[0]).toBe('放弃此次编辑？');
  const discard = alert.mock.lastCall?.[2]?.find(
    button => button.text === '放弃',
  );
  expect(discard?.onPress).toEqual(expect.any(Function));
  expect(diaryBody().props.value).toBe('旧草稿');
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(alert).toHaveBeenCalledTimes(1);

  await openDiaryComposer();
  const reopened = navigation.getCurrentRoute();
  await act(async () => discard?.onPress?.());
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(diaryBody().props.value).toBe('');

  const body = '新日记正文。';
  await act(async () => diaryBody().props.onChangeText(body));
  let failSave!: (error: Error) => void;
  create.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        failSave = reject;
      }),
  );
  const save = diaryHeader().props.onAction;
  await act(async () => {
    save();
    save();
  });
  expect(diaryHeader().props.actionDisabled).toBe(true);
  expect(create).toHaveBeenCalledWith({
    title: expect.any(String),
    body,
    mood: '',
    visibility: 'private',
  });
  await act(async () => navigation.goBack());
  const escapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
  ).mock.lastCall?.[0];
  expect(escapeOwner).toEqual(expect.any(String));
  await act(async () =>
    DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(create).toHaveBeenCalledTimes(1);

  await act(async () => failSave(new Error('保存未完成')));
  expect(diaryBody().props.value).toBe(body);
  expect(diaryHeader().props.actionDisabled).toBe(false);
  await diaryAction();
  expect(create).toHaveBeenCalledTimes(2);
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
});

test('a diary opened from the timeline preserves detail navigation and deletion ownership', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  readyDiaryStation();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderApp();
  await selectStation();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  const timeline = renderer.root
    .findAllByProps({ testID: 'station-posts-retained' })
    .at(-1);
  const diaryCard = `station-diary-${diary.id}`;
  const editor = () => renderer.root.findByType(StationContentManageSheet);
  const openDeleteConfirmation = async () => {
    await act(async () => {
      const button = editor()
        .findAllByProps({ accessibilityLabel: '删除日记' })
        .find(node => typeof node.props.onPress === 'function');
      expect(button).toBeDefined();
      button!.props.onPress();
    });
    expect(alert.mock.lastCall?.[0]).toBe('删除日记');
    const confirm = alert.mock.lastCall?.[2]?.find(
      button => button.text === '删除',
    )?.onPress;
    expect(confirm).toEqual(expect.any(Function));
    return confirm!;
  };

  await press(diaryCard);
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('StationContent');
  expect(editor().props.mode).toBe('detail');
  await diaryAction();
  expect(editor().props.mode).toBe('edit');
  const body = '更新后的日记正文。';
  await act(async () =>
    editor()
      .findAllByType(TextInput)
      .find(node => node.props.multiline)!
      .props.onChangeText(body),
  );
  await diaryAction();
  expect(mockSession.updateStationDiary).toHaveBeenCalledWith(diary.id, {
    title: diary.title,
    body,
    visibility: 'private',
  });
  expect(editor().props.mode).toBe('edit');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);

  await act(async () => navigation.goBack());
  expect(editor().props.mode).toBe('detail');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  await diaryBack();
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(
    renderer.root.findAllByProps({ testID: 'station-posts-retained' }).at(-1),
  ).toBe(timeline);

  await press(diaryCard);
  const reopened = navigation.getCurrentRoute();
  await diaryAction();
  const staleConfirm = await openDeleteConfirmation();
  await act(async () => navigation.goBack());
  expect(editor().props.mode).toBe('detail');
  await act(async () => staleConfirm());
  expect(mockSession.deleteStationDiary).not.toHaveBeenCalled();
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);

  await diaryAction();
  const confirm = await openDeleteConfirmation();
  let finishDelete!: () => void;
  mockSession.deleteStationDiary.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishDelete = () => resolve(undefined);
      }),
  );
  await act(async () => confirm());
  expect(mockSession.deleteStationDiary).toHaveBeenCalledTimes(1);
  expect(mockSession.deleteStationDiary).toHaveBeenCalledWith(diary.id);
  await act(async () => navigation.goBack());
  expect(editor().props.mode).toBe('detail');
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  await act(async () => finishDelete());
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(
    renderer.root.findAllByProps({ testID: 'station-posts-retained' }).at(-1),
  ).toBe(timeline);
});

test('the diary draft survives a call and an old save cannot affect the next account', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  readyDiaryStation();
  let finishSave!: (entry: StationDiaryEntryDTO) => void;
  mockSession.createStationDiary.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishSave = resolve;
      }),
  );
  await renderApp();
  await selectStation();
  await openDiaryComposer();
  const navigation = appNavigation(renderer);
  const route = navigation.getCurrentRoute();
  await act(async () => diaryBody().props.onChangeText('第一账号的日记草稿'));

  await publish(connected);
  expectOwnedSheet();
  await press('voice-call-minimize');
  await press('voice-call-bar');
  expectOwnedSheet();
  await press('voice-call-minimize');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(diaryBody().props.value).toBe('第一账号的日记草稿');

  await diaryAction();
  mockSession = {
    ...mockSession,
    token: 'second-diary-account-token',
    user: { id: 'second-diary-account' },
    stationContent: emptyStationContent,
  };
  await act(async () => renderer.update(<App />));
  expect(navigation.getRootState()?.routes.map(item => item.name)).toEqual([
    'Root',
  ]);
  await selectStation();
  await openDiaryComposer();
  const newRoute = navigation.getCurrentRoute();
  await act(async () => diaryBody().props.onChangeText('第二账号的新草稿'));
  await act(async () => finishSave(diary));
  expect(navigation.getCurrentRoute()?.key).toBe(newRoute?.key);
  expect(diaryBody().props.value).toBe('第二账号的新草稿');
  expect(renderer.root.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);
});

test('Android outfit keeps the original form, save feedback, and Back and Escape behavior', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  readyOutfitStation();
  await renderApp();
  await selectStation();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  const timeline = renderer.root
    .findAllByProps({ testID: 'station-posts-retained' })
    .at(-1);
  await openOutfitComposer();
  expect(navigation.getCurrentRoute()?.name).toBe('StationOutfit');
  expect(outfitComposer().props.kind).toBe('outfit');
  expect(outfitComposer().props.fullScreen).not.toBe(true);
  expect(outfitComposer().findByType(SheetHeader).props.title).toBe('保存穿搭');
  expect(outfitVisibility().props.value).toBe('private');
  expect(outfitNote().props.value).toBe('');
  expect(outfitNote().props.maxLength).toBe(500);
  expect(outfitAction('保存').props.disabled).toBe(false);
  expect(
    renderer.root
      .findAllByType(Modal)
      .some(modal => modal.findAllByType(StationCreateSheet).length > 0),
  ).toBe(false);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);

  await openOutfitComposer();
  await act(async () => outfitNote().props.onChangeText('关闭时丢弃的备注'));
  const escapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
  ).mock.lastCall?.[0];
  expect(escapeOwner).toEqual(expect.any(String));
  await act(async () =>
    DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);

  const save = mockSession.createStationOutfit;
  save.mockRejectedValueOnce(new Error('这次穿搭没有保存'));
  await openOutfitComposer();
  expect(outfitNote().props.value).toBe('');
  const route = navigation.getCurrentRoute();
  await act(async () => outfitNote().props.onChangeText('  今天穿浅色夹克  '));
  await act(async () => outfitAction('保存').props.onPress());
  expect(save).toHaveBeenLastCalledWith({
    title: expect.stringMatching(/今日穿搭$/),
    note: '今天穿浅色夹克',
    visibility: 'private',
  });
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(outfitNote().props.value).toBe('  今天穿浅色夹克  ');
  expectToast(rootOverlay(), '这次穿搭没有保存');
  await act(async () => outfitVisibility().props.onChange('friends'));
  await act(async () => outfitAction('保存').props.onPress());
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenLastCalledWith({
    title: expect.stringMatching(/今日穿搭$/),
    note: '今天穿浅色夹克',
    visibility: 'friends',
  });
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(
    renderer.root.findAllByProps({ testID: 'station-posts-retained' }).at(-1),
  ).toBe(timeline);
  expectToast(rootOverlay(), '穿搭已保存');
});

test('closing a saving outfit keeps the same-account save lock and protects the reopened form', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  readyOutfitStation();
  let finishSave!: (result: StationOutfitDTO) => void;
  const save = mockSession.createStationOutfit;
  save.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishSave = resolve;
      }),
  );
  await renderApp();
  await selectStation();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  await openOutfitComposer();
  const pressSave = outfitAction('保存').props.onPress;
  await act(async () => {
    pressSave();
    pressSave();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenLastCalledWith({
    title: expect.stringMatching(/今日穿搭$/),
    note: '',
    visibility: 'private',
  });
  expect(outfitAction('取消').props.disabled).toBe(true);
  await act(async () =>
    outfitComposer().findByType(SheetHeader).props.onBack(),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);

  await openOutfitComposer();
  const reopened = navigation.getCurrentRoute();
  await act(async () => outfitNote().props.onChangeText('重新打开的穿搭备注'));
  expect(outfitAction('保存中').props.disabled).toBe(true);
  await act(async () => outfitAction('保存中').props.onPress());
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => finishSave(outfit));
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(outfitNote().props.value).toBe('重新打开的穿搭备注');
  expect(outfitAction('保存').props.disabled).toBe(false);
  await act(async () => outfitAction('保存').props.onPress());
  expect(save).toHaveBeenCalledTimes(2);
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
});

test('the outfit form survives a call and an older account cannot complete the new account’s save', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  readyOutfitStation();
  const save = mockSession.createStationOutfit;
  let finishFirst!: (result: StationOutfitDTO) => void;
  let finishSecond!: (result: StationOutfitDTO) => void;
  save.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishFirst = resolve;
      }),
  );
  save.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishSecond = resolve;
      }),
  );
  await renderApp();
  await selectStation();
  await openOutfitComposer();
  const navigation = appNavigation(renderer);
  const route = navigation.getCurrentRoute();
  await act(async () =>
    outfitNote().props.onChangeText('通话期间保留的穿搭备注'),
  );
  await act(async () => outfitVisibility().props.onChange('friends'));
  await publish(connected);
  expectOwnedSheet();
  await press('voice-call-minimize');
  const routeView = renderer.root.findByProps({
    testID: 'stack-screen-StationOutfit',
  });
  expect(routeView.findByType(VoiceCallBar)).toBeDefined();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
  await press('voice-call-bar');
  expectOwnedSheet();
  await press('voice-call-minimize');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  expect(outfitNote().props.value).toBe('通话期间保留的穿搭备注');
  expect(outfitVisibility().props.value).toBe('friends');
  await act(async () => outfitAction('保存').props.onPress());

  mockSession = {
    ...mockSession,
    token: 'second-outfit-account-token',
    user: { id: 'second-outfit-account' },
  };
  await act(async () => renderer.update(<App />));
  expect(navigation.getRootState()?.routes.map(item => item.name)).toEqual([
    'Root',
  ]);
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(0);
  await selectStation();
  await openOutfitComposer();
  const reopened = navigation.getCurrentRoute();
  expect(outfitNote().props.value).toBe('');
  expect(outfitVisibility().props.value).toBe('private');
  await act(async () =>
    outfitNote().props.onChangeText('第二个账号的穿搭备注'),
  );
  await act(async () => outfitAction('保存').props.onPress());
  expect(save).toHaveBeenCalledTimes(2);
  await act(async () => finishFirst(outfit));
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(outfitNote().props.value).toBe('第二个账号的穿搭备注');
  expect(outfitAction('保存中').props.disabled).toBe(true);
  expect(renderer.root.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);

  await publish(connected);
  expectOwnedSheet();
  await act(async () =>
    finishSecond({ ...outfit, userId: mockSession.user.id }),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(reopened?.key);
  expect(outfitAction('保存中').props.disabled).toBe(true);
  expectOwnedSheet();
  await press('voice-call-minimize');
  expect(navigation.getCurrentRoute()?.name).toBe('Root');
});

test('on Android Task, repeated Escape and Back during call exit keep the task route', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const backHandler = jest.spyOn(BackHandler, 'addEventListener');
  const workspace = agentWorkspace();
  jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(workspace);
  await renderApp();
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('agents'),
  );
  await act(async () =>
    renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(workspace),
  );
  const navigation = appNavigation(renderer);
  const task = navigation.getCurrentRoute();
  expect(task?.name).toBe('Task');
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'stack-screen-Task' })
      .props.onTransitionEnd(false),
  );
  await publish(connected);
  expectOwnedSheet();
  const escape = () =>
    act(async () => {
      const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
        .mock.lastCall?.[0];
      expect(owner).toEqual(expect.any(String));
      DeviceEventEmitter.emit('miaoxunOverlayEscape', owner);
    });
  await escape();
  await escape();
  expect(sheet().props.display).toBeNull();
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  expect(
    renderer.root.findByType(AgentWorkspaceScreen).props.workspace,
  ).toEqual(workspace);
  await press('voice-call-bar');
  const back = () =>
    act(async () => {
      const handler = backHandler.mock.lastCall?.[1];
      expect(handler?.({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
    });
  await back();
  await back();
  expect(sheet().props.display).toBeNull();
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  expect(mockCallController.end).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(300));
  await back();
  expect(navigation.getCurrentRoute()?.name).toBe('Root');
});

test('on iOS Task the root call overlay takes priority over the local video preview', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const workspace = agentWorkspace({
    result: {
      kind: 'media_selection',
      title: '工作区视频',
      assets: [
        {
          id: 'workspace-video-fixture',
          version: '1',
          kind: 'video',
          matchedFrameTimestampMs: 4200,
        },
      ],
      retrievalRunIds: ['run'],
    },
  });
  jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(workspace);
  jest.spyOn(agentWorkspaceApi, 'media').mockResolvedValue({
    id: 'workspace-video-fixture',
    userId: mockSession.user.id,
    kind: 'video',
    status: 'uploaded',
    storageProvider: 'fixture',
    storageKey: 'fixture-video.mp4',
    originalFilename: 'fixture-video.mp4',
    mimeType: 'video/mp4',
    caption: '工作区视频',
  });
  await renderApp();
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('agents'),
  );
  await act(async () =>
    renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(workspace),
  );
  const navigation = appNavigation(renderer);
  const task = navigation.getCurrentRoute();
  expect(task?.name).toBe('Task');
  const taskView = () =>
    renderer.root.findByProps({ testID: 'stack-screen-Task' });
  await act(async () => taskView().props.onTransitionEnd(false));
  await press('workspace-media-workspace-video-fixture');
  await act(async () => jest.advanceTimersByTime(600));
  const preview = () => taskView().findByType(StationMediaPreviewScreen);
  expect(preview().props.asset.id).toBe('workspace-video-fixture');

  await publish(connected);
  expectOwnedSheet();
  expect(taskView().findAllByType(VoiceCallSheet)).toHaveLength(0);
  await act(async () => navigation.goBack());
  expectOwnedSheet();
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  await press('voice-call-minimize');
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  await act(async () => jest.advanceTimersByTime(300));
  expect(preview().props.asset.id).toBe('workspace-video-fixture');
  expect(taskView().findByType(VoiceCallBar)).toBeDefined();
  await act(async () => navigation.goBack());
  await act(async () => jest.advanceTimersByTime(600));
  expect(taskView().findAllByType(StationMediaPreviewScreen)).toHaveLength(0);
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.name).toBe('Root');
  expect(mockCallController.end).not.toHaveBeenCalled();
});

test('a retrieved chat photo keeps its gallery and draft under a call, then removes a revoked photo', async () => {
  const thread: ChatThread = {
    ...first,
    kind: 'agent',
    agentId: 'album-manager',
    messages: [
      {
        id: 'album-result-message',
        threadId: first.id,
        senderType: 'agent',
        senderName: '相册管理',
        content: '找到符合条件的素材。',
        createdAt: '2026-12-08T00:00:00Z',
        metadata: { albumAssistant: { outcome: 'found' } },
      },
    ],
  };
  mockSession.threads = [thread];
  const request = http.request;
  const resultPath = `/api/threads/${thread.id}/messages/album-result-message/media-results`;
  jest.spyOn(http, 'request').mockImplementation((path, options) =>
    path === resultPath
      ? Promise.resolve(
          ['first-photo', 'second-photo'].map(id => ({
            mediaAssetId: id,
            kind: 'image',
            matchedFrameTimestampMs: null,
            summary: id,
            matchReasons: [],
            scoreBucket: 'high',
          })) as never,
        )
      : request(path, options),
  );
  const asset = jest
    .spyOn(stationContentApi, 'stationMediaAsset')
    .mockImplementation(async (_token, id) => ({
      id,
      userId: mockSession.user.id,
      kind: 'image',
      status: 'uploaded',
      storageProvider: 'fixture',
      storageKey: `${id}.jpg`,
      originalFilename: `${id}.jpg`,
      mimeType: 'image/jpeg',
    }));
  await renderApp();
  await open(thread);
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  await act(async () => input().props.onChangeText('保留相册聊天草稿'));
  await press('album-chat-photo');
  const preview = navigation.getCurrentRoute();
  expect(preview).toMatchObject({
    name: 'StationPhotoPreview',
    params: { sourceKey: source?.key, assetId: 'first-photo' },
  });
  expect(Object.keys(preview?.params ?? {})).toHaveLength(2);
  const page = () =>
    renderer.root.findByProps({ testID: 'stack-screen-StationPhotoPreview' });
  const viewer = () => page().findByType(ChatAttachmentViewer);
  await act(async () => viewer().props.onSelect(1));
  await publish(connected);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(preview?.key);
  await press('voice-call-minimize');
  await act(async () => jest.advanceTimersByTime(300));
  expect(viewer().props.index).toBe(1);
  expect(page().findAllByType(VoiceCallBar)).toHaveLength(1);

  asset.mockRejectedValueOnce(new MiaoxunApiError('已撤权', { status: 404 }));
  await act(async () => viewer().props.onImageError(viewer().props.images[1]));
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(input().props.value).toBe('保留相册聊天草稿');
  expect(
    chat().findAllByProps({ accessibilityLabel: '打开图片：second-photo' }),
  ).toHaveLength(0);
  const restoreFocus = jest.fn();
  await act(async () =>
    chat().findByType(RetrievalResultCard).props.onPress(restoreFocus),
  );
  expect(viewer().props.images.map(({ id }: { id: string }) => id)).toEqual([
    'first-photo',
  ]);
  await act(async () => viewer().props.onClose());
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(restoreFocus).not.toHaveBeenCalled();
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'stack-screen-Chat' })
      .props.onTransitionEnd(false),
  );
  expect(restoreFocus).toHaveBeenCalledTimes(1);
});

test('an Android workspace photo returns to the same Task and closes on authorization loss', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const id = 'workspace-photo-fixture';
  const workspace = agentWorkspace({
    result: {
      kind: 'media_selection',
      title: '工作区照片',
      assets: [
        { id, version: '1', kind: 'image', matchedFrameTimestampMs: null },
      ],
      retrievalRunIds: ['run'],
    },
  });
  const load = jest
    .spyOn(agentWorkspaceApi, 'get')
    .mockResolvedValue(workspace);
  jest.spyOn(agentWorkspaceApi, 'media').mockResolvedValue({
    id,
    userId: mockSession.user.id,
    kind: 'image',
    status: 'uploaded',
    storageProvider: 'fixture',
    storageKey: `${id}.jpg`,
    originalFilename: `${id}.jpg`,
    mimeType: 'image/jpeg',
    caption: '工作区照片',
  });
  await renderApp();
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('agents'),
  );
  await act(async () =>
    renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(workspace),
  );
  const navigation = appNavigation(renderer);
  const task = navigation.getCurrentRoute();
  await press(`workspace-media-${id}`);
  expect(navigation.getCurrentRoute()).toMatchObject({
    name: 'StationPhotoPreview',
    params: { sourceKey: task?.key, assetId: id },
  });
  expect(renderer.root.findByType(ChatAttachmentViewer).props.index).toBe(0);
  await act(async () =>
    DeviceEventEmitter.emit(
      'miaoxunOverlayEscape',
      jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner).mock
        .lastCall?.[0],
    ),
  );
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  await press(`workspace-media-${id}`);
  load.mockRejectedValueOnce(new MiaoxunApiError('已撤权', { status: 403 }));
  await act(async () => jest.advanceTimersByTime(3500));
  expect(navigation.getCurrentRoute()?.key).toBe(task?.key);
  expect(renderer.root.findAllByType(ChatAttachmentViewer)).toHaveLength(0);
});

async function personalQRCodeAction() {
  await press('station-overflow');
  const [, , buttons] = jest.mocked(Alert.alert).mock.lastCall!;
  const action = buttons?.find(button => button.text === '我的二维码')?.onPress;
  expect(action).toEqual(expect.any(Function));
  return action!;
}

test('the Android personal QR sheet preserves the timer through a call and returns without a new route', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  readyStationWithoutAvatar();
  const user = { ...mockSession.user, aiId: 'A12345678901' };
  mockSession = { ...mockSession, user };
  await renderApp();
  await selectStation();
  const navigation = appNavigation(renderer);
  const source = navigation.getCurrentRoute();
  const openQR = await personalQRCodeAction();
  await act(async () => openQR());
  await act(async () => jest.advanceTimersByTime(450));
  const qr = () => rootOverlay().findByType(QRCodeSheet);
  expect(themeScope(qr())).toBe('station');
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(rootOverlay().findAllByType(QRCodeSheet)).toHaveLength(1);
  expect(qr().props.aiId).toBe(user.aiId);
  expect(qr().findByType(QRCode).props.value).toBe(
    `miaoxun://ai/${user.aiId}?e=${
      Math.floor((Date.now() - 450) / 1000) + 120
    }`,
  );
  await act(async () => jest.advanceTimersByTime(2150));
  expect(
    qr()
      .findAllByType(Text)
      .some(node => node.props.children === '01:58'),
  ).toBe(true);
  await press('personal-qr-refresh');
  const payload = qr().findByType(QRCode).props.value;
  expect(payload).toMatch(
    /^miaoxun:\/\/ai\/A12345678901\?e=\d+&s=\d&n=[a-z0-9]+$/,
  );

  await publish(connected);
  expectOwnedSheet();
  const escape = () =>
    act(async () =>
      DeviceEventEmitter.emit(
        'miaoxunOverlayEscape',
        jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner).mock
          .lastCall?.[0],
      ),
    );
  await escape();
  await escape();
  await act(async () => jest.advanceTimersByTime(450));
  expect(rootOverlay().findAllByType(VoiceCallBar)).toHaveLength(1);
  expect(qr().findByType(QRCode).props.value).toBe(payload);
  await escape();
  await act(async () => jest.advanceTimersByTime(450));
  expect(renderer.root.findAllByType(QRCodeSheet)).toHaveLength(0);
  expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
  expect(mockCallController.end).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(1);
});

test('an old personal QR menu or close callback cannot reopen or remove another account’s QR', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  readyStationWithoutAvatar();
  mockSession = {
    ...mockSession,
    user: {
      ...mockSession.user,
      aiId: 'A12345678901',
    } as typeof mockSession.user,
  };
  await renderApp();
  await selectStation();
  const staleOpen = await personalQRCodeAction();
  await act(async () => staleOpen());
  const staleClose = rootOverlay().findByType(QRCodeSheet).props.onBack;
  const replacement = { id: 'second-qr-account', aiId: 'B12345678902' };
  mockSession = { ...mockSession, token: 'second-qr-token', user: replacement };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findAllByType(QRCodeSheet)).toHaveLength(0);
  await selectStation();
  await act(async () => staleOpen());
  expect(renderer.root.findAllByType(QRCodeSheet)).toHaveLength(0);
  const openNew = await personalQRCodeAction();
  await act(async () => openNew());
  expect(rootOverlay().findByType(QRCodeSheet).props.aiId).toBe(
    replacement.aiId,
  );
  await act(async () => staleClose());
  expect(rootOverlay().findByType(QRCodeSheet).props.aiId).toBe(
    replacement.aiId,
  );
  await press('personal-qr-backdrop');
  await act(async () => jest.advanceTimersByTime(600));
  expect(renderer.root.findAllByType(QRCodeSheet)).toHaveLength(0);
});

test('a call covers the message menu and cancels an Android scan that has not opened', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const scan = jest.mocked(NativeModules.QRCodeScannerModule.scan);
  const back = jest.spyOn(BackHandler, 'addEventListener');
  await renderApp();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  const restoreFocus = jest.fn();
  const openMenu = () =>
    act(async () =>
      renderer.root
        .findByType(ThreadListScreen)
        .props.onOpenMessageActions(90, true, restoreFocus),
    );
  const menu = () => rootOverlay().findByType(MessageActionSheet);
  await openMenu();
  await act(async () => jest.advanceTimersByTime(250));
  expect(menu().props.anchorTop).toBe(90);
  await publish(connected);
  expectOwnedSheet();
  await press('voice-call-minimize');
  await act(async () => jest.advanceTimersByTime(450));
  expect(menu().props.anchorTop).toBe(90);
  expect(rootOverlay().findAllByType(VoiceCallBar)).toHaveLength(1);

  await act(async () => menu().props.onScanQRCode());
  await press('voice-call-bar');
  await act(async () => jest.advanceTimersByTime(500));
  expect(scan).not.toHaveBeenCalled();
  await press('voice-call-minimize');
  await act(async () => jest.advanceTimersByTime(450));
  await openMenu();
  const handler = back.mock.lastCall?.[1];
  await act(async () => {
    expect(handler?.({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
  });
  await act(async () => jest.advanceTimersByTime(250));
  expect(renderer.root.findAllByType(MessageActionSheet)).toHaveLength(0);
  expect(restoreFocus).toHaveBeenCalledTimes(1);
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
});

test('an Android call fading out consumes Escape before revealing the ordinary sheet keyboard controls', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  mockSession.chatConversationManagementEnabled = true;
  await renderApp();
  const row = renderer.root
    .findAllByProps({ testID: `conversation-row-${first.id}` })
    .find(node => typeof node.props.onLongPress === 'function');
  await act(async () => row!.props.onLongPress());
  await press('conversation-menu-hide');
  await publish(connected);
  expectOwnedSheet();
  const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner);
  const escape = () =>
    act(async () =>
      DeviceEventEmitter.emit('miaoxunOverlayEscape', owner.mock.lastCall?.[0]),
    );
  await escape();
  await escape();
  const confirmation = () =>
    rootOverlay().findByProps({ testID: 'conversation-actions-panel' });
  expect(
    confirmation().findByProps({ testID: 'conversation-actions-title' }).props
      .children,
  ).toBe('删除会话');
  await act(async () => jest.advanceTimersByTime(250));
  await escape();
  expect(
    rootOverlay().findByProps({ testID: 'conversation-menu-hide' }),
  ).toBeDefined();
  await escape();
  await act(async () => jest.advanceTimersByTime(500));
  expect(
    renderer.root.findAllByProps({ testID: 'conversation-actions-panel' }),
  ).toHaveLength(0);
  expect(mockSession.hideConversation).not.toHaveBeenCalled();
});

test('a minimized call ending in search shows one passive root toast until it expires', async () => {
  await renderApp();
  expect(
    renderer.root.findAllByProps({ testID: 'app-overlay-host' }),
  ).toHaveLength(0);
  await publish(connected);
  await press('voice-call-minimize');
  await openSearch();
  const message = '对方已挂断';
  await publish({ ...connected, phase: 'ended', message });
  const overlay = rootOverlay();
  expect(overlay.props.pointerEvents).toBe('box-none');
  const toastWindow = renderer.root
    .findAllByType(FullWindowOverlay)
    .find(window => window.findAllByProps({ testID: 'app-toast' }).length > 0);
  expect(toastWindow?.props.unstable_accessibilityContainerViewIsModal).toBe(
    false,
  );
  expectToast(overlay, message);
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Search');
  expect(renderer.root.findAllByType(VoiceCallBar)).toHaveLength(0);
  expect(mockCallController.dismiss).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(1599));
  expectToast(overlay, message);
  act(() => jest.advanceTimersByTime(1));
  expect(
    renderer.root.findAllByProps({ testID: 'app-overlay-host' }),
  ).toHaveLength(0);
  expect(renderer.root.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Search');
});

test('call feedback above an open Android post route appears once and expires', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await renderApp();
  await open(first);
  await publish(connected);
  await press('voice-call-minimize');
  await openComicPost('保留动态草稿');
  const editor = postEditor();
  const navigation = appNavigation(renderer);
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('StationPostComposer');
  const message = '对方已挂断';
  await publish({ ...connected, phase: 'ended', message });
  expectToast(rootOverlay(), message);
  expect(postRouteView().findAllByProps({ testID: 'app-toast' })).toHaveLength(
    0,
  );
  expect(postComposer().body).toBe('保留动态草稿');
  act(() => jest.advanceTimersByTime(1599));
  expectToast(rootOverlay(), message);
  act(() => jest.advanceTimersByTime(1));
  expect(renderer.root.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);
  expect(postEditor()).toBe(editor);
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
});

test('Android Back and Escape close calls first and preserve the original second-floor publish tool', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const backHandler = jest.spyOn(BackHandler, 'addEventListener');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderApp();
  const navigation = appNavigation(renderer);
  const root = navigation.getCurrentRoute();
  const panel = await openSecondFloorPublish();
  const route = navigation.getCurrentRoute();
  expect(route?.name).toBe('StationPostComposer');
  expect(postComposer().body).toBe('');
  expect(postComposer().visibility).toBe('public');
  await act(async () => postComposer().setBody('二楼的发布草稿'));

  await publish(connected);
  expectOwnedSheet();
  const escape = () =>
    act(async () => {
      const owner = jest.mocked(NativeModules.MiaoxunOverlayKeys.setEscapeOwner)
        .mock.lastCall?.[0];
      expect(owner).toEqual(expect.any(String));
      DeviceEventEmitter.emit('miaoxunOverlayEscape', owner);
    });
  await escape();
  await escape();
  expect(sheet().props.display).toBeNull();
  expect(alert).not.toHaveBeenCalled();
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  await act(async () => jest.advanceTimersByTime(300));

  await press('voice-call-bar');
  expectOwnedSheet();
  const back = () =>
    act(async () => {
      const handler = backHandler.mock.lastCall?.[1];
      expect(handler?.({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
    });
  await back();
  await back();
  expect(sheet().props.display).toBeNull();
  expect(alert).not.toHaveBeenCalled();
  expect(postComposer().body).toBe('二楼的发布草稿');
  expect(navigation.getCurrentRoute()?.key).toBe(route?.key);
  await act(async () => jest.advanceTimersByTime(300));

  await act(async () => navigation.goBack());
  const discard = confirmPostDiscard(alert);
  expect(postComposer().body).toBe('二楼的发布草稿');
  await act(async () => discard());
  expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
  expect(renderer.root.findByType(SecondFloorPublish)).toBe(panel);
  expect(renderer.root.findByType(SecondFloorScreen).props.active).toBe(true);
  expect(renderer.root.findAllByType(StationPostComposerScreen)).toHaveLength(
    0,
  );
  expect(mockCallController.end).not.toHaveBeenCalled();
});

test('a post submission blocks Back and its late result cannot affect the next account', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let finishPost!: (value: StationPostDTO) => void;
  const submit = mockSession.createStationPost;
  submit.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishPost = resolve;
      }),
  );
  await renderApp();
  await openSecondFloorPublish();
  const navigation = appNavigation(renderer);
  const pendingRoute = navigation.getCurrentRoute();
  await act(async () => postComposer().setBody('第一账号的待发布内容'));
  await act(async () => {
    postComposer().publish();
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      body: '第一账号的待发布内容',
      visibility: 'public',
      clientRequestId: expect.any(String),
    }),
  );
  expect(postComposer().isPublishing).toBe(true);
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.key).toBe(pendingRoute?.key);
  expect(alert).not.toHaveBeenCalled();

  mockSession = {
    ...mockSession,
    token: 'second-post-account-token',
    user: { id: 'second-post-account' },
  };
  await act(async () => renderer.update(<App />));
  expect(navigation.getRootState()?.routes.map(item => item.name)).toEqual([
    'Root',
  ]);
  expect(renderer.root.findAllByType(SecondFloorScreen)).toHaveLength(0);
  expect(renderer.root.findAllByType(StationPostComposerScreen)).toHaveLength(
    0,
  );
  await openSecondFloorPublish();
  const newRoute = navigation.getCurrentRoute();
  expect(postComposer().body).toBe('');
  expect(postComposer().visibility).toBe('public');
  await act(async () => postComposer().setBody('第二账号的待发布内容'));
  await act(async () => finishPost(publishedPost));
  expect(postComposer().body).toBe('第二账号的待发布内容');
  expect(navigation.getCurrentRoute()?.key).toBe(newRoute?.key);
  expect(renderer.root.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);

  await press('post-composer-publish');
  expect(submit).toHaveBeenCalledTimes(2);
  expect(navigation.getCurrentRoute()?.name).toBe('Root');
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
  expectToast(rootOverlay(), '动态已发布');
});
