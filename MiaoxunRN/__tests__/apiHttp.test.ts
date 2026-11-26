import {
  buildApiUrl,
  buildRealtimeUrl,
  MiaoxunApiError,
  isAuthSessionError,
  request,
  setAuthSessionExpiredHandler,
} from '../src/services/api/http';
import { messageApi } from '../src/services/api/messageApi';

const response = ({
  status,
  body,
  requestId = 'server-request-1',
}: {
  status: number;
  body: unknown;
  requestId?: string;
}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'x-request-id' ? requestId : null,
    },
    text: jest.fn(async () => JSON.stringify(body)),
  } as unknown as Response);

describe('API transport privacy and session handling', () => {
  const originalFetch = globalThis.fetch;
  let infoSpy: jest.SpyInstance;

  beforeEach(() => {
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    setAuthSessionExpiredHandler(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    infoSpy.mockRestore();
    setAuthSessionExpiredHandler(null);
  });

  test('builds every API request from an explicit canonical path', () => {
    expect(buildApiUrl('/api/health')).toBe('http://127.0.0.1:4390/api/health');
    expect(buildRealtimeUrl('/api/realtime')).toBe(
      'ws://127.0.0.1:4390/api/realtime',
    );
    expect(() => buildApiUrl('/health')).toThrow('must start with /api');
    expect(() => buildApiUrl('api/map/style')).toThrow('must start with /api');
  });

  test('network logs contain structure but no user-authored text', async () => {
    globalThis.fetch = jest.fn(async () =>
      response({
        status: 200,
        body: {
          data: {
            id: 'message-1',
            content: 'private response text',
          },
        },
      }),
    ) as jest.Mock;

    await request('/api/threads/thread-1/messages', {
      method: 'POST',
      token: 'secret-session-token',
      body: {
        content: 'private request text',
        prompt: 'private agent prompt',
      },
    });

    const logs = JSON.stringify(infoSpy.mock.calls);
    expect(logs).toContain('content');
    expect(logs).toContain('prompt');
    expect(logs).not.toContain('private request text');
    expect(logs).not.toContain('private response text');
    expect(logs).not.toContain('secret-session-token');
  });

  test('group mentions send explicit UTF-16 ranges in the body and preserve the structured failure code', async () => {
    const fetchMock = jest.fn(
      async (_url: string | URL | Request, _options?: RequestInit) =>
        response({
          status: 409,
          body: {
            error: {
              message: '提及的成员或昵称已变化，请重新选择。',
              details: { code: 'GROUP_MENTION_INVALID' },
            },
          },
        }),
    );
    globalThis.fetch = fetchMock;
    const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const spans = [{ userId, start: 3, end: 6 }];
    await expect(
      messageApi.sendMessage(
        'group-thread',
        '😀 @小乔',
        'token',
        null,
        null,
        undefined,
        45000,
        [],
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        spans,
      ),
    ).rejects.toMatchObject({ status: 409, code: 'GROUP_MENTION_INVALID' });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      content: '😀 @小乔',
      contextRefs: [],
      mentions: spans,
    });
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(userId);
  });

  test('moderator recall sends an explicit mode and verifies the returned message scope', async () => {
    const target = {
      id: 'target',
      threadId: 'group-thread',
      senderType: 'user',
      senderName: 'Group member',
      content: '',
      recalledAt: '2026-11-25T10:00:00.000Z',
      metadata: { groupModeratedRecall: true },
    };
    const receipt = (body: unknown) =>
      response({ status: 200, body: { data: body } });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(receipt({ message: target }))
      .mockResolvedValueOnce(receipt({ message: target }))
      .mockResolvedValueOnce(
        receipt({ message: { ...target, threadId: 'other-group' } }),
      );
    globalThis.fetch = fetchMock;

    await expect(
      messageApi.recallMessage(
        target.threadId,
        target.id,
        'token',
        'moderation',
      ),
    ).resolves.toEqual({ message: target });
    await expect(
      messageApi.recallMessage(target.threadId, target.id, 'token'),
    ).resolves.toEqual({ message: target });
    const endpoint =
      'http://127.0.0.1:4390/api/threads/group-thread/messages/target/recall';
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      endpoint,
      expect.objectContaining({
        method: 'POST',
        body: '{"mode":"moderation"}',
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      endpoint,
      expect.objectContaining({ method: 'POST', body: undefined }),
    );
    await expect(
      messageApi.recallMessage(
        target.threadId,
        target.id,
        'token',
        'moderation',
      ),
    ).rejects.toThrow('GROUP_MODERATED_RECALL_INVALID_RECEIPT');
  });

  test('searches with filters alone, combines keyword and filters, and keeps search data out of logs', async () => {
    const threadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const senderUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const filters = {
      startAt: '2026-11-24T16:00:00.000Z',
      endBefore: '2026-11-25T16:00:00.000Z',
      senderUserId,
      attachmentKind: 'image' as const,
    };
    const fetchMock = jest.fn(async () =>
      response({
        status: 200,
        body: { data: { items: [], nextCursor: null } },
      }),
    );
    globalThis.fetch = fetchMock;

    await expect(
      messageApi.searchHistory(threadId, 'token', {}),
    ).rejects.toThrow('聊天记录搜索条件无效');
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(
      messageApi.searchHistory(threadId, 'token', filters),
    ).resolves.toEqual({ items: [], nextCursor: null });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `http://127.0.0.1:4390/api/threads/${threadId}/messages/search`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(filters),
      }),
    );
    await messageApi.searchHistory(
      threadId,
      'token',
      { ...filters, q: ' private-text ' },
      'older_page',
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `http://127.0.0.1:4390/api/threads/${threadId}/messages/search`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          q: 'private-text',
          ...filters,
          cursor: 'older_page',
        }),
      }),
    );
    await messageApi.searchHistory(threadId, 'token', 'legacy search');
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `http://127.0.0.1:4390/api/threads/${threadId}/messages/search`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ q: 'legacy search' }),
      }),
    );
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain('private-text');
  });

  test('searches visible group senders and redacts query and cursor from logs', async () => {
    const threadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const senders = {
      items: [
        {
          userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          displayName: 'Private sender',
        },
      ],
      nextCursor: 'next_senders',
    };
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(response({ status: 200, body: { data: senders } }))
      .mockResolvedValueOnce(
        response({
          status: 200,
          body: { data: { items: [{}], nextCursor: null } },
        }),
      );
    globalThis.fetch = fetchMock;

    await expect(
      messageApi.searchHistorySenders(threadId, 'token'),
    ).resolves.toEqual(senders);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `http://127.0.0.1:4390/api/threads/${threadId}/messages/search/senders`,
      expect.objectContaining({ method: 'GET' }),
    );
    await expect(
      messageApi.searchHistorySenders(threadId, 'token', {
        q: ' Private sender ',
        cursor: 'next_senders',
      }),
    ).rejects.toThrow('无效的聊天记录发送人列表');
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.searchParams.get('q')).toBe('Private sender');
    expect(url.searchParams.get('cursor')).toBe('next_senders');
    const logs = JSON.stringify(infoSpy.mock.calls);
    expect(logs).not.toContain('Private');
    expect(logs).not.toContain('next_senders');
  });

  test('batch deletion requires distinct IDs and a result for each submitted message', async () => {
    const threadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const first = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const second = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const results = [
      { messageId: first, status: 'deleted' },
      { messageId: second, status: 'unavailable' },
    ];
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        response({ status: 200, body: { data: { results } } }),
      )
      .mockResolvedValueOnce(
        response({
          status: 200,
          body: { data: { results: [...results].reverse() } },
        }),
      );
    globalThis.fetch = fetchMock;

    await expect(
      messageApi.batchDeleteMessages(
        threadId,
        [first, first.toUpperCase()],
        'token',
      ),
    ).rejects.toThrow('不同的聊天消息');
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(
      messageApi.batchDeleteMessages(threadId, [first, second], 'token'),
    ).resolves.toEqual({ results });
    expect(fetchMock).toHaveBeenCalledWith(
      `http://127.0.0.1:4390/api/threads/${threadId}/messages/batch-delete`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ messageIds: [first, second] }),
      }),
    );
    await expect(
      messageApi.batchDeleteMessages(threadId, [first, second], 'token'),
    ).rejects.toThrow('批量删除结果无效');
  });

  test('merged forwarding checks the authenticated post receipt and fetches ordered detail from the destination copy', async () => {
    const sourceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const destinationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const key = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const messageIds = [
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    ];
    const resultId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const receipt = {
      id: resultId,
      threadId: destinationId,
      clientMessageId: key,
      metadata: { forwarded: true, mergedForward: { itemCount: 2 } },
    };
    const items = [
      {
        senderName: 'Peer',
        content: 'First',
        createdAt: null,
        attachments: [],
      },
      {
        senderName: 'User',
        content: 'Second',
        createdAt: null,
        attachments: [],
      },
    ];
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        response({ status: 201, body: { data: { messages: [receipt] } } }),
      )
      .mockResolvedValueOnce(
        response({
          status: 200,
          body: { data: { messages: [{ ...receipt, threadId: sourceId }] } },
        }),
      )
      .mockResolvedValueOnce(
        response({ status: 200, body: { data: { items } } }),
      )
      .mockResolvedValueOnce(
        response({ status: 200, body: { data: { items: [items[0]] } } }),
      );
    globalThis.fetch = fetchMock;

    const post = (ids = messageIds) =>
      messageApi.forwardMergedMessages(
        sourceId,
        ids,
        'session',
        destinationId,
        key,
      );
    await expect(
      post([messageIds[0], messageIds[0].toUpperCase()]),
    ).rejects.toThrow('请求无效');
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(post()).resolves.toEqual({ messages: [receipt] });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `http://127.0.0.1:4390/api/threads/${sourceId}/messages/forward-merged`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          messageIds,
          targetThreadId: destinationId,
          clientMessageId: key,
        }),
      }),
    );
    await expect(post()).rejects.toThrow('转发确认');
    const details = () =>
      messageApi.mergedForwardDetails(destinationId, resultId, 'peer-session');
    await expect(details()).resolves.toEqual({ items });
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `http://127.0.0.1:4390/api/threads/${destinationId}/messages/${resultId}/merged-forward`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer peer-session',
        }),
      }),
    );
    await expect(details()).rejects.toThrow('聊天记录读取结果无效');
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain('Second');
  });

  test('401 expires the active session but 403 remains an authorization error', async () => {
    const onExpired = jest.fn(async () => undefined);
    setAuthSessionExpiredHandler(onExpired);
    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        response({
          status: 401,
          body: { error: { message: 'Invalid session' } },
        }),
      )
      .mockResolvedValueOnce(
        response({
          status: 403,
          body: { error: { message: 'Permission denied' } },
        }),
      ) as jest.Mock;

    await expect(
      request('/api/me', { token: 'session-1' }),
    ).rejects.toMatchObject({
      status: 401,
      requestId: 'server-request-1',
    });
    await expect(
      request('/api/admin/users', { token: 'session-1' }),
    ).rejects.toMatchObject({ status: 403 });

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledWith({
      token: 'session-1',
      requestId: 'server-request-1',
    });
    expect(
      isAuthSessionError(new MiaoxunApiError('expired', { status: 401 })),
    ).toBe(true);
    expect(
      isAuthSessionError(new MiaoxunApiError('forbidden', { status: 403 })),
    ).toBe(false);
  });

  test('response body failures remain explicit network errors', async () => {
    const failedResponse = response({ status: 200, body: { data: {} } });
    failedResponse.text = jest.fn(async () => {
      throw new TypeError('response stream failed');
    });
    globalThis.fetch = jest.fn(async () => failedResponse) as jest.Mock;

    await expect(request('/api/health')).rejects.toMatchObject({
      isNetworkError: true,
      isTimeout: false,
    });
  });

  test('preserves retrieval safety errors and their explicit retry policy', async () => {
    globalThis.fetch = jest.fn(async () =>
      response({
        status: 409,
        body: {
          error: {
            code: 'retrieval_unknown_charge_no_retry',
            message: '本次操作需要人工确认',
            retryable: false,
          },
        },
      }),
    );
    await expect(
      request('/api/station/media-retrieval/search', { token: 'session-1' }),
    ).rejects.toMatchObject({
      code: 'retrieval_unknown_charge_no_retry',
      retryable: false,
      status: 409,
    });
  });

  test.each(['unexpected text', 1, true, [], null])(
    'invalid JSON envelope %p remains an explicit API error',
    async body => {
      globalThis.fetch = jest.fn(async () => response({ status: 200, body }));
      await expect(request('/api/me')).rejects.toMatchObject({
        name: 'MiaoxunApiError',
        message: '后端响应格式无效。',
        status: 200,
        requestId: 'server-request-1',
      });
    },
  );

  test('scalar error responses preserve HTTP status and request ID', async () => {
    globalThis.fetch = jest.fn(async () =>
      response({ status: 502, body: 'Bad Gateway' }),
    );
    await expect(request('/api/me')).rejects.toMatchObject({
      name: 'MiaoxunApiError',
      status: 502,
      requestId: 'server-request-1',
    });
  });

  test('request timeout covers reading the response body', async () => {
    jest.useFakeTimers();
    try {
      globalThis.fetch = jest.fn(async (_url, options) => {
        const signal = (options as RequestInit).signal as AbortSignal;
        const stalledResponse = response({ status: 200, body: { data: {} } });
        stalledResponse.text = jest.fn(
          () =>
            new Promise<string>((_resolve, reject) => {
              signal.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
              });
            }),
        );
        return stalledResponse;
      }) as jest.Mock;

      const pending = request('/api/health', { timeoutMs: 10 });
      const observedResult = pending.catch((error: unknown) => error);
      await Promise.resolve();
      await jest.advanceTimersByTimeAsync(10);

      await expect(observedResult).resolves.toMatchObject({
        isNetworkError: true,
        isTimeout: true,
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
