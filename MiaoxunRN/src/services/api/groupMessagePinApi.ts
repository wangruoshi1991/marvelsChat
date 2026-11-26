import { request } from './http';

export type GroupMessagePinDuration = '24h' | '7d' | 'indefinite';

export type GroupMessagePinState = {
  revision: number;
  pin: {
    messageId: string;
    senderName: string;
    preview: string;
    pinnedAt: string;
    expiresAt: string | null;
  } | null;
  serverTime: string;
  canClearHiddenPin?: true;
  hiddenPinExpiresAt?: string;
};

const pinPath = (threadId: string) =>
  `/api/threads/${encodeURIComponent(threadId)}/group-pin`;

export const groupMessagePinApi = {
  get(threadId: string, token: string) {
    return request<GroupMessagePinState>(pinPath(threadId), { token });
  },

  set(
    threadId: string,
    input: {
      messageId: string;
      duration: GroupMessagePinDuration;
      baseRevision: number;
    },
    token: string,
  ) {
    return request<GroupMessagePinState>(pinPath(threadId), {
      token,
      method: 'PUT',
      body: input,
    });
  },

  clear(threadId: string, input: { baseRevision: number }, token: string) {
    return request<GroupMessagePinState>(pinPath(threadId), {
      token,
      method: 'DELETE',
      body: input,
    });
  },
};
