import React from 'react';
import { BackHandler, Platform, StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import {
  ChatGroupPinBanner,
  ChatGroupPinSheet,
} from '../src/features/messages/ChatGroupMessagePin';
import { useGroupMessagePin } from '../src/features/messages/useGroupMessagePin';
import type { ChatMessage } from '../src/features/session/sessionTypes';
import { MiaoxunApiError } from '../src/services/api/http';
import {
  groupMessagePinApi,
  type GroupMessagePinState,
} from '../src/services/api/groupMessagePinApi';
import { palettes } from '../src/shared/theme';
import {
  OverlayHost,
  OverlayProvider,
} from '../src/shared/overlay/OverlayHost';

jest.mock('../src/services/api/groupMessagePinApi', () => ({
  groupMessagePinApi: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return { SafeAreaProvider: NativeView, SafeAreaView: NativeView };
});

const message: ChatMessage = {
  id: 'mine',
  threadId: 'thread',
  clientMessageId: 'sender-key',
  content: 'Original text',
  senderName: 'Owner',
  senderType: 'user',
};
const state = (revision: number, id?: string): GroupMessagePinState => ({
  revision,
  serverTime: '2026-11-25T08:00:00Z',
  pin: id
    ? {
        messageId: id,
        preview: 'Original text',
        senderName: 'Owner',
        pinnedAt: '2026-11-25T07:00:00Z',
        expiresAt: null,
      }
    : null,
});

let pin: ReturnType<typeof useGroupMessagePin>;
let tree: TestRenderer.ReactTestRenderer;
const onError = jest.fn();

function Harness({
  account = 'owner-token',
  member = false,
  unavailable = false,
  showSheet = false,
}: {
  account?: string;
  member?: boolean;
  unavailable?: boolean;
  showSheet?: boolean;
}) {
  pin = useGroupMessagePin({
    historyScope: account + '-history',
    threadId: 'thread',
    token: account,
    role: member ? 'member' : 'owner',
    language: 'zh',
    isUnavailable: id => id === message.id && unavailable,
    onError,
  });
  if (!showSheet || !pin.intent) return null;
  return (
    <ChatGroupPinSheet
      palette={palettes.light}
      language="zh"
      kind={pin.intent.kind}
      replacing={pin.intent.kind === 'set' && pin.intent.replacing}
      reduceMotion
      onCancel={pin.cancel}
      onConfirm={pin.confirm}
    />
  );
}

beforeEach(() => {
  jest.resetAllMocks();
});
afterEach(async () => {
  await act(async () => tree.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('a compact pin stays on one line with independent open and clear controls', async () => {
  const onOpen = jest.fn();
  const onClear = jest.fn();
  await act(async () => {
    tree = TestRenderer.create(
      <ChatGroupPinBanner
        compact
        palette={palettes.light}
        language="en"
        pin={state(1, message.id).pin}
        readFailed={false}
        busy={false}
        onOpen={onOpen}
        onClear={onClear}
        onRetry={jest.fn()}
      />,
    );
  });

  const control = (testID: string) =>
    tree.root
      .findAllByProps({ testID })
      .find(node => typeof node.props.onPress === 'function')!;
  const open = control('chat-group-pin-open');
  const clear = control('chat-group-pin-clear');
  expect(open.props.accessibilityLabel).toContain('Original text');
  expect(clear.props.accessibilityLabel).toBe('Unpin message');
  expect(StyleSheet.flatten(open.props.style)).toMatchObject({
    minHeight: 44,
    minWidth: 44,
  });
  expect(StyleSheet.flatten(clear.props.style)).toMatchObject({
    minHeight: 44,
    minWidth: 44,
  });
  expect(
    tree.root
      .findAllByType(Text)
      .filter(node => node.props.numberOfLines === 1),
  ).toHaveLength(1);

  await act(async () => open.props.onPress());
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onClear).not.toHaveBeenCalled();
  await act(async () => clear.props.onPress());
  expect(onClear).toHaveBeenCalledTimes(1);
});

test('canceling either prompt sends no write and retains the server pin', async () => {
  jest.mocked(groupMessagePinApi.get).mockResolvedValue(state(1, 'older'));
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  await act(async () => pin.begin(message));
  expect(pin.intent).toMatchObject({ kind: 'set', replacing: true });
  await act(async () => pin.cancel());
  await act(async () => pin.confirmClear());
  expect(pin.intent?.kind).toBe('clear');
  await act(async () => pin.cancel());

  expect(pin.intent).toBeUndefined();
  expect(pin.pin?.messageId).toBe('older');
  expect(groupMessagePinApi.set).not.toHaveBeenCalled();
  expect(groupMessagePinApi.clear).not.toHaveBeenCalled();
});

test('Android Back closes only the pin prompt and stale callbacks cannot affect a new prompt', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const subscriptions = new Set<
    Parameters<typeof BackHandler.addEventListener>[1]
  >();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, handle) => {
      subscriptions.add(handle);
      return { remove: () => subscriptions.delete(handle) };
    });
  const oldState = state(1, 'older');
  jest.mocked(groupMessagePinApi.get).mockResolvedValue(oldState);
  jest.mocked(groupMessagePinApi.set).mockResolvedValue(state(2, message.id));
  await act(async () => {
    tree = TestRenderer.create(
      <OverlayProvider>
        <Harness showSheet />
        <OverlayHost />
      </OverlayProvider>,
    );
  });
  const control = (testID: string) =>
    tree.root
      .findAllByProps({ testID })
      .find(node => typeof node.props.onPress === 'function')!;
  await act(async () => pin.begin(message));
  await act(async () => control('chat-group-pin-duration-7d').props.onPress());
  const stale = tree.root.findByType(ChatGroupPinSheet).props;
  await act(async () => {
    expect(
      [...subscriptions]
        .reverse()
        .some(handle => handle({ type: 'hardwareBackPress', timeStamp: 0 })),
    ).toBe(true);
  });
  expect(tree.root.findAllByType(ChatGroupPinSheet)).toHaveLength(0);
  await act(async () => pin.begin(message));
  expect(
    control('chat-group-pin-duration-24h').props.accessibilityState.checked,
  ).toBe(true);
  await act(async () => {
    stale.onCancel();
    stale.onConfirm('7d');
  });
  expect(groupMessagePinApi.set).not.toHaveBeenCalled();
  expect(tree.root.findByType(ChatGroupPinSheet)).toBeDefined();
  await act(async () =>
    control('chat-group-pin-duration-indefinite').props.onPress(),
  );
  const submit = control('chat-group-pin-confirm').props.onPress;
  await act(async () => {
    submit();
    submit();
  });
  expect(groupMessagePinApi.set).toHaveBeenCalledTimes(1);
  expect(groupMessagePinApi.set).toHaveBeenCalledWith(
    'thread',
    { baseRevision: 1, messageId: message.id, duration: 'indefinite' },
    'owner-token',
  );
  expect(tree.root.findAllByType(ChatGroupPinSheet)).toHaveLength(0);
});

test('a write conflict re-reads the pin and requires a fresh confirmation', async () => {
  jest
    .mocked(groupMessagePinApi.get)
    .mockResolvedValueOnce(state(1, 'older'))
    .mockResolvedValue(state(2, 'newer'));
  const conflict = new MiaoxunApiError('Conflict', {
    code: 'GROUP_PIN_CHANGED',
    status: 409,
  });
  jest.mocked(groupMessagePinApi.set).mockRejectedValueOnce(conflict);
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  await act(async () => pin.begin(message));
  await act(async () => pin.confirm('7d'));
  expect(groupMessagePinApi.set).toHaveBeenCalledWith(
    'thread',
    { baseRevision: 1, messageId: 'mine', duration: '7d' },
    'owner-token',
  );
  expect(onError).toHaveBeenCalledWith(expect.stringContaining('请重新确认'));
  expect(pin.pin?.messageId).toBe('newer');
  expect(pin.intent).toBeUndefined();
  await act(async () => pin.confirm('7d'));
  expect(groupMessagePinApi.set).toHaveBeenCalledTimes(1);
});

test('a previous account cannot paint a late banner or offer manager actions', async () => {
  let finish!: (result: GroupMessagePinState) => void;
  const delayed = new Promise<GroupMessagePinState>(resolve => {
    finish = resolve;
  });
  jest
    .mocked(groupMessagePinApi.get)
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce(state(2, 'member-copy'));
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  await act(async () => tree.update(<Harness account="member-token" member />));
  await act(async () => finish(state(1, 'owner-copy')));
  expect(pin.pin?.messageId).toBe('member-copy');
  expect(pin.canClear).toBe(false);
  expect(pin.messageAction(message)).toBeUndefined();
});

test('confirmed local deletion hides a cached projection before a reread returns', async () => {
  let finish!: (result: GroupMessagePinState) => void;
  const delayed = new Promise<GroupMessagePinState>(resolve => {
    finish = resolve;
  });
  jest
    .mocked(groupMessagePinApi.get)
    .mockResolvedValueOnce(state(1, message.id))
    .mockReturnValueOnce(delayed);
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  expect(pin.pin?.messageId).toBe(message.id);
  await act(async () => tree.update(<Harness unavailable />));
  expect(pin.pin).toBeNull();
  await act(async () => finish({ ...state(1), canClearHiddenPin: true }));
  expect(pin.pin).toBeNull();
  expect(pin.hiddenClearAvailable).toBe(true);
});

test.each([true, false])(
  'expiry invalidates an open unpin confirmation (target visible: %s)',
  async visible => {
    jest.useFakeTimers({ now: new Date('2030-12-09T12:00:00Z') });
    const expiresAt = '2026-11-25T08:00:01Z';
    const finite = state(1, visible ? message.id : undefined);
    if (finite.pin) finite.pin.expiresAt = expiresAt;
    else {
      finite.canClearHiddenPin = true;
      finite.hiddenPinExpiresAt = expiresAt;
    }
    jest
      .mocked(groupMessagePinApi.get)
      .mockResolvedValueOnce(finite)
      .mockResolvedValue(state(1));
    await act(async () => {
      tree = TestRenderer.create(<Harness />);
    });
    expect(pin.canClear).toBe(true);
    await act(async () => pin.confirmClear());
    await act(async () => jest.advanceTimersByTime(1000));

    expect(pin.pin).toBeNull();
    expect(pin.hiddenClearAvailable).toBe(false);
    await act(async () => pin.confirm('24h'));
    expect(groupMessagePinApi.clear).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('状态已变化'));
  },
);
