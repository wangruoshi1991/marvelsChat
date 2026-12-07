import React from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  DeviceEventEmitter,
  Modal,
  NativeModules,
  Platform,
  Text,
  TextInput,
} from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import TestRenderer, { act } from 'react-test-renderer';
import App from '../src/App';
import { BottomBar } from '../src/shared/ui';
import { appNavigation } from '../__fixtures__/appNavigation';
import { agentWorkspace } from '../__fixtures__/agentWorkspace';
import { MiaoTaskFeed } from '../src/features/miao/MiaoTaskFeed';
import { AgentWorkspaceScreen } from '../src/features/workspaces/AgentWorkspaceScreen';
import { agentWorkspaceApi } from '../src/services/api/agentWorkspaceApi';
import { PublicProfilePage } from '../src/features/profile/PublicProfilePage';
import { SearchScreen } from '../src/features/search/SearchScreen';
import { StationPostComposerScreen } from '../src/features/station/StationPostComposerScreen';
import { StationPostComposerContent } from '../src/features/station/StationPostComposerContent';
import { Avatar3DCreateScreen } from '../src/features/station/Avatar3DCreateScreen';
import * as avatar3dWorkflow from '../src/features/station/useAvatar3dWorkflow';
import { VoiceCallBar } from '../src/features/voiceCalls/VoiceCallBar';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import {
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import type { ChatThread } from '../src/features/session/sessionTypes';
import { VoiceCallSheet } from '../src/features/voiceCalls/VoiceCallSheet';
import { createVoiceCallController } from '../src/features/voiceCalls/voiceCallController';
import type { VoiceCallDisplay } from '../src/features/voiceCalls/voiceCallPresentation';
import type { Avatar3DBootstrapDTO, PublicProfileDTO } from '../src/models/api';
import { apiClient } from '../src/services/apiClient';

jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../src/features/session/useMiaoxunSession', () => ({
  useMiaoxunSession: () => mockSession,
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
const connected: VoiceCallDisplay = {
  peerName: first.title,
  phase: 'connected',
  muted: true,
  connectedAt: 1_700_000_000_000,
};
const sessionDefaults = {
  token: 'unit-test-token',
  user: { id: 'account-1' },
  appearance: 'light',
  language: 'zh',
  isRestoring: false,
  restoreStatus: 'authenticated',
  profile: emptyProfile,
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
  hideConversation: jest.fn(async () => undefined),
  setActiveThreadId: jest.fn(),
  markThreadRead: jest.fn(),
  refreshStationContent: jest.fn(async () => emptyStationContent),
  refreshBootstrap: jest.fn(async () => undefined),
  loadPublicProfileByAiId: jest.fn<Promise<PublicProfileDTO>, [string]>(),
};
let mockSession = sessionDefaults;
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

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSession = { ...sessionDefaults, threads: [first, second] };
  mockUseRealStation = false;
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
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

const openAvatarEditor = async () => {
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('station'),
  );
  await press('avatar3d-create-empty');
};

const avatarEditor = () => renderer.root.findByType(Avatar3DCreateScreen);
const avatarDescription = () => avatarEditor().findByType(TextInput);
const avatarHeaderBack = () =>
  avatarEditor()
    .findAllByProps({ accessibilityLabel: '返回' })
    .find(node => typeof node.props.onPress === 'function')!;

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

function expectOwnedSheet(host?: TestRenderer.ReactTestInstance) {
  expect(renderer.root.findAllByType(VoiceCallSheet)).toHaveLength(1);
  const layer = (host ?? renderer.root).findByProps({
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

test('the post editor keeps its body while it owns restored call controls', async () => {
  await renderApp();
  await open(first);
  await publish(connected);
  await press('voice-call-minimize');
  await act(async () =>
    chat().props.onPublishComic({ body: '保留动态草稿', mediaAssetIds: [] }),
  );
  const editor = renderer.root.findByType(StationPostComposerScreen);
  const editorModal = editor.findByType(Modal);
  expect(renderer.root.findAllByType(VoiceCallSheet)).toHaveLength(0);
  await act(async () => editorModal.props.onShow());
  const content = () => editor.findByType(StationPostComposerContent);
  await act(async () => content().props.composer.setBody('通话期间继续编辑'));
  await press('voice-call-bar');
  expectOwnedSheet(editor);
  expect(content().props.composer.body).toBe('通话期间继续编辑');
  await press('voice-call-minimize');
  expect(content().props.composer.body).toBe('通话期间继续编辑');
  expect(mockCallController.end).not.toHaveBeenCalled();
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

test('call feedback inside an open Android post Dialog appears once and expires', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await renderApp();
  await open(first);
  await publish(connected);
  await press('voice-call-minimize');
  await act(async () =>
    chat().props.onPublishComic({ body: '保留动态草稿', mediaAssetIds: [] }),
  );
  const editor = renderer.root.findByType(StationPostComposerScreen);
  const dialog = editor.findByType(Modal);
  await act(async () => dialog.props.onShow());
  const message = '对方已挂断';
  await publish({ ...connected, phase: 'ended', message });
  expectToast(dialog, message);
  expect(
    renderer.root.findAllByProps({ testID: 'app-overlay-host' }),
  ).toHaveLength(0);
  expect(
    editor.findByType(StationPostComposerContent).props.composer.body,
  ).toBe('保留动态草稿');
  act(() => jest.advanceTimersByTime(1600));
  expect(dialog.findAllByProps({ testID: 'app-toast' })).toHaveLength(0);
  expect(renderer.root.findByType(StationPostComposerScreen)).toBe(editor);
});
