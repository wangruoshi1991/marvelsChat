import React from 'react';
import { View } from 'react-native';
import type { PanGesture } from 'react-native-gesture-handler';
import { getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import Renderer, { act } from 'react-test-renderer';
import { floorGestureIds } from '../__fixtures__/secondFloorDrag';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import type { ChatThread } from '../src/features/session';
import type { AgentDTO } from '../src/models/api';
import { buildApiUrl } from '../src/services/api/http';
import {
  threadListNative,
  type NativeThreadListEvent,
} from '../src/services/native/threadList';
import { ThemeProvider } from '../src/shared/theme/ThemeProvider';
import { paletteForScheme, semanticColors } from '../src/shared/theme/tokens';

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));
jest.mock('../src/services/native/MiaoxunThreadListNativeComponent', () => ({
  __esModule: true,
  default: require('react-native').View,
}));
jest.mock('../src/services/native/threadList', () => ({
  threadListNative: {
    enabled: true,
    subscribe: jest.fn(),
    reset: jest.fn(),
    update: jest.fn(),
    focus: jest.fn(),
  },
}));

const native = jest.mocked(threadListNative);
const palette = paletteForScheme('xunV3', 'light');
const unsubscribe = jest.fn();
const open = jest.fn();
const manage = jest.fn(async () => undefined);
const thread: ChatThread = {
  id: 'same-id',
  title: '会话一',
  kind: 'direct',
  avatarText: '一',
  avatarConfig: { seed: 'not-for-native' },
  peerUserId: 'peer',
  lastContent: '预览',
  pinned: false,
  unreadCount: 105,
  messages: [],
};
const first = mockThreadList([thread]);
const replacement = { ...thread, title: '新账号' };
const second = mockThreadList([replacement]);
let tree: Renderer.ReactTestRenderer;

function screen(source = first, active = true, language: 'zh' | 'en' = 'zh') {
  return (
    <ThreadListScreen
      threadList={source}
      token={source === first ? 'session-a' : 'session-b'}
      active={active}
      palette={palette}
      language={language}
      agents={[]}
      notices={[]}
      unreadNoticeCount={0}
      selectedMessageTab="chat"
      renderUserAvatar={() => <View />}
      onOpenThread={open}
      onOpenSecondFloor={jest.fn()}
      onManageConversation={manage}
      onOpenMessageActions={jest.fn()}
      onOpenSearch={jest.fn()}
      onSelectMessageTab={jest.fn()}
      onMarkNotificationRead={jest.fn()}
      onAcceptFriendRequest={jest.fn()}
      onRejectFriendRequest={jest.fn()}
    />
  );
}

function host() {
  const { instanceId, onReady } = tree.root.find(
    node => node.type === View && !!node.props.instanceId,
  ).props;
  return {
    instanceId,
    ready: () => onReady({ nativeEvent: { instanceId } }),
    receive: native.subscribe.mock.calls.at(-1)![0],
  };
}

function event(action: string, requestId: number): NativeThreadListEvent {
  const [scope, { version }] = native.update.mock.calls.at(-1)!;
  return { scope, version, requestId, id: thread.id, action };
}

function deferManagement() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const pending = new Promise<undefined>((done, fail) => {
    resolve = () => done(undefined);
    reject = fail;
  });
  manage.mockReturnValueOnce(pending);
  return { resolve, reject };
}

function canPullToSecondFloor() {
  return (getByGestureTestId(floorGestureIds.entry) as PanGesture).config
    .enabled;
}

beforeEach(async () => {
  jest.clearAllMocks();
  native.subscribe.mockReturnValue(unsubscribe);
  await act(async () => {
    tree = Renderer.create(screen());
  });
});

afterEach(async () => {
  await act(async () => tree.unmount());
});

test('waits for Fabric and sends only the latest display snapshot', async () => {
  await act(async () => tree.update(screen(first, false)));
  expect(native.update).not.toHaveBeenCalled();
  const list = host();
  list.ready();
  expect(native.update).toHaveBeenCalledTimes(1);
  const [scope, snapshot] = native.update.mock.calls[0];
  expect(scope).toBe(list.instanceId);
  expect(snapshot.active).toBe(false);
  expect(snapshot.theme.scheme).toBe('xunV3');
  expect(
    Object.values(snapshot.theme).every(value => typeof value === 'string'),
  ).toBe(true);
  expect(snapshot.rows[0]).toMatchObject({
    stableId: 'same-id',
    title: '会话一',
    preview: '预览',
    unread: 105,
  });
  expect(JSON.stringify([scope, snapshot])).not.toMatch(
    /session-a|not-for-native|peerUserId|messages|avatarConfig|identity/,
  );
  expect(
    Object.values(snapshot.rows[0]).some(value => typeof value === 'function'),
  ).toBe(false);
  list.receive(event('openThread', 1));
  expect(open).not.toHaveBeenCalled();
});

