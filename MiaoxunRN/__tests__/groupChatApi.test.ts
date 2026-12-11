import { request } from '../src/services/api/http';
import { groupChatApi } from '../src/services/api/groupChatApi';

jest.mock('../src/services/api/http', () => ({ request: jest.fn() }));

const requestMock = jest.mocked(request);

describe('group chat API contract', () => {
  beforeEach(() => requestMock.mockReset());

  test('creates a group with the established idempotency contract', async () => {
    requestMock.mockResolvedValue({
      data: { thread: { id: 'thread' }, messages: [] },
    } as never);
    const payload = {
      title: '周末计划',
      memberUserIds: ['friend-1', 'friend-2'],
      idempotencyKey: '6d0c8f4c-8a12-4fd0-9f13-4f803243aaa1',
    };

    await groupChatApi.create(payload, 'token');

    expect(requestMock).toHaveBeenCalledWith(
      '/api/chat-groups?history=windowed',
      {
        method: 'POST',
        token: 'token',
        body: payload,
      },
    );
  });

  test('reads members and leaves by group id', async () => {
    requestMock.mockResolvedValue([] as never);
    await groupChatApi.members('group-1', 'token');
    expect(requestMock).toHaveBeenLastCalledWith(
      '/api/chat-groups/group-1/members',
      { token: 'token' },
    );

    requestMock.mockResolvedValue({ ok: true } as never);
    await groupChatApi.leave('group-1', 'token');
    expect(requestMock).toHaveBeenLastCalledWith(
      '/api/chat-groups/group-1/membership',
      { method: 'DELETE', token: 'token' },
    );
  });

  test('disbands a group with the revision shown to the owner', async () => {
    const result = { ok: true, groupManagementRevision: 8 };
    requestMock.mockResolvedValue(result);
    await expect(
      groupChatApi.disband('group/1', { baseRevision: 7 }, 'token'),
    ).resolves.toBe(result);
    expect(requestMock).toHaveBeenCalledWith(
      '/api/chat-groups/group%2F1/disband',
      {
        method: 'DELETE',
        token: 'token',
        body: { baseRevision: 7 },
      },
    );
  });

  test('reads and updates the canonical group profile with revisioned actions', async () => {
    const details = {
      id: 'group/1',
      title: '周末计划',
      announcement: '周六集合',
      revision: 8,
      role: 'owner',
      members: [],
      maxMembers: 50,
    };
    requestMock.mockResolvedValue(details as never);
    const token = 'token';
    const input = { baseRevision: 7 };

    await expect(groupChatApi.details('group/1', token)).resolves.toBe(details);
    await groupChatApi.updateDetails(
      'group/1',
      { ...input, title: '周末计划' },
      token,
    );
    await groupChatApi.invite(
      'group/1',
      { ...input, memberUserIds: ['friend'] },
      token,
    );
    await groupChatApi.removeMember('group/1', 'user/1', input, token);
    await groupChatApi.setMemberRole(
      'group/1',
      'user/1',
      { ...input, role: 'admin' },
      token,
    );
    await groupChatApi.transferOwnership(
      'group/1',
      { ...input, userId: 'friend' },
      token,
    );

    expect(requestMock.mock.calls).toEqual([
      ['/api/chat-groups/group%2F1', { token }],
      [
        '/api/chat-groups/group%2F1',
        { method: 'PATCH', token, body: { ...input, title: '周末计划' } },
      ],
      [
        '/api/chat-groups/group%2F1/members',
        {
          method: 'POST',
          token,
          body: { ...input, memberUserIds: ['friend'] },
        },
      ],
      [
        '/api/chat-groups/group%2F1/members/user%2F1',
        { method: 'DELETE', token, body: input },
      ],
      [
        '/api/chat-groups/group%2F1/members/user%2F1',
        { method: 'PATCH', token, body: { ...input, role: 'admin' } },
      ],
      [
        '/api/chat-groups/group%2F1/ownership',
        { method: 'POST', token, body: { ...input, userId: 'friend' } },
      ],
    ]);
  });

  test('sets or clears only the authenticated member nickname through the revisioned route', async () => {
    requestMock.mockResolvedValue({} as never);
    await groupChatApi.updateNickname(
      'group/1',
      { baseRevision: 5, nickname: '小乔' },
      'token',
    );
    await groupChatApi.updateNickname(
      'group/1',
      { baseRevision: 6, nickname: '' },
      'token',
    );

    expect(requestMock.mock.calls).toEqual([
      [
        '/api/chat-groups/group%2F1/nickname',
        {
          method: 'PATCH',
          token: 'token',
          body: { baseRevision: 5, nickname: '小乔' },
        },
      ],
      [
        '/api/chat-groups/group%2F1/nickname',
        {
          method: 'PATCH',
          token: 'token',
          body: { baseRevision: 6, nickname: '' },
        },
      ],
    ]);
  });

  test('preserves the error code and details from a rejected mutation', async () => {
    const conflict = {
      status: 409,
      code: 'GROUP_STATE_CHANGED',
      details: { revision: 9 },
    };
    requestMock.mockRejectedValueOnce(conflict);
    await expect(
      groupChatApi.updateDetails(
        'group-1',
        {
          baseRevision: 7,
          title: '群聊名称',
        },
        'token',
      ),
    ).rejects.toBe(conflict);
  });
});
