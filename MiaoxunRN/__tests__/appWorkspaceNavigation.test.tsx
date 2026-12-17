import React from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  AppStateStatus,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Linking,
  Modal,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { useScrollOffset } from 'react-native-reanimated';
import TestRenderer, { act } from 'react-test-renderer';
import App from '../src/App';
import { appNavigation } from '../__fixtures__/appNavigation';
import {
  floorAnimatedStyle,
  floorGestureIds,
  secondFloorGestureHarness,
} from '../__fixtures__/secondFloorDrag';
import { LaunchAnimation } from '../src/app/LaunchAnimation';
import { RestoreErrorScreen } from '../src/app/RestoreErrorScreen';
import { BottomBar } from '../src/shared/ui';
import { VoiceShortcutDock } from '../src/features/agents/VoiceShortcutDock';
import { AIRequestComposer } from '../src/features/ai/AIRequestComposer';
import { MiaoTaskFeed } from '../src/features/miao/MiaoTaskFeed';
import { SecondFloorScreen } from '../src/features/second-floor/SecondFloorScreen';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import {
  resumeReceipts,
  suspendReceipts,
} from '../src/features/messages/timeline/receiptVisibility';
import { ApplicantGroupJoinSheet } from '../src/features/messages/ApplicantGroupJoinSheet';
import { MessageActionSheet } from '../src/features/messages/MessageActionSheet';
import { PublicProfileScreen } from '../src/features/profile/PublicProfileScreen';
import { AddFriendScreen } from '../src/features/profile/AddFriendScreen';
import { AIAssistProvider } from '../src/features/assist/AIAssistProvider';
import {
  defaultProfileVisibility,
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import { palettes, semanticColors } from '../src/shared/theme/tokens';
import { AgentWorkspaceScreen } from '../src/features/workspaces/AgentWorkspaceScreen';
import { WorkspaceSubmissionRecovery } from '../src/features/workspaces/WorkspaceSubmission';
import { agentWorkspaceApi } from '../src/services/api/agentWorkspaceApi';
import { customStickerApi } from '../src/services/api/customStickerApi';
import { groupUnreadMentionApi } from '../src/services/api/groupUnreadMentionApi';
import {
  groupChatJoinApi,
  type GroupJoinTaskApprovalDTO,
} from '../src/services/api/groupChatJoinApi';
import { groupJoinQRCodePayload } from '../src/services/groupJoinQRCode';
import { apiClient } from '../src/services/apiClient';
import type { NoticeDTO } from '../src/models/api';
import { agentWorkspace } from '../__fixtures__/agentWorkspace';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import * as chatVoiceAudio from '../src/services/chatVoiceAudio';
import * as stationMediaPicker from '../src/services/stationMediaPicker';
import { MyComicsScreen } from '../src/features/messages/MyComicsScreen';
import type { ChatThread } from '../src/features/session/sessionTypes';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    useScrollOffset: jest.fn(reanimated.useScrollOffset),
  };
});
jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({
      top: mockTopInset,
      bottom: mockBottomInset,
      left: 0,
      right: 0,
    }),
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
jest.mock('../src/features/station/StationScreen', () => {
  const ReactModule = require('react');
  const NativeView = require('react-native').View;
  return {
    StationScreen: (props: unknown) =>
      ReactModule.createElement(NativeView, {
        ...(props as object),
        testID: 'retained-station-screen',
      }),
  };
});
let mockSession = {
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
  threads: [] as ChatThread[],
  notices: [] as NoticeDTO[],
  markNotificationRead: jest.fn(async (_notificationId: string) => {}),
  unreadNoticeCount: 0,
  setActiveThreadId: jest.fn(),
  sendMessage: jest.fn(async () => true),
  isMessageSendInFlight: jest.fn(() => false),
  markThreadRead: jest.fn(),
  refreshStationContent: jest.fn(async () => emptyStationContent),
  refreshBootstrap: jest.fn(async () => undefined),
  chatGroupJoinApprovalEnabled: false,
  chatGroupJoinTaskApprovalsEnabled: false,
  chatGroupJoinTaskResultsEnabled: false,
  chatGroupUnreadMentionNavigationEnabled: false,
  chatHistoryPaginationEnabled: false,
  chatHistoryRecoveryGeneration: 0,
  loadApprovedGroupThread: jest.fn<Promise<ChatThread | null>, [string]>(),
};
let renderer: TestRenderer.ReactTestRenderer;
let mockBottomInset = 0;
let mockTopInset = 0;

async function renderAppForMessageMenu() {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() => jest.advanceTimersByTime(1800));
  act(() => jest.advanceTimersByTime(300));
}

async function openGroupJoin() {
  await act(async () =>
    renderer.root.findByType(BottomBar).props.onSelectTab('messages'),
  );
  await act(async () =>
    renderer.root
      .findByType(ThreadListScreen)
      .props.onSelectMessageTab('tasks'),
  );
  const notice =
    renderer.root.findByType(ThreadListScreen).props.groupJoinTasks.notices[0];
  await act(async () =>
    renderer.root
      .findByType(ThreadListScreen)
      .props.groupJoinTasks.onOpen(notice),
  );
}

test('only Xun Tasks shows a pending manager request and approves or declines it inline', async () => {
  const previousSession = mockSession;
  const first = {
    id: 'approve-me',
    groupId: 'weekend-group',
    groupTitle: '周末小组',
    status: 'pending' as const,
    applicant: { id: 'applicant', displayName: '申请人' },
    createdAt: '2026-12-10T02:00:00.000Z',
    updatedAt: '2026-12-10T02:00:00.000Z',
    threadId: null,
  };
  const second = { ...first, id: 'decline-me' };
  let requests = [first, second];
  const resolvedRequests: GroupJoinTaskApprovalDTO[] = [];
  jest
    .spyOn(groupChatJoinApi, 'listTaskApprovals')
    .mockImplementation(async () => ({
      requests,
      resolvedRequests: [...resolvedRequests],
    }));
  jest
    .spyOn(groupChatJoinApi, 'listMyRequests')
    .mockResolvedValue({ requests: [] });
  const decide = jest
    .spyOn(groupChatJoinApi, 'decide')
    .mockImplementation(async (_groupId, id, decision) => {
      const request = requests.find(item => item.id === id)!;
      requests = requests.filter(item => item.id !== id);
      const resolved: GroupJoinTaskApprovalDTO = {
        ...request,
        status: decision === 'approve' ? 'approved' : 'rejected',
      };
      resolvedRequests.push(resolved);
      return { request: resolved };
    });
  mockSession = {
    ...previousSession,
    chatGroupJoinApprovalEnabled: true,
    chatGroupJoinTaskApprovalsEnabled: true,
    chatGroupJoinTaskResultsEnabled: true,
  };
  const action = (testID: string) =>
    renderer.root.findAllByProps({ testID }).find(node => node.props.onPress);
  const hasBadge = (count: number) =>
    renderer.root.findAll(
      node =>
        node.props.accessibilityRole === 'tab' &&
        node.props.accessibilityValue?.text ===
          `${count} 条入群申请待处理或未读`,
    ).length > 0;
  const status = (id: string, expected: string) =>
    renderer.root.findAll(
      node =>
        node.props.testID === `group-join-task-status-${id}` &&
        node.props.children === expected,
    ).length > 0;
  const taskCards = () =>
    renderer.root
      .findByType(ThreadListScreen)
      .props.groupJoinTasks.approvals.requests.map(
        (request: GroupJoinTaskApprovalDTO) => request.id,
      );
  try {
    await renderAppForMessageMenu();
    await act(async () => jest.advanceTimersByTimeAsync(30));
    expect(hasBadge(2)).toBe(true);
    const approveId = 'group-join-task-approve-approve-me';
    const rejectId = 'group-join-task-reject-decline-me';
    expect(action(approveId)).toBeUndefined();
    await act(async () =>
      renderer.root.findByType(BottomBar).props.onSelectTab('agents'),
    );
    expect(
      renderer.root.findByType(MiaoTaskFeed).props.groupJoinTasks,
    ).toBeUndefined();
    expect(action(approveId)).toBeUndefined();
    await act(async () =>
      renderer.root.findByType(BottomBar).props.onSelectTab('messages'),
    );
    await act(async () =>
      renderer.root
        .findByType(ThreadListScreen)
        .props.onSelectMessageTab('tasks'),
    );
    await act(async () => jest.advanceTimersByTimeAsync(30));
    const originalOrder = taskCards();
    await act(async () => action(approveId)!.props.onPress());
    await act(async () => jest.advanceTimersByTimeAsync(30));
    expect(action(approveId)).toBeUndefined();
    expect(status('approve-me', '已通过')).toBe(true);
    expect(hasBadge(1)).toBe(true);
    expect(taskCards()).toEqual(originalOrder);
    await act(async () => action(rejectId)!.props.onPress());
    await act(async () => jest.advanceTimersByTimeAsync(30));
    expect(action(rejectId)).toBeUndefined();
    expect(status('decline-me', '已拒绝')).toBe(true);
    expect(status('approve-me', '已通过')).toBe(true);
    expect(hasBadge(1)).toBe(false);
    expect(taskCards()).toEqual(originalOrder);
    await act(async () =>
      renderer.root
        .findByType(ThreadListScreen)
        .props.groupJoinTasks.onRefresh(),
    );
    await act(async () => jest.advanceTimersByTimeAsync(30));
    expect(status('approve-me', '已通过')).toBe(true);
    expect(status('decline-me', '已拒绝')).toBe(true);
    expect(decide.mock.calls).toEqual([
      ['weekend-group', 'approve-me', 'approve', mockSession.token],
      ['weekend-group', 'decline-me', 'reject', mockSession.token],
    ]);
    expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  } finally {
    mockSession = previousSession;
  }
});

