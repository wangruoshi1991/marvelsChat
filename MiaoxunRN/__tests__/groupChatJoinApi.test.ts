import { groupChatJoinApi } from '../src/services/api/groupChatJoinApi';
import { request } from '../src/services/api/http';
import {
  groupJoinQRCodePayload,
  parseGroupJoinQRCode,
} from '../src/services/groupJoinQRCode';

jest.mock('../src/services/api/http', () => ({ request: jest.fn() }));

const requestMock = jest.mocked(request);
const code = 'X_-0'.repeat(10) + 'abc';

beforeEach(() => requestMock.mockReset());

test('only extracts a complete Miaoxun group-join QR payload', () => {
  const payload = groupJoinQRCodePayload(code);
  expect(parseGroupJoinQRCode(` ${payload}\n`)).toBe(code);
  for (const bad of [
    code,
    `${payload}/`,
    `${payload}?title=group`,
    `${payload}#hash`,
    `${payload}=`,
    payload.slice(0, -1),
    payload.replace('miaoxun:', 'https:'),
    payload.replace('group-join', 'ai'),
  ]) {
    expect(parseGroupJoinQRCode(bad)).toBeNull();
  }
});

test('sends a QR credential only in authenticated preview and application bodies', async () => {
  const token = 'synthetic-token';
  requestMock.mockResolvedValue({} as never);

  await groupChatJoinApi.preview(code, token);
  await groupChatJoinApi.submit(code, token);
  await groupChatJoinApi.listMyRequests(token);
  await groupChatJoinApi.cancel('request/1', token);

  expect(requestMock.mock.calls).toEqual([
    ['/api/chat-group-join/preview', { method: 'POST', token, body: { code } }],
    [
      '/api/chat-group-join/requests',
      { method: 'POST', token, body: { code } },
    ],
    ['/api/chat-group-join/requests', { token }],
    [
      '/api/chat-group-join/requests/request%2F1/cancel',
      { method: 'POST', token },
    ],
  ]);
});

test('manager code and decision calls are scoped to the group and retain server errors', async () => {
  const token = 'synthetic-token';
  requestMock.mockResolvedValue({} as never);
  const conflict = { status: 409, code: 'GROUP_CONFLICT' };

  await groupChatJoinApi.readCode('group/1', token);
  await groupChatJoinApi.issueCode('group/1', token);
  await groupChatJoinApi.revokeCode('group/1', token);
  await groupChatJoinApi.listPending('group/1', token);
  requestMock.mockRejectedValueOnce(conflict);
  await expect(
    groupChatJoinApi.decide('group/1', 'pending/1', 'approve', token),
  ).rejects.toBe(conflict);

  expect(requestMock.mock.calls).toEqual([
    ['/api/chat-groups/group%2F1/join-code', { token }],
    ['/api/chat-groups/group%2F1/join-code', { method: 'POST', token }],
    ['/api/chat-groups/group%2F1/join-code', { method: 'DELETE', token }],
    ['/api/chat-groups/group%2F1/join-requests', { token }],
    [
      '/api/chat-groups/group%2F1/join-requests/pending%2F1/decision',
      { method: 'POST', token, body: { decision: 'approve' } },
    ],
  ]);
});
