import { request } from './http';

export type GroupUnreadMentionState = {
  historyRevision: number;
  target: { messageId: string; unreadSequence: number } | null;
};

export const groupUnreadMentionApi = {
  first(threadId: string, token: string) {
    return request<GroupUnreadMentionState>(
      `/api/threads/${encodeURIComponent(threadId)}/unread-mentions/first`,
      { token },
    );
  },
};
