import React, { useState } from 'react';
import { Modal, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import {
  ChatMergedForward,
  ChatMergedForwardDetail,
  type MergedForwardEntry,
} from '../src/features/messages/ChatMergedForward';
import type { ChatMessage } from '../src/features/session/sessionTypes';
import type {
  ChatAttachmentDTO,
  MergedForwardItemDTO,
} from '../src/models/api';
import { MiaoxunApiError } from '../src/services/api/http';
import { messageApi } from '../src/services/api/messageApi';
import { palettes } from '../src/shared/theme';
import { ChatMessageAttachments } from '../src/features/messages/ChatMessageAttachments';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: () => true,
}));
jest.mock('../src/features/messages/ChatMessageAttachments', () => ({
  ChatMessageAttachments: () => null,
}));

const message: ChatMessage = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  threadId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  senderType: 'user',
  senderName: 'Forwarder',
  content: '聊天记录',
  metadata: { forwarded: true, mergedForward: { itemCount: 2 } },
};
const image: ChatAttachmentDTO = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  kind: 'image',
  filename: 'photo.jpg',
  title: 'Photo',
  mimeType: 'image/jpeg',
  byteSize: 100,
  durationMs: null,
  downloadPath:
    '/api/chat-attachments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/content',
  data: {},
};
const items: MergedForwardItemDTO[] = [
  {
    senderName: 'Original user',
    content: 'Actual quoted text',
    createdAt: null,
    attachments: [],
  },
  {
    senderName: 'Other user',
    content: '',
    createdAt: null,
    attachments: [image],
  },
];

type CardProps = Omit<React.ComponentProps<typeof ChatMergedForward>, 'onOpen'>;

function OpenRecord(props: CardProps) {
  const [selection, setSelection] = useState<{
    owner: string;
    entry: MergedForwardEntry;
  }>();
  const { token, palette, language } = props;
  const entry = selection?.owner === token ? selection.entry : undefined;
  return (
    <>
      <ChatMergedForward
        {...props}
        onOpen={next => setSelection({ owner: token, entry: next })}
      />
      {entry ? (
        <ChatMergedForwardDetail
          {...entry}
          scope={`${token}:${entry.threadId}:${entry.messageId}`}
          token={token}
          palette={palette}
          language={language}
          onClose={() => setSelection(undefined)}
        />
      ) : null}
    </>
  );
}

describe('merged conversation card', () => {
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  const props = {
    message,
    token: 'destination-session',
    palette: palettes.light,
    language: 'en' as const,
  };
  const render = (overrides: Partial<CardProps> = {}) => {
    act(() => {
      renderer = TestRenderer.create(<OpenRecord {...props} {...overrides} />);
    });
  };
  const button = (id: string) =>
    renderer!.root
      .findAllByProps({ testID: id })
      .find(node => typeof node.props.onPress === 'function');
  const open = () =>
    button(`chat-merged-forward-${message.id}`)!.props.onPress();
  const textVisible = (value: string) =>
    renderer!.root
      .findAllByType(Text)
      .some(node => node.props.children === value);

  afterEach(() => {
    act(() => renderer?.unmount());
    renderer = undefined;
    jest.restoreAllMocks();
  });

  it('requests the authenticated destination copy only on tap and renders original author, body and private media', async () => {
    const request = jest
      .spyOn(messageApi, 'mergedForwardDetails')
      .mockResolvedValue({ items });
    const tools = jest.fn();
    render({ onOpenMessageActions: tools });
    expect(request).not.toHaveBeenCalled();
    const card = button(`chat-merged-forward-${message.id}`)!;
    expect(card.props.accessibilityLabel).toEqual('Chat record · 2 messages');
    act(() =>
      card.props.onAccessibilityAction({
        nativeEvent: { actionName: 'message-actions' },
      }),
    );
    expect(tools).toHaveBeenCalledTimes(1);
    await act(async () => open());
    expect(request).toHaveBeenCalledWith(
      message.threadId,
      message.id,
      props.token,
    );
    expect(textVisible('Original user')).toBe(true);
    expect(textVisible('Actual quoted text')).toBe(true);
    const media = renderer!.root.findByType(ChatMessageAttachments);
    expect(media.props.attachments).toEqual([image]);
    expect(media.props.token).toBe(props.token);
    expect(renderer!.root.findAllByType(Modal)).toHaveLength(0);
    act(() => button('chat-merged-forward-close')!.props.onPress());
    expect(renderer!.root.findAllByType(ChatMergedForwardDetail)).toHaveLength(
      0,
    );
  });

  it('shows retry for an unconfirmed fetch and a final unavailable state after a deletion', async () => {
    const request = jest
      .spyOn(messageApi, 'mergedForwardDetails')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockRejectedValueOnce(
        new MiaoxunApiError('Unavailable', { status: 404 }),
      );
    render();
    await act(async () => open());
    expect(textVisible('Could not load the chat record.')).toBe(true);
    await act(async () => button('chat-merged-forward-retry')!.props.onPress());
    expect(request).toHaveBeenCalledTimes(2);
    expect(textVisible('This chat record is unavailable.')).toBe(true);
    expect(button('chat-merged-forward-retry')).toBeUndefined();
  });

  it('dismisses a pending fetch and ignores a prior account result', async () => {
    let resolve!: (value: { items: MergedForwardItemDTO[] }) => void;
    jest.spyOn(messageApi, 'mergedForwardDetails').mockReturnValue(
      new Promise(done => {
        resolve = done;
      }),
    );
    render();
    act(() => open());
    expect(textVisible('Loading chat record…')).toBe(true);
    act(() => renderer!.update(<OpenRecord {...props} token="new-session" />));
    await act(async () => resolve({ items }));
    expect(renderer!.root.findAllByType(ChatMergedForwardDetail)).toHaveLength(
      0,
    );
    expect(textVisible('Actual quoted text')).toBe(false);
  });

  it('uses the app language for the date even when the native device language differs', async () => {
    const date = new Date(2026, 10, 25, 10, 20);
    jest.spyOn(messageApi, 'mergedForwardDetails').mockResolvedValue({
      items: [{ ...items[0], createdAt: date.toISOString() }, items[1]],
    });
    render({ language: 'zh' });
    await act(async () => open());
    expect(textVisible('2026年11月25日 10:20')).toBe(true);
  });
});
