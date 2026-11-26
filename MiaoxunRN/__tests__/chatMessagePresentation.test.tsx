import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { AIAssistGestureSurface } from '../src/features/assist/AIAssistGestureSurface';
import { ChatMessageItem } from '../src/features/messages/ChatMessageItem';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';
import { xunPalette } from '../src/shared/xunPalette';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: jest.requireActual('react-native').View,
  SafeAreaView: jest.requireActual('react-native').View,
}));

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({
    getGeneration: () => 0,
    open: jest.fn(),
    dismiss: jest.fn(),
    move: jest.fn(),
    release: jest.fn(),
  }),
}));

const palette = xunPalette(palettes.light);
const original: ChatMessage = {
  id: 'original',
  threadId: 'direct',
  senderName: '接收者',
  senderType: 'user',
  content: '原消息正文',
};
const quote: ChatMessage = {
  ...original,
  id: 'quote',
  content: '回复',
  metadata: {
    replyTo: {
      messageId: original.id,
      senderName: original.senderName,
      content: original.content,
    },
  },
};
const thread: ChatThread = {
  id: original.threadId,
  title: '会话',
  kind: 'direct',
  peerUserId: 'peer',
  avatarText: '会',
  pinned: false,
  lastContent: quote.content,
  unreadCount: 0,
  messages: [original, quote],
};
let tree: TestRenderer.ReactTestRenderer;
const render = async (
  overrides: Partial<React.ComponentProps<typeof ChatMessageItem>>,
) => {
  await act(async () => {
    tree = TestRenderer.create(
      <ChatMessageItem
        token="test-token"
        item={quote}
        previousMessage={null}
        palette={palette}
        language="zh"
        currentUserId="me"
        currentUserName="我"
        isDarkPalette={false}
        thread={thread}
        agents={[]}
        renderUserAvatar={() => <View />}
        onOpenMessageMenu={jest.fn()}
        onRetrySend={jest.fn()}
        onActionMessage={jest.fn()}
        {...overrides}
      />,
    );
  });
};

afterEach(() => {
  act(() => tree.unmount());
});

const control = (testID: string) =>
  tree.root
    .findAllByProps({ testID })
    .find(node => typeof node.props.onPress === 'function');
const surface = () => tree.root.findByType(AIAssistGestureSurface);

it('opens the original from the quote and accessible message action', async () => {
  const openReply = jest.fn();
  await render({ onOpenReplyMessage: openReply, focused: true });
  const target = control('chat-message-open-quote-quote');
  expect(target?.props.accessibilityRole).toBe('button');
  act(() => target?.props.onPress());
  expect(openReply).toHaveBeenCalledWith(original.id);
  const nativeSurface =
    control('chat-message-assist-quote') ??
    tree.root
      .findAllByProps({ testID: 'chat-message-assist-quote' })
      .find(node => node.props.onAccessibilityAction)!;
  expect(nativeSurface.props.accessibilityActions).toContainEqual({
    name: 'jump-to-original',
    label: '定位原消息',
  });
  act(() =>
    nativeSurface.props.onAccessibilityAction({
      nativeEvent: { actionName: 'jump-to-original' },
    }),
  );
  expect(openReply).toHaveBeenCalledTimes(2);

  expect(StyleSheet.flatten(surface().props.style)).toMatchObject({
    borderColor: palette.mint,
    borderWidth: 1,
  });
  expect(
    StyleSheet.flatten(surface().parent?.props.style)?.borderWidth,
  ).toBeUndefined();
  const quoteCopy = target!.findAllByType(View).find(node => {
    const style = StyleSheet.flatten(node.props.style);
    return style?.flexShrink === 1;
  });
  const copyStyle = StyleSheet.flatten(quoteCopy?.props.style);
  expect(copyStyle).toMatchObject({ flexShrink: 1, minWidth: 0 });
  expect(copyStyle.flex).toBeUndefined();
});

it('keeps outgoing delivery and an explicit retry outside the compact bubble', async () => {
  const outgoing: ChatMessage = {
    ...original,
    content: '好',
    senderName: '我',
    metadata: { senderUserId: 'me' },
  };
  await render({ item: outgoing, deliveryStatus: 'delivered' });
  const receipt = tree.root.findByProps({
    testID: 'chat-message-delivery-status',
  });
  expect(
    surface().findAllByProps({ testID: receipt.props.testID }),
  ).toHaveLength(0);
  expect(StyleSheet.flatten(receipt.parent!.props.style)).toMatchObject({
    alignSelf: 'flex-end',
  });

  const onRetrySend = jest.fn();
  const failed = {
    ...outgoing,
    localStatus: 'failed' as const,
    localFailure: { code: 'NETWORK_ERROR', message: '网络已断开' },
  };
  await act(async () => tree.unmount());
  await render({ item: failed, onRetrySend });
  const retry = control('chat-message-retry-original')!;
  expect(retry.props.accessibilityRole).toBe('button');
  expect(
    tree.root.findAllByType(Text).map(node => node.props.children),
  ).toContain('网络已断开');
  expect(StyleSheet.flatten(retry.parent!.props.style)).toMatchObject({
    alignSelf: 'flex-end',
  });
  act(() => retry.props.onPress());
  expect(onRetrySend).toHaveBeenCalledWith(failed);
});

it('hides a locally removed quote snapshot and disables the old link', async () => {
  await render({
    onOpenReplyMessage: jest.fn(),
    isReplySourceDeleted: id => id === original.id,
  });
  expect(control('chat-message-open-quote-quote')).toBeUndefined();
  const texts = tree.root.findAllByType(Text).map(node => node.props.children);
  expect(texts).not.toContain(original.content);
  expect(texts).toContain('原消息不可用');
  expect(surface().props.extraAccessibilityActions).toBeUndefined();
});

it('uses the media tile as the only framed surface for focused standalone video', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const attachment = {
    id,
    kind: 'video' as const,
    filename: 'video.mp4',
    title: 'Video',
    mimeType: 'video/mp4',
    byteSize: 1000,
    durationMs: 4500,
    downloadPath: `/api/chat-attachments/${id}/content`,
    data: {},
  };
  await render({
    item: { ...quote, content: '', metadata: { attachments: [attachment] } },
    focused: true,
  });
  expect(StyleSheet.flatten(surface().props.style)).toMatchObject({
    backgroundColor: 'transparent',
    borderWidth: 0,
  });
  const tile = control('chat-video-attachment')!;
  expect(StyleSheet.flatten(tile.props.style)).toMatchObject({
    borderColor: palette.mint,
    borderWidth: 1,
  });
});