test('group join decisions live in task notifications and open the matching request', async () => {
  const previousSession = mockSession;
  mockSession = {
    ...previousSession,
    chatGroupJoinApprovalEnabled: true,
    notices: [
      {
        id: 'group-approval-notice',
        kind: 'group.join.approved',
        targetType: 'group_join_request',
        targetId: 'approved-request-id',
        title: '入群申请已通过',
        body: '',
      },
      {
        id: 'social-notice',
        kind: 'friend.accepted',
        title: '新的朋友',
        body: '',
      },
    ],
  };
  jest
    .spyOn(groupChatJoinApi, 'listMyRequests')
    .mockResolvedValue({ requests: [] });
  try {
    await renderAppForMessageMenu();
    const threads = renderer.root.findByType(ThreadListScreen);
    expect(threads.props.notices.map((notice: NoticeDTO) => notice.id)).toEqual(
      ['social-notice'],
    );
    await act(async () => threads.props.onOpenMessageActions());
    const menu = renderer.root.findByType(MessageActionSheet);
    expect(
      menu.findAllByProps({ accessibilityLabel: '入群申请' }),
    ).toHaveLength(0);
    await act(async () => menu.props.onBack());
    await act(async () => threads.props.onSelectMessageTab('tasks'));
    const notice = renderer.root
      .findAllByProps({ accessibilityLabel: '入群申请已通过' })
      .find(node => typeof node.props.onPress === 'function');
    expect(notice).toBeDefined();
    await act(async () => notice!.props.onPress());
    expect(mockSession.markNotificationRead).toHaveBeenCalledWith(
      'group-approval-notice',
    );
    expect(
      renderer.root.findByType(ApplicantGroupJoinSheet).props.targetRequestId,
    ).toBe('approved-request-id');
  } finally {
    mockSession = previousSession;
  }
});

test('Add Friends validates numeric input and presents a real profile after exact lookup', async () => {
  const friendCode = '0123456789012345';
  const profile = {
    user: {
      id: 'new-friend',
      displayName: '新朋友',
      aiId: 'ExampleAi0123',
      friendCode,
    },
    profile: { ...emptyProfile, userId: 'new-friend', nickname: '新朋友' },
    relation: { isSelf: false, isFriend: false, isFollowing: false },
    visibility: defaultProfileVisibility,
  } as Awaited<ReturnType<typeof apiClient.profileByFriendCode>>;
  const lookup = jest
    .spyOn(apiClient, 'profileByFriendCode')
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(profile);
  await renderAppForMessageMenu();
  await act(async () =>
    renderer.root.findByType(ThreadListScreen).props.onOpenMessageActions(),
  );
  await act(async () =>
    renderer.root.findByType(MessageActionSheet).props.onAddFriend(),
  );
  const page = () => renderer.root.findByType(AddFriendScreen);
  const input = () => page().findByType(TextInput);
  await act(async () => input().props.onChangeText(friendCode.slice(0, -1)));
  await act(async () => input().props.onSubmitEditing());
  expect(lookup).not.toHaveBeenCalled();
  await act(async () => input().props.onChangeText(' 0123 4567 8901 2345 '));
  await act(async () => input().props.onSubmitEditing());
  expect(
    page().findAllByProps({ accessibilityRole: 'alert' }).length,
  ).toBeGreaterThan(0);
  await act(async () => input().props.onSubmitEditing());
  expect(lookup).toHaveBeenCalledWith(
    friendCode,
    mockSession.token,
    expect.any(AbortSignal),
  );
  expect(
    renderer.root.findByType(PublicProfileScreen).props.profile.user.id,
  ).toBe('new-friend');
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  mockBottomInset = 0;
  mockTopInset = 0;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each(['authenticated', 'networkError'])(
  'slow restore keeps its status beyond the intro and hands off to %s',
  async restoreStatus => {
    jest.useFakeTimers();
    const previous = mockSession;
    try {
      mockSession = { ...previous, isRestoring: true };
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      expect(renderer.root.findByType(LaunchAnimation).props).toMatchObject({
        showIntro: true,
        isRestoring: true,
      });
      act(() => jest.advanceTimersByTime(1800));
      expect(renderer.root.findByType(LaunchAnimation).props).toMatchObject({
        showIntro: false,
        isRestoring: true,
      });
      mockSession = { ...previous, isRestoring: false, restoreStatus };
      await act(async () => renderer.update(<App />));
      act(() => jest.advanceTimersByTime(300));
      expect(renderer.root.findAllByType(LaunchAnimation)).toHaveLength(0);
      if (restoreStatus === 'networkError') {
        expect(renderer.root.findByType(RestoreErrorScreen)).toBeTruthy();
      } else {
        expect(renderer.root.findByType(ThreadListScreen)).toBeTruthy();
      }
    } finally {
      mockSession = previous;
    }
  },
);

test('a ready session keeps the brief intro without claiming to sync', async () => {
  jest.useFakeTimers();
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() => jest.advanceTimersByTime(1799));
  expect(renderer.root.findByType(LaunchAnimation).props).toMatchObject({
    showIntro: true,
    isRestoring: false,
  });
  const workspace = () =>
    renderer.root.findByProps({ testID: 'app-top-safe-area' });
  expect(workspace().props).toMatchObject({
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  act(() => jest.advanceTimersByTime(1));
  act(() => jest.advanceTimersByTime(300));
  expect(renderer.root.findAllByType(LaunchAnimation)).toHaveLength(0);
  expect(workspace().props).toMatchObject({
    accessibilityElementsHidden: false,
    importantForAccessibility: 'auto',
  });
});

test('closing and reopening an approved group sheet blocks a late open from the earlier sheet', async () => {
  const previousSession = mockSession;
  jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
  jest
    .spyOn(groupChatJoinApi, 'listMyRequests')
    .mockResolvedValue({ requests: [] });
  const groupThread: ChatThread = {
    id: 'joined-thread',
    groupId: 'private-group',
    kind: 'group',
    groupMembershipStatus: 'active',
    title: 'Joined group',
    avatarText: '群',
    pinned: false,
    lastContent: '',
    unreadCount: 0,
    messages: [],
  };
  let receiveThread!: (thread: ChatThread) => void;
  mockSession = {
    ...previousSession,
    chatGroupJoinApprovalEnabled: true,
    loadApprovedGroupThread: jest
      .fn<Promise<ChatThread | null>, [string]>()
      .mockReturnValueOnce(
        new Promise<ChatThread>(resolve => {
          receiveThread = resolve;
        }),
      )
      .mockResolvedValueOnce(groupThread),
  };
  try {
    await renderAppForMessageMenu();
    const navigation = appNavigation(renderer);
    await openGroupJoin();
    expect(navigation.getCurrentRoute()?.name).toBe('GroupJoin');
    const join = () => renderer.root.findByType(ApplicantGroupJoinSheet);
    expect(join().props.code).toBeUndefined();

    const previousOpening = join().props.onOpenThread(groupThread.id);
    await act(async () => join().props.onClose());
    await openGroupJoin();
    await act(async () => {
      receiveThread(groupThread);
      await previousOpening;
    });
    expect(navigation.getCurrentRoute()?.name).toBe('GroupJoin');
    expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);

    await act(async () => join().props.onOpenThread(groupThread.id));
    expect(navigation.getCurrentRoute()?.name).toBe('Chat');
    expect(navigation.getCurrentRoute()?.params).toEqual({
      threadId: groupThread.id,
    });
    expect(renderer.root.findAllByType(ApplicantGroupJoinSheet)).toHaveLength(
      0,
    );
    expect(renderer.root.findByType(ChatScreen).props.thread).toEqual(
      groupThread,
    );
  } finally {
    mockSession = previousSession;
  }
});

test('navigation back dismisses a group withdrawal confirmation before leaving the requests screen', async () => {
  const previousSession = mockSession;
  mockSession = { ...previousSession, chatGroupJoinApprovalEnabled: true };
  const cancelRequest = jest.spyOn(groupChatJoinApi, 'cancel');
  jest.spyOn(groupChatJoinApi, 'listMyRequests').mockResolvedValue({
    requests: [
      {
        id: 'pending',
        groupTitle: '周末小组',
        status: 'pending',
        createdAt: '2026-11-25T02:00:00.000Z',
        updatedAt: '2026-11-25T02:00:00.000Z',
        threadId: null,
      },
    ],
  });
  try {
    await renderAppForMessageMenu();
    await openGroupJoin();
    const button = (accessibilityLabel: string) =>
      renderer.root
        .findAllByProps({ accessibilityLabel })
        .find(node => typeof node.props.onPress === 'function');
    await act(async () => button('撤回申请')!.props.onPress());
    expect(button('确认撤回')).toBeDefined();

    const navigation = appNavigation(renderer);
    await act(async () => navigation.goBack());
    expect(navigation.getCurrentRoute()?.name).toBe('GroupJoin');
    expect(button('确认撤回')).toBeUndefined();
    expect(button('撤回申请')).toBeDefined();
    expect(cancelRequest).not.toHaveBeenCalled();

    await act(async () => navigation.goBack());
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
    expect(renderer.root.findAllByType(ApplicantGroupJoinSheet)).toHaveLength(
      0,
    );
  } finally {
    mockSession = previousSession;
  }
});

test.each([false, true])(
  'iOS opens the scanner only after native dismissal and ignores stale requests on account change (%s)',
  async switchAccount => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const previousSession = mockSession;
    const scan = jest.mocked(NativeModules.QRCodeScannerModule.scan);
    scan.mockClear();
    scan.mockRejectedValueOnce({ code: 'scanner_cancelled' });
    try {
      await renderAppForMessageMenu();
      await act(async () =>
        renderer.root.findByType(ThreadListScreen).props.onOpenMessageActions(),
      );
      const navigation = appNavigation(renderer);
      expect(navigation.getCurrentRoute()?.name).toBe('Root');
      const request =
        renderer.root.findByType(MessageActionSheet).props.onScanQRCode;
      await act(async () => {
        request();
        request();
      });
      expect(navigation.getCurrentRoute()?.name).toBe('Root');
      expect(scan).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(550));
      expect(navigation.getCurrentRoute()?.name).toBe('Scan');
      expect(renderer.root.findAllByType(MessageActionSheet)).toHaveLength(0);
      const { onTransitionEnd } = renderer.root.findByProps({
        testID: 'stack-screen-Scan',
      }).props;
      await act(async () => onTransitionEnd(true));
      expect(scan).not.toHaveBeenCalled();
      if (switchAccount) {
        mockSession = { ...mockSession, user: { id: 'next-account' } };
        await act(async () => renderer.update(<App />));
      }
      // The scanner waits for the native presenter after the sheet closes.
      await act(async () => onTransitionEnd(false));
      await act(async () => onTransitionEnd(false));
      expect(scan).toHaveBeenCalledTimes(switchAccount ? 0 : 1);
      expect(navigation.getCurrentRoute()?.name).toBe('Root');
    } finally {
      scan.mockReset();
      scan.mockResolvedValue('miaoxun://ai/900202606160001');
      mockSession = previousSession;
    }
  },
);

