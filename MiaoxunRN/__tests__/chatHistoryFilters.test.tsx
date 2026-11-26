import React from 'react';
import { TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ChatHistorySearch } from '../src/features/messages/ChatHistorySearch';
import {
  historyDateBounds,
  historyDateLabel,
} from '../src/features/messages/ChatHistoryDateFilter';
import type { MessageDTO } from '../src/models/api';
import { messageApi } from '../src/services/api/messageApi';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/messageApi', () => ({
  messageApi: { searchHistory: jest.fn(), searchHistorySenders: jest.fn() },
}));

const search = jest.mocked(messageApi.searchHistory);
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

beforeEach(async () => {
  jest.resetAllMocks();
  await act(async () => {
    renderer = Renderer.create(screen());
  });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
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
