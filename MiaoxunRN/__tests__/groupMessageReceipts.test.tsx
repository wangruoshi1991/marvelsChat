import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';
import { useGroupMessageReceipts } from '../src/features/messages/useGroupMessageReceipts';
import type {
  ChatMessage,
  ChatThread,
} from '../src/features/session/sessionTypes';
import * as api from '../src/services/api/groupMessageReceiptApi';
import { request } from '../src/services/api/http';

jest.mock('../src/services/api/http', () => ({ request: jest.fn() }));

const uuid = (suffix: number) =>
  `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
const userId = uuid(1);
const peer = uuid(2);
const threadId = uuid(3);
const preference = { shareReadReceipts: false, preferenceRevision: 0 };
const sharing = { shareReadReceipts: true, preferenceRevision: 1 };
const defaultViewport = {};
const message = (
  id: number,
  senderUserId = peer,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id: uuid(id),
  threadId,
  senderType: 'user',
  senderName: 'QA',
  content: 'Group receipt QA',
  metadata: { senderUserId },
  ...extra,
});
const thread = (messages: ChatMessage[]): ChatThread => ({
  id: threadId,
  title: 'QA',
  kind: 'group',
  groupId: uuid(9),
  groupMembershipStatus: 'active',
  pinned: false,
  avatarText: 'Q',
  lastContent: '',
  unreadCount: 0,
  messages,
});

let tree: Renderer.ReactTestRenderer | undefined;
let value: ReturnType<typeof useGroupMessageReceipts>;
let changeAppState: (state: AppStateStatus) => void;
type Props = Parameters<typeof useGroupMessageReceipts>[0];
function Harness(props: Props) {
  value = useGroupMessageReceipts(props);
  return null;
}
const render = async (
  messages: ChatMessage[],
  overrides: Partial<Props> = {},
) => {
  const element = (
    <Harness
      thread={thread(messages)}
      messages={messages}
      token="qa"
      currentUserId={userId}
      availability={{ version: 1 }}
      active
      timelineActive
      viewportScope={defaultViewport}
      activeMembership
      {...overrides}
    />
  );
  await act(async () => {
    if (tree) tree.update(element);
    else tree = Renderer.create(element);
  });
};
const callback = (ids: string[]) =>
  act(async () => {
    value.reportVisible(ids);
  });
const tick = (ms = 5000) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(AppState, 'currentState', {
    configurable: true,
    value: 'active',
  });
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event, handler) => {
      changeAppState = handler;
      return { remove: jest.fn() };
    });
  jest
    .spyOn(api, 'acknowledgeGroupReceipts')
    .mockImplementation(async (_id, delivered, read, revision) => ({
      ...(revision === undefined ? preference : sharing),
      acknowledgedDeliveredMessageIds: delivered,
      acknowledgedReadMessageIds: read,
    }));
  jest.spyOn(api, 'loadGroupReceiptPreference').mockResolvedValue(preference);
  jest.spyOn(api, 'updateGroupReceiptPreference').mockResolvedValue(sharing);
  jest.spyOn(api, 'loadGroupMessageReceipts').mockResolvedValue([]);
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useRealTimers();
});

test('uses committed own rows for status and another member’s valid rows for delivery only', async () => {
  const own = message(20, userId);
  const peerMessage = message(21);
  await render([
    own,
    peerMessage,
    message(22, peer, { threadId: uuid(1000) }),
    message(23, peer, { localStatus: 'sending' }),
    message(24, peer, { recalledAt: '2026-11-26' }),
    message(25, peer, { deletedAt: '2026-11-26' }),
    message(26, peer, { metadata: {} }),
  ]);
  await callback([peerMessage.id]);
  expect(api.loadGroupMessageReceipts).toHaveBeenCalledWith(
    threadId,
    [own.id],
    'qa',
  );
  expect(api.acknowledgeGroupReceipts).toHaveBeenCalledTimes(1);
  expect(api.acknowledgeGroupReceipts).toHaveBeenCalledWith(
    threadId,
    [peerMessage.id],
    [],
    undefined,
    'qa',
  );
});

test('batches catch-up delivery while keeping historical loads separate from new consent observations', async () => {
  const loaded = Array.from({ length: 115 }, (_, index) =>
    message(100 + index),
  );
  await render(loaded);
  const requests = jest.mocked(api.acknowledgeGroupReceipts).mock.calls;
  expect(requests.map(call => call[1].length)).toEqual([50, 50, 15]);
  expect(new Set(requests.flatMap(call => call[1])).size).toBe(115);
  expect(requests.some(call => call[2].length)).toBe(false);
  await act(async () => value.setSharing(true));
  expect(api.updateGroupReceiptPreference).toHaveBeenCalledWith(
    threadId,
    true,
    0,
    'qa',
  );
  expect(api.acknowledgeGroupReceipts).toHaveBeenCalledTimes(3);
  await callback([loaded[0].id]);
  await tick(350);
  expect(api.acknowledgeGroupReceipts).toHaveBeenLastCalledWith(
    threadId,
    [],
    [loaded[0].id],
    1,
    'qa',
  );
  await callback([loaded[0].id]);
  await tick(350);
  expect(api.acknowledgeGroupReceipts).toHaveBeenCalledTimes(4);
});

test('blocks read candidates in overlays and invalidates old generation on withdrawal', async () => {
  const incoming = message(70);
  const ack = jest.mocked(api.acknowledgeGroupReceipts);
  const loadPreference = jest.mocked(api.loadGroupReceiptPreference);
  loadPreference.mockResolvedValue(sharing);
  ack.mockResolvedValueOnce({
    ...sharing,
    acknowledgedDeliveredMessageIds: [incoming.id],
    acknowledgedReadMessageIds: [],
  });
  await render([incoming]);
  await render([incoming], { timelineActive: false });
  await callback([incoming.id]);
  await tick(350);
  expect(ack).toHaveBeenCalledTimes(1);
  await render([incoming]);
  ack.mockResolvedValueOnce({
    shareReadReceipts: false,
    preferenceRevision: 2,
    acknowledgedDeliveredMessageIds: [],
    acknowledgedReadMessageIds: [],
  });
  await tick(349);
  expect(ack).toHaveBeenCalledTimes(1);
  await tick(1);
  expect(ack).toHaveBeenLastCalledWith(threadId, [], [incoming.id], 1, 'qa');
  await callback([incoming.id]);
  expect(ack).toHaveBeenCalledTimes(2);
  expect(value.preference).toEqual({
    shareReadReceipts: false,
    preferenceRevision: 2,
  });
  loadPreference.mockResolvedValueOnce({
    shareReadReceipts: true,
    preferenceRevision: 3,
  });
  await tick(10000);
  expect(ack).toHaveBeenCalledTimes(2);
  await tick(350);
  expect(ack).toHaveBeenLastCalledWith(threadId, [], [incoming.id], 3, 'qa');
});

test('removes withdrawn and failed counts, and drops outstanding responses on session change', async () => {
  const own = message(60, userId);
  const status = jest.mocked(api.loadGroupMessageReceipts);
  const receipt = {
    messageId: own.id,
    recipientCount: 2,
    deliveredCount: 1,
    readCount: 1,
  };
  status.mockResolvedValueOnce([receipt]);
  await render([own]);
  expect(value.receipts[own.id]?.readCount).toBe(1);
  status.mockResolvedValueOnce([{ ...receipt, readCount: 0 }]);
  await tick();
  expect(value.receipts[own.id]?.readCount).toBe(0);
  status.mockRejectedValueOnce(new Error('offline'));
  await tick();
  expect(value.receipts[own.id]).toBeUndefined();
  expect(value.syncError).toBe(true);
  let resolve: ((value: api.GroupMessageReceipt[]) => void) | undefined;
  status.mockReturnValueOnce(
    new Promise(done => {
      resolve = done;
    }),
  );
  await tick();
  await render([own], { token: 'different-session', availability: undefined });
  await act(async () => resolve?.([receipt]));
  expect(value.receipts[own.id]).toBeUndefined();
  expect(value.supported).toBe(false);
  await act(async () => changeAppState('background'));
});

test('leaves opt-in unknown after a preference failure until authoritative retry', async () => {
  const loadPreference = jest.mocked(api.loadGroupReceiptPreference);
  loadPreference.mockRejectedValueOnce(new Error('network error'));
  await render([]);
  expect(value.preferenceError).toBe(true);
  expect(value.preference).toBeUndefined();
  await act(async () => value.retryPreference());
  expect(value.preference).toEqual(preference);
  expect(value.preferenceError).toBe(false);
});

test('requires a full visible dwell after cold-open consent and cancels messages that scroll out', async () => {
  const leaving = message(70);
  const staying = message(71);
  const ack = jest.mocked(api.acknowledgeGroupReceipts);
  const loadPreference = jest.mocked(api.loadGroupReceiptPreference);
  let settle: ((next: api.GroupReceiptPreference) => void) | undefined;
  let confirmDelivery: (() => void) | undefined;
  loadPreference.mockReturnValueOnce(
    new Promise(resolve => {
      settle = resolve;
    }),
  );
  ack.mockImplementationOnce(
    (_id, delivered) =>
      new Promise(resolve => {
        confirmDelivery = () =>
          resolve({
            ...sharing,
            acknowledgedDeliveredMessageIds: delivered,
            acknowledgedReadMessageIds: [],
          });
      }),
  );
  await render([leaving, staying]);
  await callback([leaving.id, staying.id]);
  await tick(350);
  await act(async () => settle?.(sharing));
  await act(async () => confirmDelivery?.());
  await tick(10);
  await callback([staying.id]);
  await tick(339);
  expect(ack).toHaveBeenCalledTimes(1);
  await tick(1);
  expect(ack).toHaveBeenCalledTimes(2);
  expect(ack).toHaveBeenLastCalledWith(threadId, [], [staying.id], 1, 'qa');
});

test('does not publish a dwell from an old session or an old history window', async () => {
  const incoming = message(72);
  const ack = jest.mocked(api.acknowledgeGroupReceipts);
  jest.mocked(api.loadGroupReceiptPreference).mockResolvedValue(sharing);
  ack.mockResolvedValueOnce({
    ...sharing,
    acknowledgedDeliveredMessageIds: [incoming.id],
    acknowledgedReadMessageIds: [],
  });
  const initialViewport = { key: 'live' };
  await render([incoming], { viewportScope: initialViewport });
  await callback([incoming.id]);
  await tick(349);
  await render([incoming], { viewportScope: { key: 'search' } });
  await render([incoming], { viewportScope: { key: 'live' } });
  await act(async () => value.reportVisible([incoming.id], initialViewport));
  await tick(350);
  expect(ack.mock.calls.every(call => !call[2].length)).toBe(true);
  await callback([incoming.id]);
  await tick(349);
  await render([incoming], {
    token: 'next-qa',
    viewportScope: { key: 'next-qa' },
  });
  await tick(1);
  expect(ack.mock.calls.every(call => !call[2].length)).toBe(true);
});

test('rejects impossible aggregate counters and never accepts an out-of-batch acknowledgement', async () => {
  jest.restoreAllMocks();
  const mockRequest = jest.mocked(request);
  mockRequest.mockResolvedValueOnce({
    receipts: [
      {
        messageId: uuid(51),
        recipientCount: 1,
        deliveredCount: 1,
        readCount: 2,
      },
    ],
  });
  await expect(
    api.loadGroupMessageReceipts(threadId, [uuid(51)], 'qa'),
  ).rejects.toThrow();
  mockRequest.mockResolvedValueOnce({
    ...sharing,
    acknowledgedDeliveredMessageIds: [],
    acknowledgedReadMessageIds: [uuid(99)],
  });
  await expect(
    api.acknowledgeGroupReceipts(threadId, [], [uuid(51)], 1, 'qa'),
  ).rejects.toThrow();
});