test.each([false, true])(
  'the initial profile link waits for login and ignores a late account result (switch: %s)',
  async switchAccount => {
    const previous = mockSession;
    const user = { id: 'peer', aiId: 'A12345678901', displayName: 'Peer' };
    const url = `miaoxun://ai/${user.aiId}?e=2123456789`;
    jest.mocked(Linking.getInitialURL).mockResolvedValueOnce(url);
    let finish!: () => void;
    const request = new Promise<void>(resolve => {
      finish = resolve;
    });
    const resolveScanPayload = jest.fn(async () => {
      await request;
      return {
        user,
        profile: {
          ...emptyProfile,
          userId: user.id,
          nickname: user.displayName,
        },
        relation: { isSelf: false, isFollowing: false, isFriend: false },
      };
    });
    try {
      mockSession = { ...previous, token: '', isRestoring: true };
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      expect(resolveScanPayload).not.toHaveBeenCalled();
      mockSession = Object.assign({}, previous, { resolveScanPayload });
      await act(async () => renderer.update(<App />));
      expect(resolveScanPayload).not.toHaveBeenCalled();
      await act(async () =>
        renderer.root.findByType(LaunchAnimation).props.onDismiss(),
      );
      expect(resolveScanPayload).toHaveBeenCalledTimes(1);
      expect(resolveScanPayload).toHaveBeenCalledWith(url);
      if (switchAccount) {
        mockSession = { ...mockSession, user: { id: 'other-account' } };
        await act(async () => renderer.update(<App />));
      }
      await act(async () => finish());
      const navigation = appNavigation(renderer);
      expect(navigation.getCurrentRoute()?.name).toBe(
        switchAccount ? 'Root' : 'PublicProfile',
      );
      if (!switchAccount) {
        expect(
          renderer.root.findByType(PublicProfileScreen).props.profile.user,
        ).toEqual(user);
      }
    } finally {
      mockSession = previous;
    }
  },
);

test('a live group link opens the existing join preview only for a valid code', async () => {
  const previous = mockSession;
  const code = 'a'.repeat(43);
  const listeners = jest.mocked(Linking.addEventListener).mockClear();
  const preview = jest
    .spyOn(groupChatJoinApi, 'preview')
    .mockResolvedValue({ groupTitle: '周末小组' });
  const sendURL = (url: string) =>
    act(async () => {
      for (const [event, receive] of listeners.mock.calls) {
        if (event === 'url') receive({ url });
      }
    });
  try {
    mockSession = { ...previous, chatGroupJoinApprovalEnabled: true };
    await renderAppForMessageMenu();
    const navigation = appNavigation(renderer);
    await sendURL(groupJoinQRCodePayload(code) + '?other=1');
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
    expect(preview).not.toHaveBeenCalled();
    await sendURL(groupJoinQRCodePayload(code));
    expect(navigation.getCurrentRoute()?.name).toBe('GroupJoin');
    expect(preview).toHaveBeenCalledWith(code, mockSession.token);
    expect(renderer.root.findByType(ApplicantGroupJoinSheet).props.code).toBe(
      code,
    );
  } finally {
    mockSession = previous;
  }
});

test.each(['PublicProfile', 'GroupJoin'] as const)(
  'a successful iOS scan replaces the scanner with %s and returns directly to the root',
  async destination => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const previousSession = mockSession;
    const scan = jest.mocked(NativeModules.QRCodeScannerModule.scan);
    const code = 'a'.repeat(43);
    const user = { id: 'peer', aiId: 'A12345678901', displayName: 'Peer' };
    const aiPayload = `miaoxun://ai/${user.aiId}`;
    const resolveScanPayload = jest.fn(async () => ({
      user,
      profile: { ...emptyProfile, userId: user.id, nickname: user.displayName },
      relation: { isSelf: false, isFollowing: false, isFriend: false },
    }));
    const preview = jest
      .spyOn(groupChatJoinApi, 'preview')
      .mockResolvedValue({ groupTitle: '周末小组' });
    mockSession = Object.assign({}, previousSession, {
      resolveScanPayload,
      chatGroupJoinApprovalEnabled: true,
    });
    scan.mockClear();
    scan.mockResolvedValueOnce(
      destination === 'GroupJoin' ? groupJoinQRCodePayload(code) : aiPayload,
    );
    try {
      await renderAppForMessageMenu();
      await act(async () =>
        renderer.root.findByType(ThreadListScreen).props.onOpenMessageActions(),
      );
      await act(async () =>
        renderer.root.findByType(MessageActionSheet).props.onScanQRCode(),
      );
      await act(async () => jest.advanceTimersByTime(550));
      const navigation = appNavigation(renderer);
      const routes = () =>
        navigation.getRootState()?.routes.map(route => route.name);
      expect(routes()).toEqual(['Root', 'Scan']);
      expect(scan).not.toHaveBeenCalled();
      const { onTransitionEnd } = renderer.root.findByProps({
        testID: 'stack-screen-Scan',
      }).props;
      await act(async () => onTransitionEnd(false));

      expect(scan).toHaveBeenCalledTimes(1);
      expect(routes()).toEqual(['Root', destination]);
      if (destination === 'GroupJoin') {
        expect(navigation.getCurrentRoute()?.params).toEqual({
          ownerId: mockSession.user.id,
          requestId: expect.any(Number),
          code,
        });
        expect(preview).toHaveBeenCalledWith(code, mockSession.token);
        expect(resolveScanPayload).not.toHaveBeenCalled();
        expect(
          renderer.root.findByType(ApplicantGroupJoinSheet).props.code,
        ).toBe(code);
      } else {
        expect(resolveScanPayload).toHaveBeenCalledWith(aiPayload);
        expect(preview).not.toHaveBeenCalled();
        expect(
          renderer.root.findByType(PublicProfileScreen).props.profile.user,
        ).toEqual(user);
      }

      await act(async () => navigation.goBack());
      expect(routes()).toEqual(['Root']);
    } finally {
      scan.mockReset();
      scan.mockResolvedValue('miaoxun://ai/900202606160001');
      mockSession = previousSession;
    }
  },
);

test('Android starts the native scanner after the menu closes and leaves Root active on cancellation', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const scan = jest.mocked(NativeModules.QRCodeScannerModule.scan);
  scan.mockClear();
  scan.mockRejectedValueOnce({ code: 'scanner_cancelled' });
  await renderAppForMessageMenu();
  try {
    const navigation = appNavigation(renderer);
    const root = navigation.getCurrentRoute();
    await act(async () =>
      renderer.root
        .findByType(ThreadListScreen)
        .props.onOpenMessageActions(93, true),
    );
    const menu = renderer.root.findByType(MessageActionSheet);
    expect(menu.props).toMatchObject({ anchorTop: 93, pullHintVisible: true });
    await act(async () => menu.props.onScanQRCode());
    expect(scan).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(250));
    expect(scan).toHaveBeenCalledTimes(1);
    expect(navigation.getCurrentRoute()?.key).toBe(root?.key);
    expect(renderer.root.findAllByType(MessageActionSheet)).toHaveLength(0);
  } finally {
    scan.mockReset();
    scan.mockResolvedValue('miaoxun://ai/900202606160001');
  }
});

test('changing account while the message menu exits cancels the unlaunched QR scan', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const previousSession = mockSession;
  const scan = jest.mocked(NativeModules.QRCodeScannerModule.scan);
  scan.mockClear();
  await renderAppForMessageMenu();
  try {
    await act(async () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenMessageActions(),
    );
    await act(async () =>
      renderer.root.findByType(MessageActionSheet).props.onScanQRCode(),
    );
    mockSession = {
      ...mockSession,
      token: 'next-token',
      user: { id: 'next-account' },
    };
    await act(async () => renderer.update(<App />));
    await act(async () => jest.advanceTimersByTime(550));
    expect(scan).not.toHaveBeenCalled();
    expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  } finally {
    mockSession = previousSession;
  }
});

test('comic chat exposes read-only history instead of a separate creation form', async () => {
  mockSession = {
    ...mockSession,
    threads: [
      {
        id: 'comic-thread',
        title: '漫画',
        avatarText: '漫',
        agentId: 'comic-diary',
        kind: 'agent',
        pinned: false,
        lastContent: '',
        unreadCount: 0,
        messages: [],
      },
    ],
  } as typeof mockSession;
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  const list = renderer.root.findByType(ThreadListScreen);
  await act(async () => {
    list.props.onOpenThread(mockSession.threads[0]);
  });
  const chat = renderer.root.findByType(ChatScreen);
  expect(chat.props.onOpenComicCreation).toBeUndefined();
  expect(
    renderer.root.findAllByProps({ testID: 'comic-creation-modal' }),
  ).toHaveLength(0);
  const history = renderer.root.findAllByProps({
    accessibilityLabel: '我的漫画',
  })[0];
  await act(async () => {
    history.props.onPress();
  });
  expect(renderer.root.findByType(MyComicsScreen)).toBeDefined();
  await act(async () => renderer.unmount());
});

