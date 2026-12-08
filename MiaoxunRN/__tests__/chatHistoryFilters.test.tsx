import React from 'react';
import { TextInput } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import Renderer, { act } from 'react-test-renderer';
import { ChatHistorySearch } from '../src/features/messages/ChatHistorySearch';
import { ChatHistorySenderFilter } from '../src/features/messages/ChatHistorySenderFilter';
import {
  historyDateBounds,
  historyDateLabel,
} from '../src/features/messages/ChatHistoryDateFilter';
import type { MessageDTO } from '../src/models/api';
import { MiaoxunApiError } from '../src/services/api/http';
import {
  messageApi,
  type ChatHistorySearchSender,
} from '../src/services/api/messageApi';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/messageApi', () => ({
  messageApi: { searchHistory: jest.fn(), searchHistorySenders: jest.fn() },
}));

const search = jest.mocked(messageApi.searchHistory);
const searchSenders = jest.mocked(messageApi.searchHistorySenders);
const threadId = '3a2a2520-f623-4d3f-a3c5-0718afd31be5';
const item: MessageDTO = {
  id: '86ba1bf6-7db8-47b8-b702-73e6c43b7560',
  threadId,
  senderType: 'user',
  senderName: 'Test sender',
  content: 'An older message',
  historyRevision: 0,
};
let renderer: Renderer.ReactTestRenderer;
const onOpenMessage = jest.fn();
const screen = (deletedMessageIds?: ReadonlySet<string>) => (
  <ChatHistorySearch
    threadId={threadId}
    token="test"
    language="zh"
    palette={palettes.light}
    searchFiltersEnabled
    enableSenderFilter
    deletedMessageIds={deletedMessageIds}
    onClose={jest.fn()}
    onOpenMessage={onOpenMessage}
  />
);
const find = (id: string) =>
  renderer.root
    .findAllByProps({ testID: id })
    .find(node => typeof node.props.onPress === 'function');
const press = (id: string) => act(async () => find(id)!.props.onPress());
const enterKeyword = (keyword: string) =>
  act(async () =>
    renderer.root.findByType(TextInput).props.onChangeText(keyword),
  );
const advanceSenderSearch = (ms: number) =>
  act(async () => jest.advanceTimersByTime(ms));
const firstSender = {
  userId: '86ba1bf6-7db8-47b8-b702-73e6c43b7561',
  displayName: '旧发送者',
};
const nextSender = {
  userId: '86ba1bf6-7db8-47b8-b702-73e6c43b7562',
  displayName: '新发送者',
};
const senderRowId = (sender: ChatHistorySearchSender) =>
  `chat-search-sender-${sender.userId}`;
const senderFilter = (
  onChoose: (sender?: ChatHistorySearchSender) => void,
  selected?: ChatHistorySearchSender,
) => (
  <ChatHistorySenderFilter
    threadId={threadId}
    token="test"
    language="zh"
    palette={palettes.light}
    selected={selected}
    onClose={jest.fn()}
    onChoose={onChoose}
  />
);

beforeEach(async () => {
  jest.clearAllMocks();
  search.mockReset();
  searchSenders.mockReset();
  await act(async () => {
    renderer = Renderer.create(screen());
  });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.useRealTimers();
});

test('changing criteria discards a delayed response and does not submit automatically', async () => {
  let finish: (
    page: Awaited<ReturnType<typeof messageApi.searchHistory>>,
  ) => void = () => undefined;
  search.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  await press('chat-search-kind-file');
  await press('chat-search-submit');
  expect(search).toHaveBeenLastCalledWith(
    threadId,
    'test',
    expect.objectContaining({ attachmentKind: 'file' }),
    undefined,
  );

  await press('chat-search-kind-image');
  await act(async () => {
    finish({ items: [item], nextCursor: 'pending' });
  });
  expect(find(`chat-history-result-${item.id}`)).toBeUndefined();
  expect(search).toHaveBeenCalledTimes(1);

  search.mockResolvedValueOnce({ items: [], nextCursor: null });
  await press('chat-search-submit');
  expect(search).toHaveBeenLastCalledWith(
    threadId,
    'test',
    expect.objectContaining({ attachmentKind: 'image' }),
    undefined,
  );
  expect(
    renderer.root.findAllByProps({ testID: 'chat-search-empty' }).length,
  ).toBeGreaterThan(0);
});

