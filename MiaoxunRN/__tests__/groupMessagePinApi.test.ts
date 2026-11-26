import {
  groupMessagePinApi,
  GroupMessagePinState,
} from '../src/services/api/groupMessagePinApi';
import { request } from '../src/services/api/http';

jest.mock('../src/services/api/http', () => ({ request: jest.fn() }));

const requestMock = jest.mocked(request);

beforeEach(() => requestMock.mockReset());

test('group pin reads and writes use the authenticated thread path and return server state', async () => {
  const token = 'test-token';
  const threadId = 'group/account';
  const put = {
    messageId: 'message-copy',
    duration: '24h',
    baseRevision: 0,
  } as const;
  const pinState: GroupMessagePinState = {
    revision: 1,
    pin: {
      messageId: put.messageId,
      senderName: 'Group member',
      preview: 'Pinned text',
      pinnedAt: '2026-11-25T01:00:00.000Z',
      expiresAt: '2026-11-26T01:00:00.000Z',
    },
    serverTime: '2026-11-25T01:00:00.000Z',
  };
  const noPinState: GroupMessagePinState = {
    revision: 2,
    pin: null,
    serverTime: '2026-11-25T01:10:00.000Z',
  };
  requestMock
    .mockResolvedValueOnce(pinState)
    .mockResolvedValueOnce(pinState)
    .mockResolvedValueOnce(noPinState);

  await expect(groupMessagePinApi.get(threadId, token)).resolves.toEqual(
    pinState,
  );
  await expect(groupMessagePinApi.set(threadId, put, token)).resolves.toEqual(
    pinState,
  );
  await expect(
    groupMessagePinApi.clear(
      threadId,
      { baseRevision: pinState.revision },
      token,
    ),
  ).resolves.toEqual(noPinState);

  expect(requestMock.mock.calls).toEqual([
    ['/api/threads/group%2Faccount/group-pin', { token }],
    [
      '/api/threads/group%2Faccount/group-pin',
      { token, method: 'PUT', body: put },
    ],
    [
      '/api/threads/group%2Faccount/group-pin',
      { token, method: 'DELETE', body: { baseRevision: 1 } },
    ],
  ]);
});

test('group pin writes preserve revision conflicts for UI reconciliation', async () => {
  const conflict = { status: 409, code: 'GROUP_PIN_CHANGED' };
  requestMock.mockRejectedValueOnce(conflict);
  await expect(
    groupMessagePinApi.clear('group-thread', { baseRevision: 1 }, 'test-token'),
  ).rejects.toBe(conflict);
});