test.each(['attach', 'cancel', 'fail', 'stale'] as const)(
  'Agent chat camera respects the draft and temp file on %s',
  async outcome => {
    const previous = mockSession;
    const thread: ChatThread = {
      id: 'agent-camera-thread',
      title: '妙讯管家',
      avatarText: '管',
      kind: 'agent',
      agentId: 'miaoxun-butler',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    };
    const photo: stationMediaPicker.PickedStationMedia = {
      chatCameraKey: 'native-capture',
      kind: 'image',
      uri: 'file:///tmp/capture.jpg',
      originalFilename: 'capture.jpg',
      mimeType: 'image/jpeg',
      byteSize: 128,
      width: 16,
      height: 16,
    };
    let finishCapture!: (
      result: stationMediaPicker.PickedStationMedia | null,
    ) => void;
    const camera = jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockReturnValue(new Promise(resolve => (finishCapture = resolve)));
    const release = jest
      .spyOn(stationMediaPicker, 'releaseChatCameraPhoto')
      .mockResolvedValue(undefined);
    const createStationMediaAsset = jest.fn().mockImplementation(async () => {
      if (outcome === 'fail') throw new Error('上传测试失败');
      return {
        id: 'camera-station-asset',
        originalFilename: photo.originalFilename,
      };
    });
    mockSession = {
      ...previous,
      threads: [thread],
      sendMessage: jest.fn(async () => true),
      createStationMediaAsset,
    } as typeof mockSession;
    try {
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      await act(async () =>
        renderer.root.findByType(LaunchAnimation).props.onDismiss(),
      );
      await act(async () =>
        renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
      );
      const chat = () => renderer.root.findByType(ChatScreen);
      const composer = () => chat().findByType(ChatComposer);
      await act(async () => composer().props.onChangeDraft('保留给管家的问题'));
      await act(async () => composer().props.onComposerTool('拍摄'));
      expect(camera).toHaveBeenCalledWith('zh', false);
      expect(createStationMediaAsset).not.toHaveBeenCalled();
      if (outcome === 'stale') await act(async () => chat().props.onBack());
      await act(async () => finishCapture(outcome === 'cancel' ? null : photo));
      const didUpload = outcome === 'attach' || outcome === 'fail';
      expect(createStationMediaAsset).toHaveBeenCalledTimes(didUpload ? 1 : 0);
      if (didUpload) {
        expect(createStationMediaAsset).toHaveBeenCalledWith(
          expect.objectContaining({ localMedia: photo }),
        );
      }
      if (outcome === 'cancel') expect(release).not.toHaveBeenCalled();
      else expect(release).toHaveBeenCalledWith(photo.chatCameraKey);
      expect(mockSession.sendMessage).not.toHaveBeenCalled();
      if (outcome !== 'stale') {
        expect(composer().props.draft).toBe('保留给管家的问题');
        expect(composer().props.contextRefs).toEqual(
          outcome === 'attach'
            ? [
                {
                  kind: 'station-photo',
                  id: 'camera-station-asset',
                  title: photo.originalFilename,
                },
              ]
            : [],
        );
      }
    } finally {
      mockSession = previous;
    }
  },
);

test.each([
  ['album-manager', 'ios'],
  ['miaoxun-butler', 'ios'],
  ['album-manager', 'android'],
] as const)(
  '%s %s back restores the Xun tabs and preserves the draft',
  async (agentId, platform) => {
    jest.replaceProperty(Platform, 'OS', platform);
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');
    const previous = mockSession;
    const activeThread = jest.fn();
    const thread: ChatThread = {
      id: 'agent-back-thread',
      title: '相册对话测试',
      avatarText: '相',
      kind: 'agent',
      agentId,
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    };
    mockSession = {
      ...previous,
      threads: [thread],
      setActiveThreadId: activeThread,
    };
    try {
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      const navigation = appNavigation(renderer);
      await act(async () =>
        renderer.root.findByType(LaunchAnimation).props.onDismiss(),
      );
      const open = () =>
        renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread);
      await act(async () => open());
      const composer = () => renderer.root.findByType(ChatComposer);
      const draft = '保留在同一个对话里的草稿';
      await act(async () => composer().props.onChangeDraft(draft));
      expect(navigation.getCurrentRoute()?.name).toBe(
        agentId === 'album-manager' ? 'Chat' : 'Butler',
      );
      expect(
        renderer.root.findByProps({ testID: 'app-shell' }).props.pointerEvents,
      ).toBe('none');

      await act(async () => {
        if (platform === 'android') {
          expect(
            backHandler.mock.lastCall?.[1]({
              type: 'hardwareBackPress',
              timeStamp: 0,
            }),
          ).toBe(true);
        } else {
          const edge = createGestureController('chat-back-pan');
          const start = { absoluteX: 8, absoluteY: 100 };
          edge.begin(start);
          edge.activate(start);
          edge.end({ absoluteX: 300, absoluteY: 100, velocityX: 1000 });
        }
      });

      expect(navigation.getCurrentRoute()?.name).toBe('Root');
      expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);
      expect(activeThread).toHaveBeenLastCalledWith(null);
      expect(
        renderer.root.findByProps({ testID: 'app-shell' }).props,
      ).toMatchObject({
        pointerEvents: 'auto',
        accessibilityElementsHidden: false,
      });
      expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe(
        'messages',
      );
      await act(async () => open());
      expect(composer().props.draft).toBe(draft);
      await act(async () =>
        renderer.root.findByType(ChatScreen).props.onBack(),
      );
    } finally {
      mockSession = previous;
    }
  },
);

test('a standalone Agent draft stays with its account and outside the contribution view', async () => {
  const previous = mockSession;
  const workspace = agentWorkspace();
  const step = workspace.steps[0];
  const quoted = {
    id: 'assistant-reply-for-draft',
    threadId: 'assistant-thread-for-draft',
    senderType: 'agent' as const,
    senderName: '妙讯管家',
    content: '原回复',
  };
  const thread: ChatThread = {
    id: quoted.threadId,
    title: '妙讯管家',
    avatarText: '管',
    kind: 'agent',
    agentId: step.agentId,
    pinned: false,
    lastContent: '',
    unreadCount: 0,
    messages: [quoted],
  };
  const draft = '只在此普通会话中的文字与素材';
  const reference = {
    kind: 'station-photo' as const,
    id: 'owner-photo',
    title: '选中的照片',
  };
  mockSession = { ...previous, threads: [thread] };
  try {
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    await act(async () =>
      renderer.root.findByType(LaunchAnimation).props.onDismiss(),
    );
    const chat = () => renderer.root.findByType(ChatScreen);
    const composer = () => chat().findByType(ChatComposer);
    const close = () =>
      chat()
        .findAllByProps({ accessibilityLabel: '返回' })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    const open = () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread);
    await act(async () => open());
    await act(async () =>
      chat().props.onPreserveDraftForAccess({
        text: draft,
        references: [reference],
        replyTarget: quoted,
      }),
    );
    await act(async () => close());

    const list = () => renderer.root.findByType(ThreadListScreen);
    await act(async () => list().props.onOpenAgentParticipant(workspace, step));
    expect(chat().props.workspaceContribution?.step.id).toBe(step.id);
    expect(composer().props.draft).toBe('');
    expect(composer().props.contextRefs).toEqual([]);
    await act(async () => composer().props.onChangeDraft('仅此贡献视图'));
    await act(async () => {
      chat().props.onPreserveDraftForAccess({
        text: '不应覆盖普通会话',
        references: [],
      });
      chat().props.onInitialDraftConsumed();
      chat().props.onOpenAgentAccess();
    });
    await act(async () =>
      renderer.root.findByType(BottomBar).props.onSelectTab('messages'),
    );
    await act(async () => open());
    expect(chat().props.workspaceContribution).toBeUndefined();
    expect(composer().props.draft).toBe(draft);
    expect(composer().props.contextRefs).toEqual([reference]);
    expect(composer().props.replyTarget?.id).toBe(quoted.id);

    const standalone = chat();
    await act(async () => open());
    expect(chat()).toBe(standalone);
    await act(async () => list().props.onOpenAgentParticipant(workspace, step));
    expect(chat()).not.toBe(standalone);
    expect(composer().props.draft).toBe('');
    expect(composer().props.contextRefs).toEqual([]);

    await act(async () => close());
    await act(async () => open());
    await act(async () => composer().props.onChangeDraft(draft));
    await act(async () => close());
    mockSession = {
      ...mockSession,
      token: 'second-session',
      user: { id: 'account-2' },
    };
    await act(async () => renderer.update(<App />));
    await act(async () => open());
    expect(composer().props.draft).toBe('');
    expect(composer().props.contextRefs).toEqual([]);
  } finally {
    mockSession = previous;
  }
});

test('opening a conversation from the thread list acknowledges the displayed read position', async () => {
  const previousAppState = AppState.currentState;
  AppState.currentState = 'active';
  const thread = {
    id: 'read-position-thread',
    title: 'Chat',
    kind: 'direct',
    peerUserId: 'peer',
    pinned: false,
    avatarText: 'C',
    lastContent: '',
    unreadCount: 3,
    unreadSequence: 3,
    readSequence: 0,
    messages: [],
  };
  mockSession = { ...mockSession, threads: [thread] } as typeof mockSession;
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  await act(async () =>
    renderer.root.findByType(LaunchAnimation).props.onDismiss(),
  );
  await act(async () =>
    renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
  );
  const chat = renderer.root.findByType(ChatScreen);
  expect(chat.props.thread.id).toBe(thread.id);
  expect(chat.props.receiptActive).toBe(true);
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();
  const observeVisible = (sequence: number) =>
    chat.findByType(FlatList).props.onViewableItemsChanged({
      viewableItems: [
        { item: { kind: 'message', message: { unreadSequence: sequence } } },
      ],
    });
  await act(async () => observeVisible(2));
  expect(mockSession.markThreadRead).toHaveBeenCalledWith(
    thread.id,
    2,
    expect.any(Function),
  );
  mockSession.markThreadRead.mockClear();
  const settings = chat
    .findAllByProps({ accessibilityLabel: '聊天设置' })
    .find(node => typeof node.props.onPress === 'function')!;
  await act(async () => settings.props.onPress());
  const navigation = appNavigation(renderer);
  expect(navigation.getCurrentRoute()?.name).toBe('ThreadSettings');
  await act(async () => observeVisible(3));
  expect(mockSession.markThreadRead).not.toHaveBeenCalled();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.name).toBe('Chat');
  expect(mockSession.markThreadRead).toHaveBeenCalledWith(
    thread.id,
    3,
    expect.any(Function),
  );
  AppState.currentState = previousAppState;
});

