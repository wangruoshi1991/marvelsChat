import React from 'react';
import { View } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { AlbumScopePickerSheet } from '../src/features/messages/AlbumScopePickerSheet';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import type { ChatThread } from '../src/features/session/sessionTypes';
import { stationContentApi } from '../src/services/api/stationContentApi';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/stationContentApi', () => ({
  stationContentApi: { listOwnedAlbums: jest.fn() },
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

const firstAlbum = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'owner',
  title: '第一册',
  visibility: 'private' as const,
  createdAt: '2026-11-25T00:00:00Z',
};
const secondAlbum = {
  ...firstAlbum,
  id: '22222222-2222-4222-8222-222222222222',
  title: '第二册',
};
const firstRef = {
  kind: 'station-album' as const,
  id: firstAlbum.id,
  title: firstAlbum.title,
};
const secondRef = {
  kind: 'station-album' as const,
  id: secondAlbum.id,
  title: secondAlbum.title,
};
const list = jest.mocked(stationContentApi.listOwnedAlbums);
let renderer: ReactTestRenderer;
const composer = () => renderer.root.findByType(ChatComposer);
const control = (testID: string) =>
  renderer.root.findAllByProps({ testID }).find(item => item.props.onPress)!;
const press = async (testID: string) => {
  await act(async () => control(testID).props.onPress());
};

async function mountChat(agentId = 'album-manager', extra = {}) {
  const props = {
    token: 'owner-token',
    currentUserId: 'owner',
    currentUserName: 'A',
    palette: palettes.light,
    language: 'zh' as const,
    thread: {
      id: 'agent-chat',
      title: '相册管理 Agent',
      kind: 'agent',
      agentId,
      avatarText: '相',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    } satisfies ChatThread,
    agents: [],
    agentGrantedScopes: ['album:read'],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend: jest.fn(async () => true),
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
    onPrepareComposerTool: jest.fn(async () => null),
    ...extra,
  };
  await act(async () => {
    renderer = create(<ChatScreen {...props} />);
  });
  return props;
}

beforeEach(() => {
  list
    .mockReset()
    .mockResolvedValue({ albums: [firstAlbum, secondAlbum], nextCursor: null });
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});

