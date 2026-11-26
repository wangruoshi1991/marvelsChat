import { request } from './http';

export type GroupAnnouncementState = {
  version: number;
  content: string;
  updatedAt: string | null;
  needsConfirmation: boolean;
  confirmed: boolean;
  confirmation?: { confirmedCount: number; memberCount: number };
};

const announcementPath = (groupId: string) =>
  `/api/chat-groups/${encodeURIComponent(groupId)}/announcement`;

export const groupAnnouncementApi = {
  get(groupId: string, token: string) {
    return request<GroupAnnouncementState>(announcementPath(groupId), {
      token,
    });
  },
  confirmRead(groupId: string, body: { version: number }, token: string) {
    return request<GroupAnnouncementState>(
      `${announcementPath(groupId)}/read`,
      {
        token,
        method: 'POST',
        body,
      },
    );
  },
};