test('the live chat defers background and covered messages until its receipt scope resumes', async () => {
  const previousSession = mockSession;
  const previousAppState = AppState.currentState;
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((event, handler) => {
      if (event === 'change') listeners.add(handler);
      return { remove: () => listeners.delete(handler) };
    });
  const changeState = (state: AppStateStatus) => {
    AppState.currentState = state;
    listeners.forEach(handler => handler(state));
  };
  const thread: ChatThread = {
    id: 'suspended-thread',
    title: 'Chat',
    kind: 'direct',
    peerUserId: 'peer',
    pinned: false,
    avatarText: 'C',
    lastContent: '',
    unreadCount: 0,
    unreadSequence: 0,
    readSequence: 0,
    messages: [],
  };
  const markThreadRead = jest.fn();
  mockSession = { ...previousSession, threads: [thread], markThreadRead };
  AppState.currentState = 'active';
  try {
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    await act(async () =>
      renderer.root.findByType(LaunchAnimation).props.onDismiss(),
    );
    await act(async () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
    );
    const chat = renderer.root.findByType(ChatScreen);
    const scope = chat.props.receiptScope;
    expect(scope).toBeTruthy();
    const receive = async (sequence: number) => {
      mockSession = {
        ...mockSession,
        threads: [
          { ...thread, unreadSequence: sequence, unreadCount: sequence },
        ],
      };
      await act(async () => renderer.update(<App />));
      const message = { id: `message-${sequence}`, unreadSequence: sequence };
      await act(async () =>
        chat.findByType(FlatList).props.onViewableItemsChanged({
          viewableItems: [{ item: { kind: 'message', message } }],
        }),
      );
    };
    await act(async () => changeState('background'));
    await receive(1);
    expect(markThreadRead).not.toHaveBeenCalled();
    await act(async () => suspendReceipts(scope));
    try {
      await act(async () => changeState('active'));
      expect(markThreadRead).not.toHaveBeenCalled();
      await receive(2);
      expect(markThreadRead).not.toHaveBeenCalled();
    } finally {
      await act(async () => resumeReceipts(scope));
    }
    expect(markThreadRead).toHaveBeenCalledTimes(1);
    expect(markThreadRead).toHaveBeenCalledWith(
      thread.id,
      2,
      expect.any(Function),
    );
  } finally {
    AppState.currentState = previousAppState;
    mockSession = previousSession;
  }
});

test('authoritative history recovery closes an active conversation omitted by the server', async () => {
  const thread: ChatThread = {
    id: 'removed-on-recovery',
    title: 'Chat',
    kind: 'direct',
    peerUserId: 'peer',
    pinned: false,
    avatarText: 'C',
    lastContent: '',
    unreadCount: 0,
    messages: [],
  };
  mockSession = { ...mockSession, threads: [thread] };
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  await act(async () =>
    renderer.root.findByType(LaunchAnimation).props.onDismiss(),
  );
  await act(async () =>
    renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
  );
  expect(renderer.root.findByType(ChatScreen).props.thread.id).toBe(thread.id);

  mockSession = { ...mockSession, threads: [] };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findByType(ChatScreen).props.thread.id).toBe(thread.id);

  mockSession = { ...mockSession, chatHistoryRecoveryGeneration: 1 };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
});

test('opening an unread mention preserves later unread messages until explicitly returning to the latest chat', async () => {
  const originalSession = mockSession;
  const group: ChatThread = {
    id: 'group-mentions',
    kind: 'group',
    groupId: 'group',
    title: 'Group',
    avatarText: 'G',
    pinned: false,
    lastContent: '',
    unreadCount: 7,
    unreadSequence: 7,
    unreadMentionCount: 2,
    messages: [],
  };
  const markThreadRead = jest.fn(async () => undefined);
  jest.spyOn(groupUnreadMentionApi, 'first').mockResolvedValue({
    historyRevision: 0,
    target: null,
  });
  mockSession = {
    ...originalSession,
    threads: [group],
    chatHistoryPaginationEnabled: true,
    chatGroupUnreadMentionNavigationEnabled: true,
    markThreadRead,
  };
  try {
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    await act(async () =>
      renderer.root.findByType(LaunchAnimation).props.onDismiss(),
    );
    const openMention = () =>
      renderer.root
        .findByType(ThreadListScreen)
        .props.onOpenUnreadMention(group);
    await act(async () => openMention());
    const chat = () => renderer.root.findByType(ChatScreen);
    expect(chat().props.openUnreadMention).toBe(true);
    expect(markThreadRead).not.toHaveBeenCalled();
    const readTarget = chat().props.onUnreadMentionRead;
    await act(async () => readTarget(2));
    expect(markThreadRead).toHaveBeenCalledWith(
      group.id,
      2,
      expect.any(Function),
      {
        requireReceipt: true,
      },
    );
    await act(async () => chat().props.onBack());
    await act(async () => readTarget(3));
    expect(markThreadRead).toHaveBeenCalledTimes(1);

    await act(async () => openMention());
    await act(async () => chat().props.onUnreadMentionReturnToLatest());
    expect(chat().props.openUnreadMention).toBe(false);
    expect(markThreadRead).toHaveBeenCalledTimes(1);
    await act(async () => chat().props.onReadVisibleMessages(7));
    expect(markThreadRead).toHaveBeenLastCalledWith(
      group.id,
      7,
      expect.any(Function),
    );
    expect(markThreadRead).toHaveBeenCalledTimes(2);
  } finally {
    mockSession = originalSession;
  }
});

test('a finished recording survives settings and only discards when explicitly leaving', async () => {
  const previous = mockSession;
  const thread: ChatThread = {
    id: 'voice-draft-chat',
    title: 'Chat',
    kind: 'direct',
    peerUserId: 'peer',
    pinned: false,
    avatarText: 'C',
    lastContent: '',
    unreadCount: 0,
    messages: [],
  };
  mockSession = { ...previous, threads: [thread] };
  jest.spyOn(chatVoiceAudio, 'prepareVoiceRecording').mockResolvedValue(true);
  jest
    .spyOn(chatVoiceAudio, 'startVoiceRecording')
    .mockResolvedValue(undefined);
  jest.spyOn(chatVoiceAudio, 'finishVoiceRecording').mockResolvedValue({
    uri: 'file:///sandbox/voice.m4a',
    durationMs: 1500,
  });
  jest
    .spyOn(chatVoiceAudio, 'cancelVoiceRecording')
    .mockImplementation(() => undefined);
  const release = jest
    .spyOn(chatVoiceAudio, 'releaseVoiceRecording')
    .mockImplementation(() => undefined);
  const confirm = jest
    .spyOn(Alert, 'alert')
    .mockImplementation(() => undefined);
  try {
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    await act(async () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
    );
    const chat = () => renderer.root.findByType(ChatScreen);
    const voice = () => chat().findByType(ChatComposer).props.voiceControls;
    await act(async () => voice().start('accessible'));
    await act(async () => voice().finish());
    expect(voice().status).toBe('ready');
    const press = (label: string) =>
      chat()
        .findAllByProps({ accessibilityLabel: label })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    const navigation = appNavigation(renderer);
    await act(async () => press('聊天设置'));
    expect(navigation.getCurrentRoute()?.name).toBe('ThreadSettings');
    await act(async () => navigation.goBack());
    expect(navigation.getCurrentRoute()?.name).toBe('Chat');
    expect(voice().status).toBe('ready');
    expect(release).not.toHaveBeenCalled();

    await act(async () => navigation.goBack());
    expect(navigation.getCurrentRoute()?.name).toBe('Chat');
    expect(confirm).toHaveBeenCalledWith(
      '丢弃未发语音？',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: '继续编辑' })]),
      expect.objectContaining({ onDismiss: expect.any(Function) }),
    );
    expect(voice().status).toBe('ready');
    expect(release).not.toHaveBeenCalled();

    await act(async () => press('返回'));
    expect(confirm).toHaveBeenLastCalledWith(
      '丢弃未发语音？',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: '继续编辑' })]),
      expect.objectContaining({ onDismiss: expect.any(Function) }),
    );
    expect(voice().status).toBe('ready');
    expect(release).not.toHaveBeenCalled();
    await act(async () =>
      confirm.mock.lastCall?.[2]
        ?.find(button => button.style === 'destructive')
        ?.onPress?.(),
    );
    expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    mockSession = previous;
  }
});

test('chat safe area moves with the sliding screen and leaves the retained bottom bar anchored', async () => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const originalSession = mockSession;
  const thread: ChatThread = {
    id: 'safe-area-thread',
    title: 'Chat',
    kind: 'direct',
    pinned: false,
    avatarText: 'C',
    lastContent: '',
    unreadCount: 0,
    messages: [],
  };
  mockBottomInset = 34;
  mockTopInset = 54;
  mockSession = { ...originalSession, threads: [thread] };
  try {
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    const bottomArea = () =>
      renderer.root.findByProps({ testID: 'app-bottom-safe-area' });
    const bottomBar = () => renderer.root.findByType(BottomBar);
    const root = bottomArea();
    const bar = bottomBar();
    expect(root.props.edges).toEqual([]);

    await act(async () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
    );
    const nativeScene = renderer.root.findByProps({
      testID: 'stack-screen-Chat',
    });
    expect(nativeScene.props.screenOptions).toMatchObject({
      presentation: 'transparentModal',
      animation: 'none',
      gestureEnabled: false,
    });
    const chat = nativeScene.findByType(ChatScreen);
    const slidingSurface = chat
      .findAllByProps({ testID: 'chat-swipe-surface' })
      .find(node => node.props.jestAnimatedStyle)!;
    const swipeTransform = () =>
      floorAnimatedStyle(chat, 'chat-swipe-surface').transform;
    expect(swipeTransform()).toEqual([{ translateX: 0 }]);
    expect(StyleSheet.flatten(slidingSurface.props.style).paddingTop).toBe(54);
    const bottomInset = slidingSurface.findByProps({
      testID: 'chat-bottom-safe-area',
    });
    expect(bottomInset.props.style.height).toBe(34);
    expect(bottomArea()).toBe(root);
    expect(bottomArea().props.edges).toEqual([]);
    expect(bottomBar()).toBe(bar);

    const edge = createGestureController('chat-back-pan');
    const touch = (absoluteX: number) => ({
      absoluteX,
      absoluteY: 100,
      numberOfPointers: 1,
      velocityX: 0,
    });
    await act(async () => {
      edge.begin(touch(8));
      edge.activate(touch(8));
      edge.update(touch(88));
      jest.advanceTimersByTime(17);
    });
    expect(swipeTransform()).toEqual([{ translateX: 80 }]);
    expect(bottomBar()).toBe(bar);
    await act(async () => {
      edge.cancel();
      jest.advanceTimersByTime(300);
    });
    expect(swipeTransform()).toEqual([{ translateX: 0 }]);
    await act(async () => chat.props.onBack());
    expect(renderer.root.findAllByType(ChatScreen)).toHaveLength(0);
    expect(bottomArea()).toBe(root);
    expect(bottomArea().props.edges).toEqual([]);
    expect(bottomBar()).toBe(bar);
  } finally {
    mockSession = originalSession;
  }
});

