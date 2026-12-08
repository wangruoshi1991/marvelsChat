import React from 'react';
import {
  AccessibilityInfo,
  AppState,
  AppStateStatus,
  BackHandler,
  DeviceEventEmitter,
  Image,
  NativeModules,
  Platform,
  View,
} from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { AlbumAssistantResults } from '../src/features/messages/AlbumAssistantResults';
import { ChatMessageText } from '../src/features/messages/ChatMessageText';
import { WorkspaceMessageAction } from '../src/features/messages/WorkspaceMessageAction';
import { mergeMessages } from '../src/features/session/sessionMappers';
import { useMessageActions } from '../src/features/session/useMessageActions';
import { apiClient } from '../src/services/apiClient';
import type { MessageDTO } from '../src/models/api';
import { AlbumPhotoPickerSheet } from '../src/features/messages/AlbumPhotoPickerSheet';
import { AlbumScopePickerSheet } from '../src/features/messages/AlbumScopePickerSheet';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { albumChangeApi } from '../src/services/api/albumChangeApi';
import { stationContentApi } from '../src/services/api/stationContentApi';
import {
  clearAIContractSession,
  setAIContractSession,
} from '../src/services/aiContract';
import type { PendingAlbumChange } from '../src/models/albumChangePreview';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
} from '../src/shared/overlay/OverlayHost';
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
const control = (testID: string) =>
  renderer.root
    .findAllByProps({ testID })
    .find(node => typeof node.props.onPress === 'function')!;
const press = (testID: string) =>
  act(async () => control(testID).props.onPress());

function androidBack() {
  jest.replaceProperty(Platform, 'OS', 'android');
  const subscribers = new Set<
    Parameters<typeof BackHandler.addEventListener>[1]
  >();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, listener) => {
      subscribers.add(listener);
      return { remove: () => subscribers.delete(listener) };
    });
  return (expected = true) =>
    act(async () => {
      const handled = [...subscribers]
        .reverse()
        .some(listener =>
          listener({ type: 'hardwareBackPress', timeStamp: 0 }),
        );
      expect(handled).toBe(expected);
    });
}

function chat(props: React.ComponentProps<typeof ChatScreen>) {
  return (
    <OverlayProvider
      scope={`${props.token}:${props.currentUserId}:${props.thread.id}`}
    >
      <OverlayContent>
        <ChatScreen {...props} />
      </OverlayContent>
      <OverlayHost />
    </OverlayProvider>
  );
}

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
    renderer = create(chat(props));
  });
  return props;
}

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  jest.restoreAllMocks();
  AppState.currentState = originalAppState;
  jest.useRealTimers();
  clearAIContractSession();
});

test('an authenticated album reply renders the exact rename preview and refreshes Station after confirmation', async () => {
  setAIContractSession('owner-token', { albumChanges: 1 });
  AppState.currentState = 'active';
  const preview: PendingAlbumChange = {
    id: '11111111-1111-4111-8111-111111111111',
    threadId: albumThread.id,
    outputMessageId: pending.id,
    version: 1,
    revision: 1,
    snapshotHash: 'd'.repeat(64),
    kind: 'rename',
    snapshot: {
      albumId: albumRef.id,
      oldTitle: '旧册',
      newTitle: '新册',
      visibility: 'friends',
    },
    result: null,
    expiresAt: '2027-01-01T00:00:00Z',
    allowedActions: ['confirm', 'reject'],
    status: 'pending',
  };
  const get = jest.spyOn(albumChangeApi, 'get').mockResolvedValue(preview);
  const decide = jest.spyOn(albumChangeApi, 'decide').mockResolvedValue({
    ...preview,
    revision: 2,
    status: 'confirmed',
    allowedActions: [],
    snapshot: null,
    result: { albumId: albumRef.id },
  });
  const onAlbumChangeApplied = jest.fn();
  await mountChat({
    onAlbumChangeApplied,
    thread: {
      ...albumThread,
      messages: [
        {
          ...pending,
          content: '请确认改名。',
          metadata: { albumChangePreview: { version: 1, id: preview.id } },
        },
      ],
    },
  });
  const hasText = (text: string) =>
    renderer.root.findAll(
      node =>
        Array.isArray(node.props.children) &&
        node.props.children.join('') === text,
    ).length > 0;
  expect(get).toHaveBeenCalledWith('owner-token', preview.id);
  expect(hasText('原名称：旧册')).toBe(true);
  expect(hasText('新名称：新册')).toBe(true);
  expect(hasText('可见性：好友可见')).toBe(true);
  expect(decide).not.toHaveBeenCalled();
  const confirmPress = renderer.root
    .findAllByProps({ testID: 'album-rename-confirm' })
    .find(node => typeof node.props.onPress === 'function')!;
  await act(async () => {
    confirmPress.props.onPress();
    confirmPress.props.onPress();
  });
  expect(decide).toHaveBeenCalledTimes(1);
  expect(decide).toHaveBeenCalledWith('owner-token', preview, 'confirm');
  expect(onAlbumChangeApplied).toHaveBeenCalledTimes(1);
  expect(
    renderer.root.findAllByProps({ testID: 'album-rename-confirm' }),
  ).toHaveLength(0);
});

