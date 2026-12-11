import { request } from './http';

export { groupJoinQRCodePayload } from '../groupJoinQRCode';

export type GroupJoinRequestDTO = {
  id: string;
  groupTitle: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  threadId: string | null;
};

export type GroupJoinManagerRequestDTO = GroupJoinRequestDTO & {
  applicant: { id: string; displayName: string };
};

export type GroupJoinTaskApprovalDTO = GroupJoinManagerRequestDTO & {
  groupId: string;
};

export type GroupJoinCodeStatusDTO = {
  active: boolean;
  expiresAt: string | null;
};

export type GroupJoinIssuedCodeDTO = {
  code: string;
  expiresAt: string;
};

export type GroupJoinDecision = 'approve' | 'reject';

const applicantPath = '/api/chat-group-join';
const managerPath = (groupId: string, action: 'join-code' | 'join-requests') =>
  `/api/chat-groups/${encodeURIComponent(groupId)}/${action}`;

export const groupChatJoinApi = {
  readCode(groupId: string, token: string) {
    return request<GroupJoinCodeStatusDTO>(managerPath(groupId, 'join-code'), {
      token,
    });
  },

  issueCode(groupId: string, token: string) {
    return request<GroupJoinIssuedCodeDTO>(managerPath(groupId, 'join-code'), {
      token,
      method: 'POST',
    });
  },

  revokeCode(groupId: string, token: string) {
    return request<GroupJoinCodeStatusDTO>(managerPath(groupId, 'join-code'), {
      token,
      method: 'DELETE',
    });
  },

  preview(code: string, token: string) {
    return request<{ groupTitle: string }>(`${applicantPath}/preview`, {
      token,
      method: 'POST',
      body: { code },
    });
  },

  submit(code: string, token: string) {
    return request<{ request: GroupJoinRequestDTO }>(
      `${applicantPath}/requests`,
      { token, method: 'POST', body: { code } },
    );
  },

  listMyRequests(token: string, signal?: AbortSignal) {
    return request<{ requests: GroupJoinRequestDTO[] }>(
      `${applicantPath}/requests`,
      { token, signal },
    );
  },

  cancel(requestId: string, token: string) {
    return request<{ request: GroupJoinRequestDTO }>(
      `${applicantPath}/requests/${encodeURIComponent(requestId)}/cancel`,
      { token, method: 'POST' },
    );
  },

  listPending(groupId: string, token: string) {
    return request<{ requests: GroupJoinManagerRequestDTO[] }>(
      managerPath(groupId, 'join-requests'),
      { token },
    );
  },

  listTaskApprovals(token: string, signal?: AbortSignal) {
    return request<{
      requests: GroupJoinTaskApprovalDTO[];
      resolvedRequests: GroupJoinTaskApprovalDTO[];
    }>(`${applicantPath}/pending`, { token, signal });
  },

  decide(
    groupId: string,
    requestId: string,
    decision: GroupJoinDecision,
    token: string,
  ) {
    return request<{ request: GroupJoinManagerRequestDTO }>(
      `${managerPath(groupId, 'join-requests')}/${encodeURIComponent(
        requestId,
      )}/decision`,
      { token, method: 'POST', body: { decision } },
    );
  },
};