test('closing ordinary chat restores its draft only in the same conversation and session', async () => {
  const originalSession = mockSession;
  const first = {
    id: 'draft-first',
    title: 'First chat',
    kind: 'direct',
    pinned: false,
    avatarText: 'F',
    lastContent: '',
    unreadCount: 0,
    messages: [],
  };
  const second = { ...first, id: 'draft-second', title: 'Second chat' };
  const open = (thread: typeof first) =>
    act(async () =>
      renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
    );
  const input = () =>
    renderer.root
      .findByType(ChatScreen)
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === '消息输入框')!;
  const close = () =>
    act(async () => {
      const back = renderer.root
        .findByType(ChatScreen)
        .findAllByProps({ accessibilityLabel: '返回' })
        .find(node => typeof node.props.onPress === 'function');
      back?.props.onPress();
    });

  try {
    mockSession = {
      ...originalSession,
      threads: [first, second],
    } as typeof mockSession;
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    await open(first);
    await act(async () => input().props.onChangeText('未发送消息'));
    await close();
    await open(second);
    expect(input().props.value).toBe('');
    await close();
    await open(first);
    expect(input().props.value).toBe('未发送消息');
    await close();
    mockSession = {
      ...mockSession,
      user: { id: 'different-account' },
      token: 'different-session',
    };
    await act(async () => renderer.update(<App />));
    await open(first);
    expect(input().props.value).toBe('');
  } finally {
    mockSession = originalSession;
  }
});

test('three root tabs retain the station, keep navigation under voice menus, and reset across accounts', async () => {
  jest.useFakeTimers();
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  // A cold start lands on 讯; 妙 is one tap away.
  expect(renderer.root.findByType(ThreadListScreen)).toBeTruthy();
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'app-top-safe-area' }).props.style,
    ).backgroundColor,
  ).toBe('#f4f6f9');
  expect(
    renderer.root.findByProps({
      accessibilityLabel: '搜索对话、任务或Agent',
    }),
  ).toBeTruthy();
  expect(
    renderer.root.findAllByProps({
      accessibilityLabel: '应用通知，0条未读',
    }),
  ).toHaveLength(0);
  const xunVoiceDock = renderer.root
    .findAllByType(VoiceShortcutDock)
    .find(node => node.props.tone === 'xun');
  expect(xunVoiceDock).toBeTruthy();
  expect(
    renderer.root.findByProps({ testID: 'app-bottom-safe-area' }).props.edges,
  ).toEqual([]);
  expect(
    renderer.root.findAllByProps({
      accessibilityLabel: '下拉进入二楼，你的个人空间',
    }),
  ).toHaveLength(0);
  act(() => xunVoiceDock?.props.onExpandedChange(true));
  expect(
    renderer.root.findByType(ThreadListScreen).props.messageActionsOpen,
  ).toBe(true);
  expect(
    renderer.root.findAllByProps({
      accessibilityLabel: '下拉进入二楼，你的个人空间',
    }),
  ).toHaveLength(0);
  expect(renderer.root.findAllByType(BottomBar)).toHaveLength(1);
  expect(
    StyleSheet.flatten(
      renderer.root.findByType(BottomBar).findByType(View).props.style,
    ),
  ).toMatchObject({ height: 89, minHeight: 89 });
  expect(
    renderer.root.findByProps({ testID: 'app-bottom-safe-area' }).props.edges,
  ).toEqual([]);
  act(() => xunVoiceDock?.props.onExpandedChange(false));
  const xunTabLabels = renderer.root
    .findByType(ThreadListScreen)
    .findAllByType(Text)
    .filter(
      node => node.props.children === '对话' || node.props.children === '任务',
    );
  expect(xunTabLabels).toHaveLength(2);
  expect(StyleSheet.flatten(xunTabLabels[0].props.style)).toMatchObject({
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  });
  expect(StyleSheet.flatten(xunTabLabels[1].props.style)).toMatchObject({
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
  });
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  expect(renderer.root.findByType(MiaoTaskFeed)).toBeTruthy();
  expect(
    renderer.root.findByProps({ testID: 'stack-screen-Root' }).props
      .screenOptions.statusBarStyle,
  ).toBe('dark');
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'app-top-safe-area' }).props.style,
    ).backgroundColor,
  ).toBe(semanticColors.light.surface);
  const labels = renderer.root
    .findByType(BottomBar)
    .findAllByType(Text)
    .map(node => node.props.children);
  expect(labels).toEqual(['妙', '讯', '我']);
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('station'));
  expect(mockSession.refreshBootstrap).toHaveBeenCalledWith(
    'unit-test-token',
    false,
  );
  mockSession.refreshBootstrap.mockClear();
  act(() =>
    renderer.root
      .findByProps({ testID: 'retained-station-screen' })
      .props.onSelectStationTab('agents'),
  );
  expect(mockSession.refreshBootstrap).toHaveBeenCalledWith(
    'unit-test-token',
    false,
  );
  expect(
    renderer.root.findByProps({ testID: 'stack-screen-Root' }).props
      .screenOptions.statusBarStyle,
  ).toBe('light');
  expect(
    renderer.root.findByProps({ testID: 'retained-station-screen' }).props
      .active,
  ).toBe(true);
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('messages'));
  expect(
    renderer.root.findByProps({ testID: 'retained-station-screen' }).props
      .active,
  ).toBe(false);
  const retainedThreadList = renderer.root.findByType(ThreadListScreen);
  const retainedConversationScroll = retainedThreadList.findByType(ScrollView);
  const retainedMessagePalette = retainedThreadList.props.palette;
  const retainedBottomBar = renderer.root.findByType(BottomBar);
  act(() =>
    renderer.root.findByType(ThreadListScreen).props.onOpenSecondFloor(),
  );
  expect(renderer.root.findByType(SecondFloorScreen)).toBeTruthy();
  // The exit animation must reveal the existing conversation list and tab bar,
  // rather than an empty shell followed by newly mounted rows.
  expect(renderer.root.findByType(ThreadListScreen)).toBe(retainedThreadList);
  expect(
    renderer.root.findByType(ThreadListScreen).findByType(ScrollView),
  ).toBe(retainedConversationScroll);
  expect(renderer.root.findByType(ThreadListScreen).props.active).toBe(false);
  expect(renderer.root.findByType(BottomBar)).toBe(retainedBottomBar);
  expect(
    renderer.root.findByProps({ testID: 'messages-underlay' }).props,
  ).toMatchObject({
    pointerEvents: 'none',
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props
      .pointerEvents,
  ).toBe('box-none');
  expect(retainedBottomBar.props.isFloating).toBe(true);
  act(() =>
    renderer.root
      .findByType(SecondFloorScreen)
      .props.onNavigationBusyChange(true),
  );
  act(() => retainedBottomBar.props.onSelectTab('station'));
  expect(retainedBottomBar.props.selectedTab).toBe('messages');
  act(() =>
    renderer.root
      .findByType(SecondFloorScreen)
      .props.onNavigationBusyChange(false),
  );
  expect(
    renderer.root.findByProps({ testID: 'app-bottom-safe-area' }).props.edges,
  ).toEqual([]);
  expect(renderer.root.findByType(ThreadListScreen).props.palette).toBe(
    retainedMessagePalette,
  );
  for (const testID of ['app-top-safe-area', 'app-bottom-safe-area']) {
    expect(
      StyleSheet.flatten(renderer.root.findByProps({ testID }).props.style)
        .backgroundColor,
    ).toBe('#f3f6f9');
  }
  act(() => retainedBottomBar.props.onSelectTab('messages'));
  expect(retainedBottomBar.props.isFloating).toBe(false);
  expect(
    renderer.root.findByType(ThreadListScreen).findByType(ScrollView),
  ).toBe(retainedConversationScroll);
  expect(renderer.root.findByType(ThreadListScreen).props.active).toBe(true);
  expect(
    renderer.root.findByProps({ testID: 'messages-underlay' }).props
      .pointerEvents,
  ).toBe('auto');
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'app-top-safe-area' }).props.style,
    ).backgroundColor,
  ).toBe('#f4f6f9');
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'app-bottom-safe-area' }).props.style,
    ).backgroundColor,
  ).toBe('#ffffff');
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe(
    'messages',
  );
  act(() =>
    renderer.root.findByType(ThreadListScreen).props.onOpenSecondFloor(),
  );
  const navigation = appNavigation(renderer);
  const previousRootKey = navigation.getCurrentRoute()?.key;
  await act(async () =>
    renderer.root.findByType(SecondFloorScreen).props.onOpenSettings(),
  );
  expect(navigation.getCurrentRoute()?.name).toBe('Settings');
  mockSession = { ...mockSession, user: { id: 'account-2' } };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findAllByType(SecondFloorScreen)).toHaveLength(0);
  expect(navigation.getRootState()?.routes.map(route => route.name)).toEqual([
    'Root',
  ]);
  expect(navigation.getCurrentRoute()?.key).not.toBe(previousRootKey);
  // A different account starts fresh on 讯, the same page a cold start opens.
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe(
    'messages',
  );
});

test('refreshes the session catalog when the app returns to the foreground', async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((event, handler) => {
      if (event === 'change') listeners.add(handler);
      return { remove: () => listeners.delete(handler) };
    });
  AppState.currentState = 'active';
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });

  mockSession.refreshBootstrap.mockClear();
  act(() => listeners.forEach(handler => handler('background')));
  act(() => listeners.forEach(handler => handler('active')));

  expect(mockSession.refreshBootstrap).toHaveBeenCalledWith(
    'unit-test-token',
    false,
  );
});

