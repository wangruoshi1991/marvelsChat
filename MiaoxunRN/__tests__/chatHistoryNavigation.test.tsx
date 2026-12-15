import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import {
  useChatHistory,
  type ChatHistoryPage,
  type ChatHistoryRequest,
} from '../src/features/messages/chat/useChatHistory';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';

const existing: ChatMessage = {
  id: 'existing',
  threadId: 'thread',
  senderName: 'Member',
  senderType: 'user',
  content: 'Previously loaded message',
};
const staleTarget: ChatMessage = { ...existing, id: 'obsolete-target' };
const thread: ChatThread = {
  id: 'thread',
  avatarText: 'T',
  title: 'Thread',
  pinned: false,
  unreadCount: 0,
  lastContent: '',
  kind: 'group',
  messages: [existing],
};
const makePage = (item: ChatMessage): ChatHistoryPage => ({
  items: [item],
  historyRevision: 0,
  nextCursor: null,
});

let history: ReturnType<typeof useChatHistory>;
function Harness({
  load,
}: {
  load: (request?: ChatHistoryRequest) => Promise<ChatHistoryPage>;
}) {
  history = useChatHistory('same-chat', thread, load);
  return null;
}

test('a loaded result supersedes an obsolete around request and keeps the open history window', async () => {
  let finish!: (page: ChatHistoryPage) => void;
  const delayed = new Promise<ChatHistoryPage>(resolve => {
    finish = resolve;
  });
  const load = jest
    .fn<Promise<ChatHistoryPage>, [ChatHistoryRequest?]>()
    .mockResolvedValueOnce(makePage(existing))
    .mockReturnValueOnce(delayed);
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<Harness load={load} />);
  });
  await act(async () => {
    expect(await history.openAround(existing.id)).toBe(true);
  });
  expect(history.searchWindow?.messageId).toBe(existing.id);

  let obsolete!: Promise<boolean>;
  await act(async () => {
    obsolete = history.openAround(staleTarget.id);
  });
  expect(history.status?.kind).toBe('loading');
  const priorRequest = load.mock.calls[1][0];
  expect(priorRequest?.isCurrent?.()).toBe(true);

  await act(async () => history.cancelAround());
  expect(priorRequest?.isCurrent?.()).toBe(false);
  expect(history.status).toBeUndefined();
  await act(async () => {
    finish(makePage(staleTarget));
    await obsolete;
  });

  expect(history.searchWindow?.messageId).toBe(existing.id);
  expect(history.visibleMessages).toEqual([existing]);
  await act(async () => tree.unmount());
});

test('a withdrawn pin cannot open from a late older-history response', async () => {
  let finish!: (page: ChatHistoryPage) => void;
  const page = new Promise<ChatHistoryPage>(resolve => {
    finish = resolve;
  });
  const load = jest.fn(() => page);
  let available = true;
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<Harness load={load} />);
  });
  let pending!: Promise<boolean>;
  await act(async () => {
    pending = history.openAround(staleTarget.id, {
      origin: 'pin',
      isAvailable: () => available,
    });
  });
  available = false;
  await act(async () => {
    finish(makePage(staleTarget));
    await pending;
  });
  expect(history.searchWindow).toBeUndefined();
  expect(history.visibleMessages).toEqual([existing]);
  expect(history.status?.kind).toBe('error');
  await act(async () => tree.unmount());
});
