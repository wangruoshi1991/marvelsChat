import React from 'react';
import { AppState, AppStateStatus, View } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { AlbumAssistantResults } from '../src/features/messages/AlbumAssistantResults';
import { ChatMessageText } from '../src/features/messages/ChatMessageText';
import { WorkspaceMessageAction } from '../src/features/messages/WorkspaceMessageAction';
import { mergeMessages } from '../src/features/session/sessionMappers';
import { useMessageActions } from '../src/features/session/useMessageActions';
import { apiClient } from '../src/services/apiClient';
import type { MessageDTO } from '../src/models/api';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';

jest.mock('../src/features/messages/AlbumAssistantResults', () => ({
  AlbumAssistantResults: () => null,
}));
jest.mock('../src/features/messages/useWorkspaceContributions', () => ({
  useWorkspaceContributions: () => ({
    contributions: [],
    historyLoaded: true,
    unavailableReasons: {
      authorization: 0,
      source: 0,
      version: 0,
      unavailable: 0,
    },
  }),
}));
jest.mock('../src/features/assist/AIAssistProvider', () => {
  const dismiss = jest.fn();
  return { useAIAssist: () => ({ isActive: false, dismiss }) };
});
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: jest.fn(() => true),
}));
jest.mock('../src/features/ai/useAITasks', () => ({
  useAITasks: () => ({
    tasks: [],
    error: '',
    decisionError: '',
    pendingTaskId: null,
    refresh: jest.fn(async () => undefined),
  }),
}));
jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const albumThread = {
  id: 'album-thread',
  title: '相册管理',
  kind: 'agent',
  agentId: 'album-manager',
  avatarText: '相',
  pinned: false,
  lastContent: '',
  unreadCount: 0,
  messages: [],
} satisfies ChatThread;

const albumRef = {
  kind: 'station-album' as const,
  id: '11111111-1111-4111-8111-111111111111',
  title: '旧册',
};

const pending: ChatMessage = {
  id: 'album-reply',
  threadId: albumThread.id,
  senderType: 'agent',
  senderName: '相册管理',
  content: '正在查找素材…',
  metadata: { albumAssistant: { outcome: 'pending' } },
  createdAt: '2026-11-30T10:00:00.000Z',
};
const found: ChatMessage = {
  ...pending,
  content: '找到符合条件的素材。',
  metadata: { albumAssistant: { outcome: 'found' } },
};
const noMatch: ChatMessage = {
  ...pending,
  content: '没有找到匹配的素材。',
  metadata: { albumAssistant: { outcome: 'empty' } },
};
const error: ChatMessage = {
  ...pending,
  content: '相册检索暂不可用。',
  metadata: { albumAssistant: { outcome: 'error' } },
};
const historicalWorkspace: ChatMessage = {
  ...pending,
  id: 'old-album-reply',
  content: '已创建任务。',
  metadata: {
    agentWorkspace: { id: '22222222-2222-4222-8222-222222222222' },
    agentDispatch: { version: 1, kind: 'workspace' },
  },
  createdAt: '2026-11-29T10:00:00.000Z',
};

let renderer: ReactTestRenderer;
const originalAppState = AppState.currentState;
const composer = () => renderer.root.findByType(ChatComposer);

async function mountChat(
  extra: Partial<React.ComponentProps<typeof ChatScreen>> = {},
) {
  const props = {
    token: 'owner-token',
    currentUserId: 'owner',
    currentUserName: 'A',
    palette: palettes.light,
    language: 'zh' as const,
    thread: albumThread,
    agents: [],
    agentGrantedScopes: ['album:read'],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend: jest.fn(async () => true),
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
    onOpenWorkspace: jest.fn(),
    onPrepareComposerTool: jest.fn(async () => null),
    ...extra,
  };
  await act(async () => {
    renderer = create(<ChatScreen {...props} />);
  });
  return props;
}

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  jest.restoreAllMocks();
  AppState.currentState = originalAppState;
  jest.useRealTimers();
});

test('describing a photo sends the search without opening or requiring an album picker', async () => {
  const props = await mountChat();
  expect(
    renderer.root.findAllByProps({ testID: 'chat-album-scope-action' }),
  ).toHaveLength(0);
  expect(composer().props.contextRefs).toEqual([]);
  await act(async () => composer().props.onChangeDraft('蓝天下骑自行车的人'));
  await act(async () => composer().props.onSend());
  expect(props.onSend).toHaveBeenCalledTimes(1);
  expect(jest.mocked(props.onSend).mock.calls[0].slice(0, 4)).toEqual([
    '蓝天下骑自行车的人',
    undefined,
    null,
    [],
  ]);
  expect(props.onPrepareComposerTool).not.toHaveBeenCalled();
});