test('a same-account deletion removes its search result without refreshing the query', async () => {
  search.mockResolvedValueOnce({ items: [item], nextCursor: null });
  await act(async () =>
    renderer.root.findByType(TextInput).props.onChangeText('older'),
  );
  await press('chat-search-submit');
  const stalePress = find(`chat-history-result-${item.id}`)?.props.onPress;
  expect(stalePress).toBeDefined();
  await act(async () => renderer.update(screen(new Set([item.id]))));
  expect(find(`chat-history-result-${item.id}`)).toBeUndefined();
  await act(async () => stalePress());
  expect(onOpenMessage).not.toHaveBeenCalled();
  expect(search).toHaveBeenCalledTimes(1);
});

test('a filtered-out page keeps its next cursor and retries that page without starting over', async () => {
  const visible = { ...item, id: '9d3aa407-9c18-4e7b-aab9-7d3b34f2ed87' };
  search
    .mockResolvedValueOnce({ items: [item], nextCursor: 'next-page' })
    .mockRejectedValueOnce(new MiaoxunApiError('timed out', { status: 503 }))
    .mockResolvedValueOnce({ items: [visible], nextCursor: null });
  await act(async () => renderer.update(screen(new Set([item.id]))));
  await enterKeyword('older');
  await press('chat-search-submit');
  expect(find(`chat-history-result-${item.id}`)).toBeUndefined();
  await press('chat-search-more');
  await press('chat-search-retry');
  for (const call of [2, 3]) {
    expect(search).toHaveBeenNthCalledWith(
      call,
      threadId,
      'test',
      expect.objectContaining({ q: 'older' }),
      'next-page',
    );
  }
  await press(`chat-history-result-${visible.id}`);
  expect(onOpenMessage).toHaveBeenCalledWith(visible);
});

test('a history revision change clears old results and retries from the first page', async () => {
  search
    .mockResolvedValueOnce({ items: [item], nextCursor: 'old-history' })
    .mockRejectedValueOnce(
      new MiaoxunApiError('history changed', {
        status: 409,
        code: 'CHAT_HISTORY_CHANGED',
      }),
    )
    .mockResolvedValueOnce({ items: [], nextCursor: null });
  await enterKeyword('older');
  await press('chat-search-submit');
  await press('chat-search-more');
  expect(find(`chat-history-result-${item.id}`)).toBeUndefined();
  expect(
    renderer.root.findAllByProps({ testID: 'chat-search-error' })[0].props
      .children,
  ).toBe('聊天记录已更新，请重新搜索。');
  await press('chat-search-retry');
  expect(search).toHaveBeenLastCalledWith(
    threadId,
    'test',
    expect.objectContaining({ q: 'older' }),
    undefined,
  );
  expect(
    renderer.root.findAllByProps({ testID: 'chat-search-empty' }),
  ).not.toHaveLength(0);
});

test('a recycled result cancels a press held on the original message while the next page arrives', async () => {
  const replacement = { ...item, id: '2c6600b9-2525-410b-b8bd-f68b162d39fb' };
  let finish!: (
    page: Awaited<ReturnType<typeof messageApi.searchHistory>>,
  ) => void;
  search
    .mockResolvedValueOnce({ items: [item], nextCursor: 'next-page' })
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
  await enterKeyword('older');
  await press('chat-search-submit');
  await press('chat-search-more');
  const oldId = `chat-history-result-${item.id}`;
  const cell = find(oldId)?.parent;
  expect(cell).toBeDefined();
  const responder = renderer.root
    .findAllByProps({ testID: oldId })
    .find(node => typeof node.props.onResponderGrant === 'function')!.props;
  const touch = {
    persist: jest.fn(),
    currentTarget: { measure: jest.fn() },
    nativeEvent: { pageX: 100, pageY: 200 },
  };
  await act(async () => responder.onResponderGrant(touch));
  await act(async () => {
    renderer.update(screen(new Set([item.id])));
    finish({ items: [replacement], nextCursor: null });
  });
  const newId = `chat-history-result-${replacement.id}`;
  expect(find(newId)?.parent).toBe(cell);
  await act(async () => responder.onResponderRelease(touch));
  expect(onOpenMessage).not.toHaveBeenCalled();
  await press(newId);
  expect(onOpenMessage).toHaveBeenCalledWith(replacement);
});