test('specialist album chat selects one owned album and submits only that reference with the direct message', async () => {
  const props = await mountChat();
  expect(composer().props.contextRefs).toEqual([]);
  await press('chat-album-scope-action');
  expect(list).toHaveBeenCalledWith('owner-token', 'owner', null);
  expect(control('album-scope-confirm').props.disabled).toBe(true);
  await press(`album-scope-item-${firstAlbum.id}`);
  await press(`album-scope-item-${secondAlbum.id}`);
  await press('album-scope-confirm');
  expect(composer().props.contextRefs).toEqual([secondRef]);
  expect(props.onSend).not.toHaveBeenCalled();
  expect(props.onPrepareComposerTool).not.toHaveBeenCalled();
  await act(async () => composer().props.onChangeDraft('蓝天下骑自行车的人'));
  await act(async () => composer().props.onSend());
  expect(props.onSend.mock.calls[0]).toEqual([
    '蓝天下骑自行车的人',
    undefined,
    null,
    [secondRef],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test('cancel retains the selected album and explicit removal releases the scope without changing upload behavior', async () => {
  const props = await mountChat();
  await press('chat-album-scope-action');
  await press(`album-scope-item-${firstAlbum.id}`);
  await press('album-scope-confirm');
  await press('chat-album-scope-action');
  await press(`album-scope-item-${secondAlbum.id}`);
  await press('album-scope-cancel');
  expect(composer().props.contextRefs).toEqual([firstRef]);
  await act(async () => composer().props.onComposerTool('相册'));
  expect(props.onPrepareComposerTool).not.toHaveBeenCalled();
  expect(props.onActionError).toHaveBeenCalledWith(
    expect.stringContaining('先移除相册引用'),
  );
  await act(async () => composer().props.onRemoveContextReference(0));
  expect(composer().props.contextRefs).toEqual([]);
  await act(async () => composer().props.onComposerTool('相册'));
  expect(props.onPrepareComposerTool).toHaveBeenCalledWith(
    '相册',
    expect.objectContaining({ agentId: 'album-manager' }),
  );
});

test.each([false, true])(
  'selecting a new scope while clarifying starts a fresh request (previous scope: %s)',
  async hadScope => {
    const versionedRef = { ...firstRef, version: 'a'.repeat(64) };
    const original = hadScope ? [versionedRef] : [];
    const props = await mountChat('album-manager', {
      agents: [
        {
          key: 'album-manager',
          name: '相册管理 Agent',
          version: '1.0.0',
          category: 'specialist',
          description: '',
          capabilities: [],
          permissions: ['album:read'],
          identity: null,
          status: 'ready',
        },
      ],
      thread: {
        id: 'agent-chat',
        title: '相册管理 Agent',
        kind: 'agent',
        agentId: 'album-manager',
        avatarText: '相',
        pinned: false,
        lastContent: '',
        unreadCount: 0,
        messages: [
          {
            id: 'clarification',
            threadId: 'agent-chat',
            senderType: 'agent',
            senderName: '相册管理 Agent',
            content: '要找什么？',
            metadata: {
              agentDispatch: { version: 1, kind: 'clarify' },
              agentClarification: {
                agentVersion: '1.0.0',
                contextRefs: original,
                source: { currentPage: 'messages.agent' },
              },
            },
          },
        ],
      },
    });
    expect(composer().props.contextRefs).toEqual(original);
    if (hadScope) {
      await press('chat-album-scope-action');
      await press('album-scope-confirm');
      expect(composer().props.contextRefs).toEqual(original);
    }
    await press('chat-album-scope-action');
    await press(`album-scope-item-${secondAlbum.id}`);
    await press('album-scope-confirm');
    expect(composer().props.contextRefs).toEqual([secondRef]);
    expect(
      renderer.root.findAllByProps({ testID: 'chat-context-reset-notice' })
        .length,
    ).toBeGreaterThan(0);
    await act(async () =>
      composer().props.onChangeDraft('查找第二册的骑行照片'),
    );
    await act(async () => composer().props.onSend());
    const sent = props.onSend.mock.calls[0] as unknown[];
    expect(sent[3]).toEqual([secondRef]);
    expect(sent[5]).toBeUndefined();
    expect(sent[7]).toBe(true);
  },
);

test('a late confirmation after cancelling cannot change scope or start a search', async () => {
  const props = await mountChat();
  await press('chat-album-scope-action');
  const picker = renderer.root.findByType(AlbumScopePickerSheet).props;
  await act(async () => {
    composer().props.onChangeDraft('保持范围不变');
    composer().props.onSend();
    composer().props.onComposerTool('相册');
  });
  expect(props.onSend).not.toHaveBeenCalled();
  expect(props.onPrepareComposerTool).not.toHaveBeenCalled();
  await press('album-scope-cancel');
  await press('chat-album-scope-action');
  await act(async () => picker.onSelect(firstAlbum));
  expect(composer().props.contextRefs).toEqual([]);
  expect(renderer.root.findByType(AlbumScopePickerSheet)).toBeDefined();
  expect(props.onSend).not.toHaveBeenCalled();
});

test('only the album specialist exposes the direct scope picker', async () => {
  await mountChat('miaoxun-butler');
  expect(
    renderer.root.findAllByProps({ testID: 'chat-album-scope-action' }),
  ).toHaveLength(0);
  expect(list).not.toHaveBeenCalled();
});

test('picker gives explicit error, retry, empty and pagination states while confirmation requires a real selected album', async () => {
  list
    .mockReset()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ albums: [], nextCursor: null });
  const selected = jest.fn();
  const props = {
    token: 'owner-token',
    userId: 'owner',
    palette: palettes.light,
    language: 'zh' as const,
    onClose: jest.fn(),
    onSelect: selected,
  };
  await act(async () => {
    renderer = create(<AlbumScopePickerSheet {...props} />);
  });
  expect(control('album-scope-confirm').props.disabled).toBe(true);
  expect(JSON.stringify(renderer.toJSON())).toContain('无法加载相册');
  await press('album-scope-retry');
  expect(JSON.stringify(renderer.toJSON())).toContain('还没有相册');
  expect(control('album-scope-confirm').props.disabled).toBe(true);
  await act(async () => renderer.unmount());

  list
    .mockReset()
    .mockResolvedValueOnce({ albums: [firstAlbum], nextCursor: firstAlbum.id })
    .mockResolvedValueOnce({ albums: [secondAlbum], nextCursor: null });
  await act(async () => {
    renderer = create(<AlbumScopePickerSheet {...props} />);
  });
  await press('album-scope-more');
  expect(list).toHaveBeenLastCalledWith('owner-token', 'owner', firstAlbum.id);
  await press(`album-scope-item-${secondAlbum.id}`);
  await press('album-scope-confirm');
  expect(selected).toHaveBeenCalledWith(secondAlbum);
});
