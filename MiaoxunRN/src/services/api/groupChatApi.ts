import type { GroupChatRole, MessageDTO, ThreadDTO } from '../../models/api';
import { MiaoxunApiError, request } from './http';

export type { GroupChatRole } from '../../models/api';

export type GroupChatMemberDTO = {
  id: string;
  name: string;
  avatarText: string;
  nickname?: string | null;
  profileName?: string;
  mentionable?: boolean;
  mutedUntil?: string | null;
  aiId?: string;
};

export type GroupChatDetailsDTO = {
  id: string;
  title: string;
  announcement: string;
  announcementVersion?: number;
  announcementUnread?: boolean;
  revision: number;
  role: GroupChatRole;
  canDisband?: boolean;
  members: (GroupChatMemberDTO & { role: GroupChatRole })[];
  maxMembers: number;
};

type GroupChatChange = { baseRevision: number };

export type GroupMuteDuration = '10m' | '1h' | '24h' | '7d' | 'clear';

export type GroupChatLeaveResult = {
  ok: true;
  groupManagementRevision?: number;
};

export type CreateGroupChatInput = {
  title: string;
  memberUserIds: string[];
  idempotencyKey: string;
};

export type CreateGroupChatResult = {
  thread: ThreadDTO;
  messages: MessageDTO[];
};

export function groupMuteStateFromError(error: unknown) {
  if (
    !(error instanceof MiaoxunApiError) ||
    error.code !== 'GROUP_MEMBER_MUTED'
  )
    return undefined;
  const { mutedUntil, groupManagementRevision } = error.details ?? {};
  if (
    typeof mutedUntil !== 'string' ||
    !Number.isFinite(Date.parse(mutedUntil)) ||
    typeof groupManagementRevision !== 'number' ||
    !Number.isSafeInteger(groupManagementRevision) ||
    groupManagementRevision < 0
  )
    return undefined;
  return { groupMutedUntil: mutedUntil, groupManagementRevision };
}

const groupPath = (groupId: string) =>
  `/api/chat-groups/${encodeURIComponent(groupId)}`;

const memberPath = (groupId: string, userId: string) =>
  `${groupPath(groupId)}/members/${encodeURIComponent(userId)}`;

export const groupChatApi = {
  create(input: CreateGroupChatInput, token: string) {
    return request<CreateGroupChatResult>('/api/chat-groups?history=windowed', {
      method: 'POST',
      token,
      body: input,
    });
  },

  members(groupId: string, token: string) {
    return request<GroupChatMemberDTO[]>(`${groupPath(groupId)}/members`, {
      token,
    });
  },

  leave(groupId: string, token: string) {
    return request<GroupChatLeaveResult>(`${groupPath(groupId)}/membership`, {
      method: 'DELETE',
      token,
    });
  },

  disband(groupId: string, input: GroupChatChange, token: string) {
    return request<GroupChatLeaveResult>(`${groupPath(groupId)}/disband`, {
      method: 'DELETE',
      token,
      body: input,
    });
  },

  details(groupId: string, token: string) {
    return request<GroupChatDetailsDTO>(groupPath(groupId), { token });
  },

  updateDetails(
    groupId: string,
    input: GroupChatChange & { title?: string; announcement?: string },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(groupPath(groupId), {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  updateNickname(
    groupId: string,
    input: GroupChatChange & { nickname: string },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(`${groupPath(groupId)}/nickname`, {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  invite(
    groupId: string,
    input: GroupChatChange & { memberUserIds: string[] },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(`${groupPath(groupId)}/members`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  removeMember(
    groupId: string,
    userId: string,
    input: GroupChatChange,
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(memberPath(groupId, userId), {
      method: 'DELETE',
      token,
      body: input,
    });
  },

  setMemberRole(
    groupId: string,
    userId: string,
    input: GroupChatChange & { role: Exclude<GroupChatRole, 'owner'> },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(memberPath(groupId, userId), {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  setMemberMute(
    groupId: string,
    userId: string,
    input: GroupChatChange & { duration: GroupMuteDuration },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(`${memberPath(groupId, userId)}/mute`, {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  transferOwnership(
    groupId: string,
    input: GroupChatChange & { userId: string },
    token: string,
  ) {
    return request<GroupChatDetailsDTO>(`${groupPath(groupId)}/ownership`, {
      method: 'POST',
      token,
      body: input,
    });
  },
};