test('describing a photo sends the search without opening or requiring an album picker', async () => {
  const props = await mountChat();
  expect(composer().props.onSelectStationAlbum).toBeUndefined();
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

test('selecting a specific Station album disambiguates the rename without sending until the user submits', async () => {
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  const item = {
    id: albumRef.id,
    userId: 'owner',
    title: albumRef.title,
    visibility: 'private' as const,
    createdAt: '2026-11-22T10:00:00.000Z',
  };
  const pages = jest
    .spyOn(stationContentApi, 'listOwnedAlbums')
    .mockResolvedValue({
      albums: [
        item,
        {
          ...item,
          id: '22222222-2222-4222-8222-222222222222',
          visibility: 'friends',
        },
      ],
      nextCursor: null,
    });
  const props = await mountChat();
  await act(async () => composer().props.onSelectStationAlbum());
  expect(pages).toHaveBeenCalledWith('owner-token', 'owner', null);
  await press(`album-scope-item-${item.id}`);
  await press('album-scope-confirm');
  expect(composer().props.contextRefs).toEqual([albumRef]);
  expect(props.onSend).not.toHaveBeenCalled();
  await act(async () => composer().props.onChangeDraft('改名叫新册'));
  await act(async () => composer().props.onSend());
  expect(jest.mocked(props.onSend).mock.calls[0].slice(0, 4)).toEqual([
    '改名叫新册',
    undefined,
    null,
    [albumRef],
  ]);
});

test('photo and private album pickers preserve both explicit references until send', async () => {
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  const photo = {
    id: '33333333-3333-4333-8333-333333333333',
    userId: 'owner',
    originalFilename: 'rome.jpg',
  };
  const photos = jest
    .spyOn(stationContentApi, 'listRecentOwnedPhotos')
    .mockResolvedValue([photo]);
  const source = {
    id: albumRef.id,
    userId: 'owner',
    title: albumRef.title,
    visibility: 'private' as const,
    createdAt: '2026-11-22T10:00:00.000Z',
  };
  const friendsAlbum = {
    ...source,
    id: '22222222-2222-4222-8222-222222222222',
    visibility: 'friends' as const,
  };
  jest.spyOn(stationContentApi, 'listOwnedAlbums').mockResolvedValue({
    albums: [source, friendsAlbum],
    nextCursor: null,
  });
  const props = await mountChat({
    agentGrantedScopes: ['album:read', 'station:read'],
  });
  await act(async () => composer().props.onSelectStationPhoto());
  expect(photos).toHaveBeenCalledWith('owner-token', 'owner');
  await press(`album-photo-item-${photo.id}`);
  await press('album-photo-confirm');
  await act(async () => composer().props.onSelectStationAlbum());
  expect(control(`album-scope-item-${friendsAlbum.id}`).props.disabled).toBe(
    true,
  );
  await press(`album-scope-item-${source.id}`);
  await press('album-scope-confirm');
  expect(composer().props.contextHint).toContain('仅添加标签');
  expect(props.onSend).not.toHaveBeenCalled();
  await act(async () => composer().props.onChangeDraft('移动这张照片'));
  await act(async () => composer().props.onSend());
  expect(jest.mocked(props.onSend).mock.calls[0].slice(0, 4)).toEqual([
    '移动这张照片',
    undefined,
    null,
    [
      { kind: 'station-photo', id: photo.id, title: photo.originalFilename },
      albumRef,
    ],
  ]);
});

test('recycling a Station photo row discards the old press and thumbnail failure', async () => {
  const original = {
    id: 'photo-1',
    userId: 'owner',
    originalFilename: 'one.jpg',
  };
  const replacement = {
    ...original,
    id: 'photo-2',
    originalFilename: 'two.jpg',
  };
  jest
    .spyOn(stationContentApi, 'listRecentOwnedPhotos')
    .mockResolvedValueOnce([original])
    .mockResolvedValueOnce([replacement]);
  const props = {
    token: 'owner-token',
    userId: 'owner',
    currentPhotoId: original.id,
    palette: palettes.light,
    language: 'zh' as const,
    onSelect: jest.fn(),
    onClose: jest.fn(),
  };
  await act(async () => {
    renderer = create(<AlbumPhotoPickerSheet {...props} />);
  });
  const confirm = () => control('album-photo-confirm');
  expect(confirm().props.disabled).toBe(false);
  const originalId = `album-photo-item-${original.id}`;
  const cell = control(originalId).parent;
  const responder = renderer.root
    .findAllByProps({ testID: originalId })
    .find(node => typeof node.props.onResponderGrant === 'function')!.props;
  const touch = {
    persist: jest.fn(),
    currentTarget: { measure: jest.fn() },
    nativeEvent: { pageX: 100, pageY: 200 },
  };
  const oldImageError = renderer.root.findByType(Image).props.onError;
  await act(async () => {
    responder.onResponderGrant(touch);
    oldImageError();
  });
  expect(renderer.root.findAllByType(Image)).toHaveLength(0);

  await act(async () => {
    renderer.update(
      <AlbumPhotoPickerSheet {...props} token="refreshed-token" />,
    );
  });
  const replacementId = `album-photo-item-${replacement.id}`;
  expect(control(replacementId).parent).toBe(cell);
  await act(async () => {
    responder.onResponderRelease(touch);
    oldImageError();
  });
  expect(confirm().props.disabled).toBe(true);
  expect(renderer.root.findByType(Image).props.source).toEqual({
    uri: expect.stringContaining(`/media-assets/${replacement.id}/file`),
    headers: { Authorization: 'Bearer refreshed-token' },
  });

  await press(replacementId);
  await press('album-photo-confirm');
  expect(props.onSelect).toHaveBeenCalledTimes(1);
  expect(props.onSelect).toHaveBeenCalledWith(replacement);
});

test('cancel restores focus, preserves the album draft and rejects stale picker callbacks', async () => {
  jest.useFakeTimers();
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  const focus = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
  const focusedLabel = () => {
    const [target, event] = focus.mock.lastCall ?? [];
    expect(event).toBe('focus');
    const props = (
      target as unknown as
        | { props: { accessibilityLabel?: string; children?: unknown } }
        | undefined
    )?.props;
    return props?.accessibilityLabel ?? props?.children;
  };
  const alternative = {
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'owner',
    title: '另一相册',
    visibility: 'private' as const,
    createdAt: '2026-11-22T10:00:00.000Z',
  };
  jest.spyOn(stationContentApi, 'listOwnedAlbums').mockResolvedValue({
    albums: [alternative],
    nextCursor: null,
  });
  const props = await mountChat({ initialContextRefs: [albumRef] });
  const openPicker = async () => {
    const tools = composer()
      .findAllByProps({ accessibilityLabel: '更多功能' })
      .find(node => typeof node.props.onPress === 'function')!;
    await act(async () => tools.props.onPress());
    await press('chat-choose-station-album');
  };
  await act(async () => composer().props.onChangeDraft('保留待发送草稿'));
  await openPicker();
  const { onSelect, onClose } = renderer.root.findByType(
    AlbumScopePickerSheet,
  ).props;
  expect(focusedLabel()).toBe('选择小站相册');
  expect(
    renderer.root
      .findByProps({ testID: 'app-overlay-host' })
      .findByType(AlbumScopePickerSheet),
  ).toBeDefined();
  await press(`album-scope-item-${alternative.id}`);
  await press('album-scope-cancel');
  expect(renderer.root.findAllByType(AlbumScopePickerSheet)).toHaveLength(0);
  await act(async () => jest.advanceTimersByTime(17));
  expect(focusedLabel()).toBe('更多功能');

  await openPicker();
  const nextPicker = renderer.root.findByType(AlbumScopePickerSheet);
  await act(async () => {
    onSelect(alternative);
    onClose();
  });
  expect(renderer.root.findByType(AlbumScopePickerSheet)).toBe(nextPicker);
  expect(composer().props.contextRefs).toEqual([albumRef]);
  expect(composer().props.draft).toBe('保留待发送草稿');
  expect(props.onBack).not.toHaveBeenCalled();
  expect(props.onSend).not.toHaveBeenCalled();

  await press(`album-scope-item-${alternative.id}`);
  await press('album-scope-confirm');
  expect(composer().props.contextRefs).toEqual([
    { kind: 'station-album', id: alternative.id, title: alternative.title },
  ]);
  expect(props.onSend).not.toHaveBeenCalled();
});

test('Android Back closes the Station photo picker without closing the chat or dropping its draft', async () => {
  const back = androidBack();
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  jest.spyOn(stationContentApi, 'listRecentOwnedPhotos').mockResolvedValue([]);
  const props = await mountChat({ initialContextRefs: [albumRef] });
  await act(async () => composer().props.onChangeDraft('保留待发送草稿'));
  await act(async () => composer().props.onSelectStationPhoto());
  expect(control('album-photo-cancel')).toBeDefined();

  await back();
  expect(control('album-photo-cancel')).toBeUndefined();
  expect(composer().props.contextRefs).toEqual([albumRef]);
  expect(composer().props.draft).toBe('保留待发送草稿');
  expect(props.onBack).not.toHaveBeenCalled();
  expect(props.onSend).not.toHaveBeenCalled();
});

test('Android keyboard Escape closes only the current Station picker', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const setEscapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner as (
      owner: string | null,
    ) => void,
  );
  setEscapeOwner.mockClear();
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  jest.spyOn(stationContentApi, 'listRecentOwnedPhotos').mockResolvedValue([]);
  const props = await mountChat({ initialContextRefs: [albumRef] });
  await act(async () => composer().props.onChangeDraft('保留待发送草稿'));
  const showPicker = () =>
    act(async () => composer().props.onSelectStationPhoto());
  const escape = (owner: string | null | undefined) =>
    act(async () => {
      DeviceEventEmitter.emit('miaoxunOverlayEscape', owner);
    });

  await showPicker();
  const firstOwner = setEscapeOwner.mock.lastCall?.[0];
  expect(typeof firstOwner).toBe('string');
  await escape(firstOwner);
  expect(control('album-photo-cancel')).toBeUndefined();
  expect(setEscapeOwner).toHaveBeenLastCalledWith(null);

  await showPicker();
  const secondOwner = setEscapeOwner.mock.lastCall?.[0];
  expect(typeof secondOwner).toBe('string');
  expect(secondOwner).not.toBe(firstOwner);
  await escape(firstOwner);
  expect(control('album-photo-cancel')).toBeDefined();
  await escape(secondOwner);
  expect(control('album-photo-cancel')).toBeUndefined();
  expect(setEscapeOwner).toHaveBeenLastCalledWith(null);
  expect(composer().props.contextRefs).toEqual([albumRef]);
  expect(composer().props.draft).toBe('保留待发送草稿');
  expect(props.onBack).not.toHaveBeenCalled();
  expect(props.onSend).not.toHaveBeenCalled();
});