test('switches the Swift theme on the mounted list when appearance changes', async () => {
  const themed = (appearance: 'light' | 'dark') => (
    <ThemeProvider scheme="xunV3" appearance={appearance}>
      {screen()}
    </ThemeProvider>
  );
  await act(async () => tree.update(themed('light')));
  const list = host();
  list.ready();
  const [, light] = native.update.mock.calls.at(-1)!;
  expect(light.theme).toStrictEqual({
    scheme: 'xunV3',
    ...semanticColors.light,
  });

  await act(async () => tree.update(themed('dark')));
  const [scope, dark] = native.update.mock.calls.at(-1)!;
  expect(scope).toBe(list.instanceId);
  expect(dark.version).toBeGreaterThan(light.version);
  expect(dark.theme).toStrictEqual({ scheme: 'xunV3', ...semanticColors.dark });
  expect(dark.theme.surface).not.toBe(light.theme.surface);
});

test('retiring an account rejects delayed events even when the new account has the same thread ID', async () => {
  const old = host();
  old.ready();
  const queued = event('openThread', 1);
  await act(async () => tree.update(screen(second)));
  expect(native.reset).toHaveBeenCalledWith(old.instanceId);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  const current = host();
  expect(current.instanceId).not.toBe(old.instanceId);
  old.ready();
  expect(native.update).toHaveBeenCalledTimes(1);
  current.ready();
  old.receive(queued);
  current.receive(queued);
  expect(open).not.toHaveBeenCalled();
  const valid = event('openThread', 1);
  await act(async () => {
    current.receive(valid);
    current.receive(valid);
  });
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith(replacement);
});

test('rejects replayed request IDs and distinct duplicate taps until a new snapshot', async () => {
  const list = host();
  list.ready();
  const tap = event('openThread', 1);
  await act(async () => {
    list.receive(tap);
    list.receive(tap);
    list.receive({ ...tap, requestId: 2 });
  });
  expect(open).toHaveBeenCalledTimes(1);

  await act(async () => tree.update(screen(first, false)));
  await act(async () => tree.update(screen()));
  await act(async () => list.receive(event('openThread', 2)));
  expect(open).toHaveBeenCalledTimes(1);
  await act(async () => list.receive(event('openThread', 3)));
  expect(open).toHaveBeenCalledTimes(2);
});

test.each(['markRead', 'markUnread'])(
  '%s stays in flight across focus changes and can be retried after failure',
  async action => {
    const row = action === 'markRead' ? thread : { ...thread, unreadCount: 0 };
    const source = mockThreadList([row]);
    await act(async () => tree.update(screen(source)));
    const list = host();
    list.ready();
    const pending = deferManagement();
    await act(async () => {
      list.receive(event(action, 1));
      list.receive(event(action, 2));
    });
    expect(manage).toHaveBeenCalledWith(row, 'unread');

    // Refocusing resets the screen's busy flag while the write is still pending.
    await act(async () => tree.update(screen(source, false)));
    await act(async () => tree.update(screen(source)));
    await act(async () => list.receive(event(action, 3)));
    expect(manage).toHaveBeenCalledTimes(1);
    await act(async () => pending.reject(new Error('write failed')));
    await act(async () => list.receive(event(action, 4)));
    expect(manage).toHaveBeenCalledTimes(2);
  },
);

test('switching accounts isolates navigation and pending reads for identical IDs', async () => {
  const old = host();
  old.ready();
  const previous = deferManagement();
  await act(async () => {
    old.receive(event('openThread', 1));
    old.receive(event('markRead', 2));
  });
  await act(async () => tree.update(screen(second)));
  const current = host();
  current.ready();
  const pending = deferManagement();
  await act(async () => {
    current.receive(event('openThread', 1));
    current.receive(event('markRead', 2));
  });
  expect(open).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenLastCalledWith(replacement);
  expect(manage).toHaveBeenCalledTimes(2);
  expect(manage).toHaveBeenLastCalledWith(replacement, 'unread');

  await act(async () => previous.resolve());
  await act(async () => tree.update(screen(second, false)));
  await act(async () => tree.update(screen(second)));
  await act(async () => current.receive(event('markRead', 3)));
  expect(manage).toHaveBeenCalledTimes(2);
  await act(async () => pending.resolve());
});

