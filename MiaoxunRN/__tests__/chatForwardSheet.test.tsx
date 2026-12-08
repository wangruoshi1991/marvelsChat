import React from 'react';
import { Modal, Text, TextInput } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import TestRenderer, { act } from 'react-test-renderer';

import {
  ChatForwardTestStack,
  chatForwardTestOptions,
  type ChatForwardTestRoutes,
} from '../__fixtures__/chatForwardHarness';
import { ChatForwardSheet } from '../src/features/messages/ChatForwardSheet';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: () => true,
}));

const thread = (id: string, title: string, kind: string): ChatThread => ({
  id,
  title,
  avatarText: title.slice(0, 1),
  kind,
  pinned: false,
  lastContent: '',
  unreadCount: 0,
  messages: [],
});
const direct = thread('direct', 'Alex', 'direct');
const group = thread('group', 'Studio team', 'group');

const message = (id: string): ChatMessage => ({
  id,
  threadId: 'source',
  senderType: 'user',
  senderName: 'Sender',
  content: `Message ${id}`,
});
const one = message('one');
const two = message('two');
const three = message('three');

function pendingRequest() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('ChatForwardSheet', () => {
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  let navigation = createNavigationContainerRef<ChatForwardTestRoutes>();
  const renderPicker = (
    props: React.ComponentProps<typeof ChatForwardSheet>,
  ) => (
    <NavigationContainer
      ref={navigation}
      initialState={{
        index: 1,
        routes: [{ name: 'Chat' }, { name: 'ChatForward' }],
      }}
    >
      <ChatForwardTestStack.Navigator>
        <ChatForwardTestStack.Screen name="Chat">
          {() => null}
        </ChatForwardTestStack.Screen>
        <ChatForwardTestStack.Screen
          name="ChatForward"
          options={chatForwardTestOptions(props.reduceMotion)}
        >
          {() => <ChatForwardSheet {...props} />}
        </ChatForwardTestStack.Screen>
      </ChatForwardTestStack.Navigator>
    </NavigationContainer>
  );
  const render = (
    overrides: Partial<React.ComponentProps<typeof ChatForwardSheet>> = {},
  ) => {
    const props = {
      scope: 'account:source',
      messages: [one],
      threads: [direct, group],
      requestKeys: new Map<string, string>(),
      palette: palettes.light,
      language: 'en' as const,
      reduceMotion: true,
      callOwnsBack: false,
      allowRemoval: () => false,
      onClose: jest.fn(),
      onForward: jest
        .fn<Promise<void>, [ChatMessage, ChatThread, string]>()
        .mockResolvedValue(undefined),
      ...overrides,
    };
    navigation = createNavigationContainerRef<ChatForwardTestRoutes>();
    act(() => {
      renderer = TestRenderer.create(renderPicker(props));
    });
    return props;
  };
  const button = (id: string) =>
    renderer?.root
      .findAllByProps({ testID: id })
      .find(node => typeof node.props.onPress === 'function');
  const confirm = () => button('chat-forward-confirm')!;
  const choose = (target = group) =>
    act(() => button(`chat-forward-choice-${target.id}`)!.props.onPress());
  const summary = () =>
    renderer!.root.findAllByProps({ testID: 'chat-forward-summary' })[0]?.props
      .children;
  const hasText = (content: string) =>
    renderer!.root
      .findAllByType(Text)
      .some(node => node.props.children === content);

  afterEach(() => {
    act(() => renderer?.unmount());
    renderer = undefined;
  });

  it('filters recipients by title and requires an explicit confirmation', async () => {
    const request = pendingRequest();
    const onForward = jest.fn(() => request.promise);
    const { onClose } = render({ onForward });
    expect(
      renderer!.root.findByProps({ testID: 'stack-screen-ChatForward' }).props
        .screenOptions.animation,
    ).toBe('none');
    expect(renderer!.root.findAllByType(Modal)).toHaveLength(0);
    expect(confirm().props.disabled).toBe(true);
    const query = renderer!.root.findByType(TextInput);
    act(() => query.props.onChangeText('other'));
    expect(hasText('No matching conversations')).toBe(true);
    act(() => button('chat-forward-clear-search')!.props.onPress());
    expect(button('chat-forward-choice-direct')).toBeDefined();
    act(() => query.props.onChangeText('  tEAM  '));
    expect(button('chat-forward-choice-direct')).toBeUndefined();
    expect(button('chat-forward-choice-group')!.props.accessibilityLabel).toBe(
      'Studio team, Group chat',
    );
    choose();
    expect(
      button('chat-forward-choice-group')!.props.accessibilityState.checked,
    ).toBe(true);
    expect(onForward).not.toHaveBeenCalled();

    const pressConfirm = confirm().props.onPress;
    act(() => {
      pressConfirm();
      pressConfirm();
      navigation.goBack();
      button('chat-forward-cancel')!.props.onPress();
    });
    expect(onForward).toHaveBeenCalledTimes(1);
    expect(onForward).toHaveBeenCalledWith(one, group, expect.any(String));
    expect(confirm().props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
    expect(button('chat-forward-cancel')!.props.disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(navigation.getCurrentRoute()?.name).toBe('ChatForward');

    await act(async () => request.resolve());
    expect(onClose).toHaveBeenCalledWith(true);
    expect(navigation.getCurrentRoute()?.name).toBe('Chat');
  });

  it('scrolls source details and forwarding mode with the destinations while keeping search in place', () => {
    render({
      messages: [one, two],
      onForwardMerged: jest.fn().mockResolvedValue(undefined),
    });
    const results = renderer!.root.findByType(FlashList);
    expect(
      results.findByProps({ testID: 'chat-forward-mode-merged' }),
    ).toBeDefined();
    expect(results.findAllByType(TextInput)).toHaveLength(0);
    expect(renderer!.root.findByType(TextInput).props.testID).toBe(
      'chat-forward-search',
    );
  });

  it('cancels a pending press when a destination row is recycled', async () => {
    const props = render({ threads: [direct] });
    const oldId = `chat-forward-choice-${direct.id}`;
    const cell = button(oldId)?.parent;
    expect(cell).toBeDefined();
    const responder = renderer!.root
      .findAllByProps({ testID: oldId })
      .find(node => typeof node.props.onResponderGrant === 'function')!.props;
    const touch = {
      persist: jest.fn(),
      currentTarget: { measure: jest.fn() },
      nativeEvent: { pageX: 100, pageY: 200 },
    };
    await act(async () => responder.onResponderGrant(touch));
    await act(async () =>
      renderer!.update(renderPicker({ ...props, threads: [group] })),
    );
    const replacement = button(`chat-forward-choice-${group.id}`);
    expect(replacement?.parent).toBe(cell);
    await act(async () => responder.onResponderRelease(touch));
    expect(confirm().props.disabled).toBe(true);
    expect(props.onForward).not.toHaveBeenCalled();
    await choose(group);
    expect(confirm().props.disabled).toBe(false);
    expect(confirm().props.accessibilityHint).toBe(group.title);
  });

  it('keeps invalidated recipients and messages from submitting and handles Cancel without sending', () => {
    const props = render();
    choose();
    act(() =>
      renderer!.update(renderPicker({ ...props, sourcesAvailable: false })),
    );
    expect(confirm().props.disabled).toBe(true);
    expect(hasText(one.content)).toBe(false);
    expect(
      hasText(
        'A selected message was deleted or recalled. Return to the chat to choose again.',
      ),
    ).toBe(true);
    act(() => renderer!.update(renderPicker({ ...props, messages: [] })));
    expect(confirm().props.disabled).toBe(true);
    act(() => confirm().props.onPress());
    act(() => renderer!.update(renderPicker({ ...props, threads: [] })));
    expect(confirm().props.disabled).toBe(true);
    expect(hasText('No conversations available')).toBe(true);
    act(() => {
      confirm().props.onPress();
      navigation.goBack();
    });
    expect(props.onForward).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledWith(false);
  });

  it('preserves source order and retries just failed items with the original recipient and key', async () => {
    const failed = pendingRequest();
    const onForward = jest
      .fn<Promise<void>, [ChatMessage, ChatThread, string]>()
      .mockResolvedValue(undefined)
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => failed.promise);
    const props = render({ messages: [one, two, three], onForward });
    expect(button('chat-forward-mode-merged')).toBeUndefined();
    choose();
    await act(async () => {
      confirm().props.onPress();
    });
    expect(onForward.mock.calls.map(call => call[0].id)).toEqual([
      'one',
      'two',
    ]);
    await act(async () => failed.reject(new Error('internal server error')));
    expect(onForward.mock.calls.map(call => call[0].id)).toEqual([
      'one',
      'two',
      'three',
    ]);
    expect(summary()).toBe('2 sent, 1 unconfirmed.');
    expect(button('chat-forward-retry-one')).toBeUndefined();
    expect(props.requestKeys.size).toBe(1);
    const failedKey = onForward.mock.calls[1][2];
    act(() => renderer!.update(renderPicker({ ...props, threads: [direct] })));
    const retry = button('chat-forward-retry-two')!.props.onPress;
    await act(async () => {
      retry();
      retry();
    });
    expect(onForward.mock.calls[3]).toEqual([two, group, failedKey]);
    expect(onForward).toHaveBeenCalledTimes(4);
    expect(props.onClose).toHaveBeenCalledWith(true);
    expect(props.requestKeys.size).toBe(0);
  });

  it('submits the selected ordered snapshot once for merged forwarding and reuses its key on retry', async () => {
    const onForwardMerged = jest
      .fn<Promise<void>, [ChatMessage[], ChatThread, string]>()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(undefined);
    const props = render({ messages: [one, two], onForwardMerged });
    act(() => button('chat-forward-mode-merged')!.props.onPress());
    expect(
      button('chat-forward-mode-merged')!.props.accessibilityState.checked,
    ).toBe(true);
    choose(direct);
    await act(async () => confirm().props.onPress());
    expect(onForwardMerged).toHaveBeenCalledTimes(1);
    expect(onForwardMerged).toHaveBeenCalledWith(
      [one, two],
      direct,
      expect.any(String),
    );
    expect(props.onForward).not.toHaveBeenCalled();
    expect(summary()).toBe('0 sent, 1 unconfirmed.');
    expect(props.onClose).not.toHaveBeenCalled();
    await act(async () => confirm().props.onPress());
    expect(onForwardMerged.mock.calls[1]).toEqual(
      onForwardMerged.mock.calls[0],
    );
    expect(props.onClose).toHaveBeenCalledWith(true);
  });

  it('reuses an unresolved key after close and reopen', async () => {
    const requestKeys = new Map<string, string>();
    const onForward = jest
      .fn<Promise<void>, [ChatMessage, ChatThread, string]>()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(undefined);
    const first = render({ requestKeys, onForward });
    choose(direct);
    await act(async () => confirm().props.onPress());
    const key = onForward.mock.calls[0][2];
    act(() => navigation.goBack());
    expect(first.onClose).toHaveBeenCalledWith(false);
    act(() => renderer!.unmount());
    render({ requestKeys, onForward });
    choose(direct);
    await act(async () => confirm().props.onPress());
    expect(onForward.mock.calls[1]).toEqual([one, direct, key]);
  });

  it('returns only the unconfirmed selection when leaving a partial result', async () => {
    const requestKeys = new Map<string, string>();
    const onForward = jest
      .fn<Promise<void>, [ChatMessage, ChatThread, string]>()
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error('Network error'));
    const props = render({ messages: [one, two], onForward, requestKeys });
    choose(direct);
    await act(async () => confirm().props.onPress());
    expect(summary()).toBe('1 sent, 1 unconfirmed.');
    const key = onForward.mock.calls[0][2];
    act(() => navigation.goBack());
    expect(props.onClose).toHaveBeenCalledWith(true, [one.id]);
    act(() => renderer!.unmount());
    render({ requestKeys, onForward, messages: [one] });
    choose(direct);
    await act(async () => confirm().props.onPress());
    expect(onForward.mock.calls).toEqual([
      [one, direct, key],
      [two, direct, expect.any(String)],
      [one, direct, key],
    ]);
  });

  it.each(['unmount', 'scope change'])(
    'stops unsent rows and retains the request key after %s',
    async change => {
      const request = pendingRequest();
      const onForward = jest.fn(() => request.promise);
      const props = render({ messages: [one, two], onForward });
      choose();
      act(() => {
        confirm().props.onPress();
      });
      expect(onForward).toHaveBeenCalledTimes(1);
      if (change === 'unmount') {
        act(() => renderer!.unmount());
        renderer = undefined;
      } else {
        act(() =>
          renderer!.update(renderPicker({ ...props, scope: 'other:source' })),
        );
      }
      await act(async () => request.resolve());
      expect(onForward).toHaveBeenCalledTimes(1);
      expect(props.onClose).not.toHaveBeenCalled();
      expect(props.requestKeys.get('account:source:one:group')).toBeTruthy();
    },
  );

  it('retries every failed item once without resending successful items', async () => {
    const onForward = jest
      .fn<Promise<void>, [ChatMessage, ChatThread, string]>()
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error('failure one'))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('failure three'));
    const props = render({ messages: [one, two, three], onForward });
    choose();
    await act(async () => confirm().props.onPress());
    expect(summary()).toBe('1 sent, 2 unconfirmed.');
    const keys = new Map(
      onForward.mock.calls.map(call => [call[0].id, call[2]]),
    );
    await act(async () => confirm().props.onPress());
    expect(onForward.mock.calls.map(call => call[0].id)).toEqual([
      'one',
      'two',
      'three',
      'one',
      'three',
    ]);
    expect(onForward.mock.calls[3][2]).toBe(keys.get('one'));
    expect(onForward.mock.calls[4][2]).toBe(keys.get('three'));
    expect(props.onClose).toHaveBeenCalledWith(true);
  });
});