test('a retained chat drops its picker on route blur and restores chat Back after returning', async () => {
  const back = androidBack();
  setAIContractSession('owner-token', { albumChanges: 1 }, true);
  const item = {
    id: albumRef.id,
    userId: 'owner',
    title: albumRef.title,
    visibility: 'private' as const,
    createdAt: '2026-11-22T10:00:00.000Z',
  };
  jest.spyOn(stationContentApi, 'listOwnedAlbums').mockResolvedValue({
    albums: [item],
    nextCursor: null,
  });
  const props = await mountChat();
  await act(async () => composer().props.onSelectStationAlbum());
  const oldSelection = renderer.root.findByType(AlbumScopePickerSheet).props
    .onSelect;

  await act(async () =>
    renderer.update(chat({ ...props, routeFocused: false })),
  );
  expect(renderer.root.findAllByType(AlbumScopePickerSheet)).toHaveLength(0);
  await back(false);
  await act(async () => renderer.update(chat(props)));
  expect(renderer.root.findAllByType(AlbumScopePickerSheet)).toHaveLength(0);

  await act(async () => composer().props.onSelectStationAlbum());
  const nextPicker = renderer.root.findByType(AlbumScopePickerSheet);
  await act(async () => oldSelection(item));
  expect(renderer.root.findByType(AlbumScopePickerSheet)).toBe(nextPicker);
  expect(composer().props.contextRefs).toEqual([]);
  expect(props.onSend).not.toHaveBeenCalled();

  await back();
  expect(renderer.root.findAllByType(AlbumScopePickerSheet)).toHaveLength(0);
  expect(props.onBack).not.toHaveBeenCalled();
  await back();
  expect(props.onBack).toHaveBeenCalledTimes(1);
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
        chat({
          ...props,
          thread: { ...albumThread, messages: [historicalWorkspace, reply] },
        }),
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
    renderer.update(chat({ ...props, receiptActive: false })),
  );
  await act(async () => jest.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => {
    for (const subscriber of subscribers) subscriber('background');
  });
  await act(async () => renderer.update(chat(props)));
  await act(async () => jest.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => {
    for (const subscriber of subscribers) subscriber('active');
  });
  await act(async () => jest.advanceTimersByTime(3000));
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () =>
    renderer.update(
      chat({ ...props, thread: { ...albumThread, messages: [found] } }),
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