test('replacing the Fabric host starts a new counter and fences off old actions', async () => {
  const list = host();
  list.ready();
  list.receive(event('awayFromTop', 20));
  const delayed = event('openThread', 21);
  await act(async () => list.ready());
  const current = event('openThread', 1);
  expect(current.version).toBeGreaterThan(delayed.version);
  list.receive(delayed);
  await act(async () => list.receive({ ...delayed, action: 'swipeOpened' }));
  expect(canPullToSecondFloor()).toBe(true);
  expect(open).not.toHaveBeenCalled();
  await act(async () => list.receive(current));
  expect(open).toHaveBeenCalledTimes(1);
});

test('same-host swipe transitions survive a newer list snapshot while queued taps expire', async () => {
  const list = host();
  list.ready();
  const opened = event('swipeOpened', 1);
  const tap = event('openThread', 2);
  const closed = event('swipeClosed', 3);
  await act(async () => tree.update(screen(first, true, 'en')));
  expect(event('openThread', 4).version).toBeGreaterThan(opened.version);
  expect(canPullToSecondFloor()).toBe(true);
  await act(async () => list.receive(opened));
  expect(canPullToSecondFloor()).toBe(false);
  await act(async () => list.receive(tap));
  expect(open).not.toHaveBeenCalled();
  await act(async () => list.receive(closed));
  expect(canPullToSecondFloor()).toBe(true);
  await act(async () => list.receive(opened));
  expect(canPullToSecondFloor()).toBe(true);
});

test.each([
  { action: 'markUnread', changed: { unreadCount: 1 } },
  { action: 'markUnread', changed: { manualUnread: true } },
  { action: 'pinThread', changed: { pinned: true } },
])(
  'drops $action if sync flipped the toggle before the UI committed',
  async ({ action, changed }) => {
    const displayed = { ...thread, unreadCount: 0 };
    const threads = [displayed];
    await act(async () => tree.update(screen(mockThreadList(threads))));
    const list = host();
    list.ready();
    const queued = event(action, 1);
    // Publish the new query value without delivering its render notification yet.
    threads[0] = { ...displayed, ...changed };
    await act(async () => list.receive(queued));
    expect(manage).not.toHaveBeenCalled();
  },
);

test('bridges a validated image URL with credentials only on the owning snapshot', async () => {
  const assetId = 'c222a222-2222-4222-8222-222222222222';
  const sha256 = 'a'.repeat(64);
  const path = `/api/agent-avatar-assets/${assetId}/${sha256}.webp`;
  const source = mockThreadList([
    { ...thread, kind: 'agent', agentId: 'helper' },
  ]);
  const agent: AgentDTO = {
    key: 'helper',
    name: '助手',
    category: 'test',
    version: '1',
    status: 'active',
    description: '',
    capabilities: [],
    permissions: [],
    identity: {
      avatarKind: 'agent-image',
      mark: '助',
      shape: 'circle',
      colors: {
        background: '#123456',
        foreground: '#ffffff',
        accent: '#abcdef',
      },
      avatar: {
        assetId,
        url: path,
        sha256,
        mimeType: 'image/webp',
        width: 512,
        height: 512,
      },
    },
  };
  await act(async () =>
    tree.update(React.cloneElement(screen(source), { agents: [agent] })),
  );
  const list = host();
  list.ready();
  const [, snapshot] = native.update.mock.calls.at(-1)!;
  expect(snapshot.rows[0].avatarUrl).toBe(buildApiUrl(path));
  expect(snapshot.authToken).toBe('session-b');
  expect(JSON.stringify([snapshot.rows, snapshot.theme])).not.toContain(
    'session-b',
  );

  await act(async () => tree.update(screen()));
  expect(native.reset).toHaveBeenCalledWith(list.instanceId);
  host().ready();
  const [, next] = native.update.mock.calls.at(-1)!;
  expect(next.authToken).toBeUndefined();
  expect(next.rows[0].avatarUrl).toBeUndefined();
});

test('reset on unmount blocks late ready signals, snapshots and actions', async () => {
  const list = host();
  list.ready();
  const queued = event('openThread', 1);
  native.update.mockClear();
  await act(async () => tree.update(<></>));
  expect(native.reset).toHaveBeenCalledWith(list.instanceId);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  list.ready();
  list.receive(queued);
  expect(native.update).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});

test('rejects stale versions, unknown rows and reversed read intent before dispatching a management action', async () => {
  const list = host();
  list.ready();
  const stale = event('pinThread', 1);
  await act(async () => tree.update(screen(first, false)));
  await act(async () => tree.update(screen()));
  expect(event('pinThread', 2).version).toBeGreaterThan(stale.version);
  list.receive(stale);
  list.receive({ ...event('pinThread', 2), id: 'missing' });
  list.receive(event('markUnread', 3));
  expect(manage).not.toHaveBeenCalled();
  await act(async () => list.receive(event('markRead', 4)));
  expect(manage).toHaveBeenCalledTimes(1);
  expect(manage).toHaveBeenCalledWith(thread, 'unread');
});