test('pull-down opens only from the top, and short or horizontal gestures preserve the conversation list', async () => {
  jest.useFakeTimers();
  const open = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(
      <AIAssistProvider routeKey="unit-test" onAskButler={jest.fn()}>
        <ThreadListScreen
          palette={palettes.light}
          language="zh"
          threadList={mockThreadList([])}
          agents={[]}
          notices={[]}
          unreadNoticeCount={0}
          selectedMessageTab="chat"
          renderUserAvatar={() => <View />}
          onOpenThread={jest.fn()}
          onOpenMessageActions={jest.fn()}
          onOpenSearch={jest.fn()}
          onSelectMessageTab={jest.fn()}
          onMarkNotificationRead={jest.fn()}
          onAcceptFriendRequest={jest.fn()}
          onRejectFriendRequest={jest.fn()}
          onOpenSecondFloor={open}
        />
      </AIAssistProvider>,
    );
  });
  const haptic = NativeModules.MiaoxunHapticsModule.trigger as jest.Mock;
  haptic.mockClear();
  const harness = secondFloorGestureHarness();
  const [, offset] = jest.mocked(useScrollOffset).mock.lastCall!;
  const scroll = (y: number) => {
    offset!.value = y;
  };
  const beginPull = async () => {
    const pull = harness.prepare(floorGestureIds.entry, 0, 0);
    await act(async () => {
      pull.begin();
      pull.move(0, 20);
      jest.runAllTicks();
    });
    expect(pull.wasActivated()).toBe(true);
    return pull;
  };
  const wrongAxis = harness.prepare(floorGestureIds.entry, 0, 0);
  await act(async () => {
    wrongAxis.begin();
    wrongAxis.move(100, 15);
    wrongAxis.move(0, 130);
    wrongAxis.release(0, 175);
  });
  expect(wrongAxis.wasActivated()).toBe(false);

  for (const distance of [45, 96]) {
    const short = await beginPull();
    await act(async () => {
      short.release(0, distance);
      jest.runAllTicks();
    });
    expect(open).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
  }
  expect(
    renderer.root
      .findAllByType(Text)
      .some(node => String(node.props.children).includes('下拉进入二楼')),
  ).toBe(false);

  const reverseBeforeRelease = await beginPull();
  await act(async () => {
    reverseBeforeRelease.move(0, 175);
    jest.runAllTicks();
  });
  expect(
    renderer.root
      .findAllByType(Text)
      .some(node => node.props.children === '松开进入二楼'),
  ).toBe(true);
  await act(async () => {
    reverseBeforeRelease.release(0, 167);
    jest.runAllTicks();
  });
  expect(open).not.toHaveBeenCalled();
  expect(haptic).not.toHaveBeenCalled();

  const movedAwayFromTop = await beginPull();
  await act(async () => {
    scroll(4);
    movedAwayFromTop.release(0, 175);
    jest.runAllTicks();
  });
  expect(open).not.toHaveBeenCalled();
  expect(haptic).not.toHaveBeenCalled();

  const notAtTop = harness.prepare(floorGestureIds.entry, 0, 0);
  await act(async () => {
    scroll(240);
    notAtTop.begin();
    scroll(0);
    notAtTop.move(0, 175);
    notAtTop.release(0, 175);
  });
  expect(notAtTop.wasActivated()).toBe(false);
  const valid = await beginPull();
  await act(async () => {
    valid.release(0, 168);
    jest.runAllTimers();
    jest.runAllTicks();
  });
  expect(open).toHaveBeenCalledTimes(1);
  expect(haptic.mock.calls).toEqual([['hover']]);
});

test('retained conversation surface clears an interrupted pull when leaving and returning', async () => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const open = jest.fn();
  const screen = (active: boolean) => (
    <AIAssistProvider routeKey="unit-test" onAskButler={jest.fn()}>
      <ThreadListScreen
        active={active}
        palette={palettes.light}
        language="zh"
        threadList={mockThreadList([])}
        agents={[]}
        notices={[]}
        unreadNoticeCount={0}
        selectedMessageTab="chat"
        renderUserAvatar={() => <View />}
        onOpenThread={jest.fn()}
        onOpenMessageActions={jest.fn()}
        onOpenSearch={jest.fn()}
        onSelectMessageTab={jest.fn()}
        onMarkNotificationRead={jest.fn()}
        onAcceptFriendRequest={jest.fn()}
        onRejectFriendRequest={jest.fn()}
        onOpenSecondFloor={open}
      />
    </AIAssistProvider>
  );
  await act(async () => {
    renderer = TestRenderer.create(screen(true));
  });
  const translationY = () => {
    const [_, move] = floorAnimatedStyle(
      renderer.root,
      'messages-pull-translation',
    ).transform!;
    return (move as { translateY: number }).translateY;
  };
  const harness = secondFloorGestureHarness();
  const beginPull = async () => {
    const pull = harness.prepare(floorGestureIds.entry, 100, 100);
    await act(async () => {
      pull.begin();
      pull.move(100, 120);
      pull.move(100, 280);
      jest.advanceTimersByTime(17);
    });
    return pull;
  };
  const pull = await beginPull();
  expect(pull.wasActivated()).toBe(true);
  expect(translationY()).toBeGreaterThan(0);
  await act(async () => {
    pull.release(100, 280);
    jest.runAllTicks();
  });
  expect(open).not.toHaveBeenCalled();
  // Release has started the entrance animation, so another pull is ignored.
  const whileOpening = await beginPull();
  expect(whileOpening.wasActivated()).toBe(false);
  await act(async () => renderer.update(screen(false)));
  await act(async () => jest.runAllTimers());
  expect(translationY()).toBe(0);
  expect(open).not.toHaveBeenCalled();
  await act(async () => renderer.update(screen(true)));
  await act(async () => jest.advanceTimersByTime(17));
  expect(translationY()).toBe(0);
  const next = await beginPull();
  expect(next.wasActivated()).toBe(true);
  await act(async () => {
    next.release(100, 280);
    jest.runAllTimers();
    jest.runAllTicks();
  });
  expect(open).toHaveBeenCalledTimes(1);
});

test('a held pull shows the real floor and enables its controls only after release', async () => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() =>
    renderer.root.findByProps({ testID: 'app-shell' }).props.onLayout({
      nativeEvent: { layout: { width: 390, height: 740 } },
    }),
  );
  const harness = secondFloorGestureHarness();
  const beginPull = async () => {
    const pull = harness.prepare(floorGestureIds.entry, 100, 200);
    await act(async () => {
      pull.begin();
      pull.move(100, 380);
      jest.runAllTicks();
    });
    await act(async () => jest.advanceTimersByTime(17));
    expect(pull.wasActivated()).toBe(true);
    return pull;
  };
  const pull = await beginPull();
  const floor = () => renderer.root.findByType(SecondFloorScreen);
  const layer = () =>
    renderer.root.findByProps({ testID: 'second-floor-layer' });
  const viewport = floorAnimatedStyle(
    renderer.root,
    'second-floor-entrance-clip',
  );
  expect(StyleSheet.flatten(layer().props.style).overflow).toBe('hidden');
  expect(viewport.transform).toEqual([{ translateY: -650 }]);
  expect(floor().props.active).toBe(false);
  expect(layer().props.pointerEvents).toBe('none');
  expect(layer().props.accessibilityElementsHidden).toBe(true);
  expect(
    renderer.root.findAllByProps({ testID: 'floor-landing-scroll' }).length,
  ).toBeGreaterThan(0);
  expect(
    renderer.root.findByProps({ testID: 'messages-underlay' }).props
      .pointerEvents,
  ).toBe('auto');
  await act(async () => {
    pull.release(100, 335);
    jest.runAllTimers();
    jest.runAllTicks();
  });
  expect(renderer.root.findAllByType(SecondFloorScreen)).toHaveLength(0);

  const commit = await beginPull();
  const held = floor();
  await act(async () => {
    commit.release(100, 380);
    jest.runAllTicks();
  });
  expect(floor()).toBe(held);
  expect(floor().props.active).toBe(false);
  await act(async () => jest.runAllTimers());
  expect(floor()).toBe(held);
  expect(floor().props.active).toBe(true);
  expect(layer().props.pointerEvents).toBe('auto');
  expect(layer().props.accessibilityElementsHidden).toBe(false);
  expect(
    renderer.root.findByProps({ testID: 'messages-underlay' }).props
      .pointerEvents,
  ).toBe('none');
});

test('voice keeps the retained navigation anchored and drafts are isolated by account', async () => {
  jest.useFakeTimers();
  const backSubscriptions = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation(() => ({ remove: jest.fn() }));
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  const dock = () => renderer.root.findByType(VoiceShortcutDock);
  // The navigation surface is fixed by the V15 shell; a tab switch must not
  // re-measure it and move the floating assistant dock.
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props.onLayout,
  ).toBeUndefined();
  // The app opens on 讯; switch to 妙 first so the offsets below compare the
  // two tones rather than 讯 against itself.
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  const miaoOffset = dock().props.bottomOffset;
  expect(miaoOffset).toBe(191);
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('messages'));
  const xunOffset = dock().props.bottomOffset;
  expect(xunOffset).toBe(miaoOffset);
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  expect(dock().props.bottomOffset).toBe(miaoOffset);
  act(() => dock().props.onExpandedChange(true));
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'app-shell' }).props.style,
    ).backgroundColor,
  ).toBe(semanticColors.light.surface);
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props
      .pointerEvents,
  ).toBeUndefined();
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props
      .accessibilityElementsHidden,
  ).toBeUndefined();
  expect(renderer.root.findByType(BottomBar)).toBeTruthy();
  expect(dock().props.bottomOffset).toBe(miaoOffset);
  await act(async () => dock().props.onCompose());
  expect(renderer.root.findByType(MiaoTaskFeed).props.active).toBe(false);
  expect(dock().props.active).toBe(false);
  expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
  expect(
    renderer.root.findByProps({ testID: 'app-shell' }).props
      .accessibilityElementsHidden,
  ).toBe(true);
  act(() =>
    renderer.root
      .findByType(AIRequestComposer)
      .props.onChangeDraft('修改后的本地草稿'),
  );
  const backHandler = backSubscriptions.mock.lastCall![1];
  act(() => {
    expect(backHandler({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
  });
  expect(renderer.root.findAllByType(AIRequestComposer)).toHaveLength(0);
  expect(
    renderer.root.findByProps({ testID: 'app-shell' }).props
      .accessibilityElementsHidden,
  ).toBe(false);
  await act(async () => dock().props.onCompose());
  expect(renderer.root.findByType(AIRequestComposer).props.draft).toBe(
    '修改后的本地草稿',
  );
  mockSession = {
    ...mockSession,
    user: { id: 'account-new' },
    token: 'new-token',
  };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findAllByType(AIRequestComposer)).toHaveLength(0);
  // The new account starts on 讯, whose dock composes into a butler thread
  // rather than the request composer; the draft claim is about 妙's dock.
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  await act(async () => dock().props.onCompose());
  expect(renderer.root.findByType(AIRequestComposer).props.draft).toBe('');
});