test('a restored album reference can still be removed and the normal upload entry works', async () => {
  const props = await mountChat({ initialContextRefs: [albumRef] });
  expect(composer().props.contextRefs).toEqual([albumRef]);
  await act(async () => composer().props.onRemoveContextReference(0));
  expect(composer().props.contextRefs).toEqual([]);
  await act(async () => composer().props.onComposerTool('相册'));
  expect(props.onPrepareComposerTool).toHaveBeenCalledWith(
    '相册',
    expect.objectContaining({ agentId: 'album-manager' }),
  );
});

test('the same reply updates inline and historical workspace cards remain available', async () => {
  const props = await mountChat({
    thread: { ...albumThread, messages: [historicalWorkspace, pending] },
  });
  const messageText = () =>
    renderer.root
      .findAllByType(ChatMessageText)
      .find(node => node.props.testID === 'chat-message-content-album-reply')
      ?.props.children;
  expect(messageText()).toBe(pending.content);
  expect(renderer.root.findAllByType(AlbumAssistantResults)).toHaveLength(0);
  expect(renderer.root.findAllByType(WorkspaceMessageAction)).toHaveLength(1);

  for (const reply of [noMatch, error, found]) {
    await act(async () =>
      renderer.update(
        <ChatScreen
          {...props}
          thread={{ ...albumThread, messages: [historicalWorkspace, reply] }}
        />,
      ),
    );
    expect(messageText()).toBe(reply.content);
    expect(renderer.root.findAllByType(WorkspaceMessageAction)).toHaveLength(1);
    const results = renderer.root.findAllByType(AlbumAssistantResults);
    expect(results).toHaveLength(reply === found ? 1 : 0);
    if (reply === found) expect(results[0].props.messageId).toBe(reply.id);
  }
});

test('refreshes only the visible foreground conversation while a search is pending', async () => {
  jest.useFakeTimers();
  AppState.currentState = 'active';
  const subscribers = new Set<(state: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event, listener) => {
      subscribers.add(listener);
      return { remove: () => subscribers.delete(listener) };
    });
  const refresh = jest.fn(async () => {});
  const props = await mountChat({
    thread: { ...albumThread, messages: [pending] },
    onRefreshThread: refresh,
  });
  await act(async () => jest.advanceTimersByTime(3000));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () =>
    renderer.update(<ChatScreen {...props} receiptActive={false} />),
  );
  await act(async () => jest.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => {
    for (const subscriber of subscribers) subscriber('background');
  });
  await act(async () => renderer.update(<ChatScreen {...props} />));
  await act(async () => jest.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => {
    for (const subscriber of subscribers) subscriber('active');
  });
  await act(async () => jest.advanceTimersByTime(3000));
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () =>
    renderer.update(
      <ChatScreen {...props} thread={{ ...albumThread, messages: [found] }} />,
    ),
  );
  await act(async () => jest.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('abandoned credentials cannot start or apply a late pending status refresh', async () => {
  let resolve!: (messages: MessageDTO[]) => void;
  const response = new Promise<MessageDTO[]>(done => {
    resolve = done;
  });
  const request = jest.spyOn(apiClient, 'messages').mockReturnValue(response);
  const apply = jest.fn();
  let refresh!: ReturnType<typeof useMessageActions>['refreshThreadMessages'];
  function Session({ token }: { token: string }) {
    refresh = useMessageActions({
      token,
      threads: [{ ...albumThread, messages: [pending] }],
      makeButlerContext: jest.fn(),
      setThreads: apply,
      setErrorMessage: jest.fn(),
    }).refreshThreadMessages;
    return null;
  }
  await act(async () => {
    renderer = create(<Session token="owner" />);
  });
  const oldRefresh = refresh;
  const activeRequest = oldRefresh(albumThread.id);
  expect(request).toHaveBeenCalledWith(albumThread.id, 'owner');
  await act(async () => renderer.update(<Session token="another-account" />));
  await oldRefresh(albumThread.id);
  expect(request).toHaveBeenCalledTimes(1);
  resolve([found]);
  await activeRequest;
  expect(apply).not.toHaveBeenCalled();
});

test.each([found, noMatch, error])(
  'a late pending snapshot does not overwrite a terminal reply ($metadata.albumAssistant.outcome)',
  reply => {
    expect(mergeMessages([pending], [reply])).toEqual([reply]);
    expect(mergeMessages([reply], [pending])).toEqual([reply]);
    const recalled = {
      ...pending,
      metadata: undefined,
      recalledAt: pending.createdAt,
    };
    expect(mergeMessages([reply], [recalled])).toEqual([recalled]);
  },
);
