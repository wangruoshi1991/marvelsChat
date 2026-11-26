import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { useUnreadMentionNavigation } from '../src/features/messages/useUnreadMentionNavigation';
import {
  groupUnreadMentionApi,
  type GroupUnreadMentionState,
} from '../src/services/api/groupUnreadMentionApi';

jest.mock('../src/services/api/groupUnreadMentionApi', () => ({
  groupUnreadMentionApi: { first: jest.fn() },
}));

const first = jest.mocked(groupUnreadMentionApi.first);
const initial = {
  historyRevision: 2,
  target: { messageId: 'older-mention', unreadSequence: 7 },
};
const openTarget = jest.fn(async (_id: string, isAvailable: () => boolean) =>
  isAvailable(),
);
const markRead = jest.fn<Promise<void>, [number]>();
let tree: TestRenderer.ReactTestRenderer;
let navigation: ReturnType<typeof useUnreadMentionNavigation>;
const originalAppState = AppState.currentState;

function Harness({
  token = 'account-a',
  visible = '',
  unavailable = false,
  active = true,
}: {
  token?: string;
  visible?: string;
  unavailable?: boolean;
  active?: boolean;
}) {
  navigation = useUnreadMentionNavigation({
    historyScope: token + ':group:2',
    historyRevision: 2,
    threadId: 'group',
    token,
    canLocate: true,
    isActive: active,
    targetIsVisible: id => id === visible,
    isUnavailable: () => unavailable,
    openTarget,
    markRead,
  });
  return null;
}

beforeEach(() => {
  AppState.currentState = 'active';
  jest.clearAllMocks();
  first.mockReset();
  markRead.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => tree.unmount());
  AppState.currentState = originalAppState;
});

test('only the exact visible target acknowledges its bounded read position', async () => {
  first.mockResolvedValue(initial);
  await act(async () => {
    tree = TestRenderer.create(<Harness visible="latest-message" />);
  });
  expect(navigation.status).toBe('positioning');
  expect(openTarget).toHaveBeenCalledWith(
    'older-mention',
    expect.any(Function),
  );
  expect(markRead).not.toHaveBeenCalled();

  await act(async () => {
    tree.update(<Harness visible="older-mention" active={false} />);
  });
  expect(markRead).not.toHaveBeenCalled();
  await act(async () => tree.update(<Harness visible="older-mention" />));
  expect(navigation.status).toBe('ready');
  expect(markRead).toHaveBeenCalledTimes(1);
  expect(markRead).toHaveBeenCalledWith(7);
});

test('an unconfirmed write can be retried before looking up the next unread mention', async () => {
  first.mockResolvedValueOnce(initial).mockResolvedValueOnce({
    historyRevision: 2,
    target: { messageId: 'newer-mention', unreadSequence: 54 },
  });
  markRead.mockRejectedValueOnce(new Error('No read receipt'));
  await act(async () => {
    tree = TestRenderer.create(<Harness visible="older-mention" />);
  });
  expect(navigation.status).toBe('read-error');
  expect(first).toHaveBeenCalledTimes(1);

  await act(async () => navigation.confirmRead());
  expect(markRead.mock.calls).toEqual([[7], [7]]);
  expect(navigation.status).toBe('ready');
  await act(async () => navigation.locate());
  expect(navigation.status).toBe('positioning');
  expect(markRead.mock.calls).toEqual([[7], [7]]);
  await act(async () => tree.update(<Harness visible="newer-mention" />));
  expect(markRead.mock.calls).toEqual([[7], [7], [54]]);
});

test('a previous account cannot resolve an anchor or mark it read after switching', async () => {
  let resolveOld!: (result: GroupUnreadMentionState) => void;
  first.mockReturnValueOnce(
    new Promise(resolve => {
      resolveOld = resolve;
    }),
  );
  first.mockResolvedValueOnce({ historyRevision: 2, target: null });
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  await act(async () => tree.update(<Harness token="account-b" />));
  expect(navigation.status).toBe('empty');
  await act(async () => resolveOld(initial));
  expect(navigation.status).toBe('empty');
  expect(openTarget).not.toHaveBeenCalled();
  expect(markRead).not.toHaveBeenCalled();
});

test('a deleted or recalled target cannot be acknowledged if it appears later', async () => {
  first.mockResolvedValue(initial);
  await act(async () => {
    tree = TestRenderer.create(<Harness />);
  });
  expect(navigation.status).toBe('positioning');
  await act(async () =>
    tree.update(<Harness unavailable visible="older-mention" />),
  );
  expect(navigation.status).toBe('location-error');
  expect(markRead).not.toHaveBeenCalled();
});