test('sending Miao voice to Butler clears the parent-owned long-press state', async () => {
  jest.useFakeTimers();
  mockSession = {
    ...mockSession,
    threads: [
      {
        id: 'butler-thread',
        title: '妙讯管家',
        avatarText: '妙',
        agentId: 'miaoxun-butler',
        kind: 'agent',
        pinned: false,
        lastContent: '',
        unreadCount: 0,
        messages: [],
      },
    ],
  };
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  const dock = () => renderer.root.findByType(VoiceShortcutDock);
  act(() => dock().props.onExpandedChange(true));
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props
      .pointerEvents,
  ).toBeUndefined();

  // Invoke the same callback the dock uses after releasing on 妙管家. The
  // child may be retained for one render while the composer route opens, so
  // the App must clear its own expansion state as the route changes.
  await act(async () =>
    dock().props.onSubmitButlerVoice(
      '请检查明天的安排',
      undefined,
      new AbortController().signal,
    ),
  );
  expect(renderer.root.findByType(MiaoTaskFeed).props.voiceMenuExpanded).toBe(
    false,
  );
  expect(
    renderer.root.findByProps({ testID: 'root-navigation' }).props
      .pointerEvents,
  ).toBeUndefined();
});

test.each([
  ['ios', 'header'],
  ['ios', 'system'],
  ['android', 'header'],
  ['android', 'system'],
] as const)(
  'closing a workspace on %s by %s refreshes outcomes and resumes the covered station only after leaving',
  async (platform, exit) => {
    jest.replaceProperty(Platform, 'OS', platform);
    jest.useFakeTimers();
    const w = agentWorkspace();
    jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(w);
    mockSession.refreshStationContent.mockClear();
    await act(async () => {
      renderer = TestRenderer.create(<App />);
    });
    act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
    const station = () =>
      renderer.root.findByProps({ testID: 'retained-station-screen' });
    // A task's workspace covers the retained station; the station no longer
    // opens workspaces itself now that outcomes live in the second floor.
    await act(async () =>
      renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(w),
    );
    const navigation = appNavigation(renderer);
    expect(navigation.getCurrentRoute()?.name).toBe('Task');
    act(() => renderer.root.findByType(BottomBar).props.onSelectTab('station'));
    expect(station().props.active).toBe(false);
    await act(async () => {
      if (exit === 'header')
        renderer.root.findByType(AgentWorkspaceScreen).props.onClose();
      else navigation.goBack();
    });
    expect(mockSession.refreshStationContent).toHaveBeenCalledTimes(1);
    expect(station().props.active).toBe(true);
    expect(renderer.root.findAllByType(AgentWorkspaceScreen)).toHaveLength(0);
    expect(navigation.getCurrentRoute()?.name).toBe('Root');
  },
);

test.each([
  ['android', 'Chat', 'album-manager'],
  ['android', 'Butler', 'miaoxun-butler'],
  ['ios', 'Chat', 'album-manager'],
  ['ios', 'Butler', 'miaoxun-butler'],
] as const)(
  '%s returns from the task above %s and preserves that conversation draft',
  async (platform, route, agentId) => {
    jest.replaceProperty(Platform, 'OS', platform);
    const workspace = agentWorkspace();
    jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(workspace);
    const previous = mockSession;
    const thread: ChatThread = {
      id: 'workspace-source-thread',
      title: '任务来源对话',
      avatarText: '源',
      kind: 'agent',
      agentId,
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    };
    mockSession = { ...previous, threads: [thread] };
    try {
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      await act(async () =>
        renderer.root.findByType(LaunchAnimation).props.onDismiss(),
      );
      const navigation = appNavigation(renderer);
      await act(async () =>
        renderer.root.findByType(ThreadListScreen).props.onOpenThread(thread),
      );
      const source = navigation.getCurrentRoute();
      expect(source?.name).toBe(route);
      const composer = () => renderer.root.findByType(ChatComposer);
      await act(async () => composer().props.onChangeDraft('原会话草稿'));
      await act(async () =>
        renderer.root.findByType(ChatScreen).props.onOpenWorkspace(workspace),
      );
      const task = navigation.getCurrentRoute();
      expect(task?.name).toBe('Task');
      expect(navigation.getRootState()?.routes.at(-2)?.key).toBe(source?.key);
      expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
      expect(renderer.root.findByType(AIAssistProvider).props.scene.page).toBe(
        route === 'Chat' ? 'messages.chat' : 'messages.butler',
      );
      if (platform === 'android') {
        const escapeOwner = jest.mocked(
          NativeModules.MiaoxunOverlayKeys.setEscapeOwner,
        ).mock.lastCall?.[0];
        expect(escapeOwner).toEqual(expect.any(String));
        await act(async () =>
          DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner),
        );
      } else {
        await act(async () => navigation.goBack());
      }
      expect(navigation.getCurrentRoute()?.key).toBe(source?.key);
      expect(composer().props.draft).toBe('原会话草稿');

      await act(async () =>
        renderer.root.findByType(ChatScreen).props.onOpenWorkspace(workspace),
      );
      const reopenedTask = navigation.getCurrentRoute();
      await act(async () =>
        renderer.root
          .findByType(AgentWorkspaceScreen)
          .props.onNewTask(workspace),
      );
      expect(navigation.getCurrentRoute()?.key).toBe(reopenedTask?.key);
      expect(renderer.root.findByType(AIRequestComposer).props.draft).toContain(
        workspace.goal,
      );
      mockSession = {
        ...previous,
        token: 'replacement-token',
        user: { id: 'replacement-account' },
      };
      await act(async () => renderer.update(<App />));
      expect(navigation.getRootState()?.routes.map(item => item.name)).toEqual([
        'Root',
      ]);
      expect(renderer.root.findAllByType(AIRequestComposer)).toHaveLength(0);
    } finally {
      mockSession = previous;
    }
  },
);

test.each(['android', 'ios'] as const)(
  '%s opens the original Agent chat from a task above the root, leaving no task in the back stack',
  async platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    const previous = mockSession;
    const thread: ChatThread = {
      id: 'original-agent-thread',
      title: '相册 Agent',
      avatarText: '相',
      kind: 'agent',
      agentId: 'album-manager',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    };
    const workspace = agentWorkspace({
      executionMode: 'direct',
      origin: {
        kind: 'agent_conversation',
        threadId: thread.id,
        inputMessageId: 'origin-message',
        agentId: 'album-manager',
        agentVersion: '0.3.2',
        capability: 'media.select',
      },
    });
    mockSession = { ...previous, threads: [thread] };
    jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(workspace);
    try {
      await act(async () => {
        renderer = TestRenderer.create(<App />);
      });
      await act(async () =>
        renderer.root.findByType(LaunchAnimation).props.onDismiss(),
      );
      await act(async () =>
        renderer.root.findByType(BottomBar).props.onSelectTab('agents'),
      );
      await act(async () =>
        renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(workspace),
      );
      const navigation = appNavigation(renderer);
      expect(navigation.getCurrentRoute()?.name).toBe('Task');
      await act(async () =>
        renderer.root
          .findByType(AgentWorkspaceScreen)
          .props.onNewTask(workspace),
      );
      expect(navigation.getRootState()?.routes.map(item => item.name)).toEqual([
        'Root',
        'Chat',
      ]);
      expect(renderer.root.findByType(ChatComposer).props.draft).toContain(
        workspace.goal,
      );
    } finally {
      mockSession = previous;
    }
  },
);

test('workspace recovery opens existing agent management or an editable draft with all requirements and references', async () => {
  jest.useFakeTimers();
  const w = agentWorkspace({
    followups: ['只选横图', '不要修改原素材'],
    contextRefs: [
      {
        kind: 'station-album',
        id: 'album-1',
        version: 'a'.repeat(64),
        title: '已选相册',
      },
      {
        kind: 'station-diary',
        id: 'diary-1',
        version: 'b'.repeat(64),
        title: '已选日记',
      },
    ],
  });
  jest.spyOn(agentWorkspaceApi, 'get').mockResolvedValue(w);
  const create = jest.spyOn(agentWorkspaceApi, 'create');
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  await act(async () =>
    renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(w),
  );
  act(() =>
    renderer.root.findByType(AgentWorkspaceScreen).props.onManageAgents(),
  );
  expect(renderer.root.findByType(BottomBar).props.selectedTab).toBe('station');
  expect(
    renderer.root.findByProps({ testID: 'retained-station-screen' }).props
      .selectedStationTab,
  ).toBe('agents');
  expect(renderer.root.findAllByType(AgentWorkspaceScreen)).toHaveLength(0);
  act(() => renderer.root.findByType(BottomBar).props.onSelectTab('agents'));
  await act(async () =>
    renderer.root.findByType(MiaoTaskFeed).props.onOpenWorkspace(w),
  );
  await act(async () =>
    renderer.root.findByType(AgentWorkspaceScreen).props.onNewTask(w),
  );
  const composer = () => renderer.root.findByType(AIRequestComposer);
  expect(composer().props.draft).toContain(w.goal);
  w.followups.forEach(text => expect(composer().props.draft).toContain(text));
  expect(composer().props.references).toEqual(w.contextRefs);
  expect(composer().props.scene.page).toBe('miao.workspace');
  expect(composer().props.references).toEqual(w.contextRefs);
  expect(
    renderer.root.findByType(WorkspaceSubmissionRecovery).props.request,
  ).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
  act(() => composer().props.onRemoveReference(0));
  expect(composer().props.references).toEqual([w.contextRefs[1]]);
  mockSession = {
    ...mockSession,
    user: { id: 'different-owner' },
    token: 'different-token',
  };
  await act(async () => renderer.update(<App />));
  expect(renderer.root.findAllByType(AIRequestComposer)).toHaveLength(0);
  expect(create).not.toHaveBeenCalled();
});