test('converts inclusive local calendar days to a half-open UTC range', () => {
  const first = new Date(2026, 2, 7);
  const last = new Date(2026, 2, 8);
  expect(historyDateBounds({ first, last })).toEqual({
    startAt: first.toISOString(),
    endBefore: new Date(2026, 2, 9).toISOString(),
  });
  expect(historyDateLabel({ first, last }, 'zh')).toBe(
    '2026年3月7日 – 2026年3月8日',
  );
});

test('sender filtering debounces changes and discards an obsolete response', async () => {
  jest.useFakeTimers();
  let finish!: (
    page: Awaited<ReturnType<typeof messageApi.searchHistorySenders>>,
  ) => void;
  searchSenders
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ items: [nextSender], nextCursor: null });
  const onChoose = jest.fn();
  await act(async () => renderer.update(senderFilter(onChoose)));
  await advanceSenderSearch(0);
  await enterKeyword('ignored');
  await advanceSenderSearch(100);
  await enterKeyword('  current  ');
  await advanceSenderSearch(219);
  expect(searchSenders).toHaveBeenCalledTimes(1);
  await advanceSenderSearch(1);
  expect(searchSenders).toHaveBeenLastCalledWith(threadId, 'test', {
    q: 'current',
    cursor: undefined,
  });
  await act(async () =>
    finish({ items: [firstSender], nextCursor: 'old-page' }),
  );
  expect(find(senderRowId(firstSender))).toBeUndefined();
  await press(senderRowId(nextSender));
  expect(onChoose).toHaveBeenCalledTimes(1);
  expect(onChoose).toHaveBeenCalledWith(nextSender);
});

test('sender pagination retries the current cursor and keeps the earlier selection and order', async () => {
  jest.useFakeTimers();
  const renamed = { ...firstSender, displayName: '更新名称' };
  searchSenders
    .mockResolvedValueOnce({ items: [firstSender], nextCursor: 'next-senders' })
    .mockRejectedValueOnce(new MiaoxunApiError('timed out', { status: 503 }))
    .mockResolvedValueOnce({ items: [renamed, nextSender], nextCursor: null });
  const onChoose = jest.fn();
  await act(async () => renderer.update(senderFilter(onChoose, firstSender)));
  await advanceSenderSearch(0);
  expect(
    find(senderRowId(firstSender))?.props.accessibilityState.selected,
  ).toBe(true);
  await press('chat-search-sender-more');
  expect(
    find(senderRowId(firstSender))?.props.accessibilityState.selected,
  ).toBe(true);
  await press('chat-search-sender-retry');
  for (const call of [2, 3]) {
    expect(searchSenders).toHaveBeenNthCalledWith(call, threadId, 'test', {
      q: undefined,
      cursor: 'next-senders',
    });
  }
  expect(renderer.root.findByType(FlashList).props.data).toEqual([
    renamed,
    nextSender,
  ]);
  await press(senderRowId(firstSender));
  expect(onChoose).toHaveBeenCalledWith(renamed);
});

test('choosing and clearing a sender only changes the next explicit history search', async () => {
  jest.useFakeTimers();
  searchSenders.mockResolvedValue({ items: [firstSender], nextCursor: null });
  search.mockResolvedValue({ items: [], nextCursor: null });
  await enterKeyword('older');
  await press('chat-search-filter-sender');
  await advanceSenderSearch(0);
  await press(senderRowId(firstSender));
  expect(search).not.toHaveBeenCalled();
  await press('chat-search-submit');
  expect(search).toHaveBeenLastCalledWith(
    threadId,
    'test',
    expect.objectContaining({ q: 'older', senderUserId: firstSender.userId }),
    undefined,
  );
  await press('chat-search-filter-sender');
  await advanceSenderSearch(0);
  expect(
    find(senderRowId(firstSender))?.props.accessibilityState.selected,
  ).toBe(true);
  await press('chat-search-sender-clear');
  expect(search).toHaveBeenCalledTimes(1);
  await press('chat-search-submit');
  expect(search).toHaveBeenLastCalledWith(
    threadId,
    'test',
    expect.objectContaining({ q: 'older', senderUserId: undefined }),
    undefined,
  );
});
