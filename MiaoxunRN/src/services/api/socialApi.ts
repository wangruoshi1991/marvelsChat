import {
  FriendThreadDTO,
  PublicProfileDTO,
  RelationshipProfileDTO,
  SearchHistoryDTO,
} from '../../models/api';
import { request } from './http';

export const socialApi = {
  resolveScan(payload: string, token: string) {
    return request<PublicProfileDTO>('/api/scan/resolve', {
      method: 'POST',
      token,
      body: { payload },
    });
  },

  followUser(targetUserId: string, token: string) {
    return request<{ ok: boolean }>(`/api/social/follows/${targetUserId}`, {
      method: 'POST',
      token,
    });
  },

  unfollowUser(targetUserId: string, token: string) {
    return request<{ ok: boolean }>(`/api/social/follows/${targetUserId}`, {
      method: 'DELETE',
      token,
    });
  },

  requestFriend(targetUserId: string, token: string, message = '') {
    return request<{ id: string; status: string }>(
      `/api/social/friend-requests/${targetUserId}`,
      {
        method: 'POST',
        token,
        body: { message },
      },
    );
  },

  acceptFriendRequest(requestId: string, token: string) {
    return request<{ id: string; status: string }>(
      `/api/social/friend-requests/${requestId}/accept`,
      {
        method: 'POST',
        token,
      },
    );
  },

  rejectFriendRequest(requestId: string, token: string) {
    return request<{ id: string; status: string }>(
      `/api/social/friend-requests/${requestId}/reject`,
      {
        method: 'POST',
        token,
      },
    );
  },

  cancelFriendRequest(requestId: string, token: string) {
    return request<{ id: string; status: string }>(
      `/api/social/friend-requests/${requestId}/cancel`,
      {
        method: 'POST',
        token,
      },
    );
  },

  relationships(
    type: 'following' | 'followers' | 'friends',
    token: string,
    page?: {
      limit: number;
      before?: { createdAt: string; relationId: string };
    },
  ) {
    const params = new URLSearchParams();
    if (page) {
      params.set('limit', String(page.limit));
      if (page.before) {
        params.set('beforeCreatedAt', page.before.createdAt);
        params.set('beforeRelationId', page.before.relationId);
      }
    }
    const query = params.toString();
    return request<RelationshipProfileDTO[]>(
      `/api/social/relationships/${type}${query ? `?${query}` : ''}`,
      { token },
    );
  },

  friendThread(friendUserId: string, token: string) {
    return request<FriendThreadDTO>(
      `/api/social/friends/${encodeURIComponent(
        friendUserId,
      )}/thread?history=windowed`,
      {
        method: 'POST',
        token,
      },
    );
  },

  removeFriend(friendUserId: string, token: string) {
    return request<{ ok: boolean }>(
      `/api/social/friends/${encodeURIComponent(friendUserId)}`,
      { method: 'DELETE', token },
    );
  },

  setBlockedUser(targetUserId: string, active: boolean, token: string) {
    return request<{ ok: boolean }>(
      `/api/social/blocks/${encodeURIComponent(targetUserId)}`,
      { method: active ? 'POST' : 'DELETE', token },
    );
  },

  blockedUsers(token: string, before?: string) {
    const search = before ? `?before=${encodeURIComponent(before)}` : '';
    return request<{
      items: { id: string; nickname: string }[];
      nextCursor: string | null;
    }>(`/api/social/blocks${search}`, { token });
  },

  searchUsers(query: string, token: string) {
    return request<PublicProfileDTO[]>(
      `/api/search/users?query=${encodeURIComponent(query)}`,
      { token },
    );
  },

  profileByFriendCode(friendCode: string, token: string, signal?: AbortSignal) {
    return request<PublicProfileDTO | null>(
      `/api/search/users/by-friend-code?friendCode=${encodeURIComponent(
        friendCode,
      )}`,
      { token, signal },
    );
  },

  profileByAiId(aiId: string, token: string) {
    return request<PublicProfileDTO>(
      `/api/profiles/ai/${encodeURIComponent(aiId)}`,
      { token },
    );
  },

  saveSearchHistory(query: string, token: string, scope = 'all') {
    return request<SearchHistoryDTO[]>('/api/search/history', {
      method: 'POST',
      token,
      body: { query, scope },
    });
  },

  clearSearchHistory(token: string) {
    return request<SearchHistoryDTO[]>('/api/search/history', {
      method: 'DELETE',
      token,
    });
  },

  deleteSearchHistoryItem(historyId: string, token: string) {
    return request<SearchHistoryDTO[]>(
      `/api/search/history/${encodeURIComponent(historyId)}`,
      {
        method: 'DELETE',
        token,
      },
    );
  },
};
