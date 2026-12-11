import {
  AccountDeletionDTO,
  AppSyncDTO,
  AuthResponse,
  BootstrapDTO,
  ChatSyncPageDTO,
  PresenceMode,
} from '../../models/api';
import { request } from './http';
import { assertStationContentContract } from './stationContentContract';

export const appApi = {
  async changePassword(
    token: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const receipt = await request<{ changed: true }>('/api/account/password', {
      method: 'PATCH',
      token,
      body: { currentPassword, newPassword },
    });
    if (receipt?.changed !== true)
      throw new Error('Invalid password change receipt.');
  },
  deleteAccount(token: string, password: string) {
    return request<AccountDeletionDTO>('/api/account', {
      method: 'DELETE',
      token,
      body: { password, confirmation: 'DELETE' },
      expireSessionOnUnauthorized: false,
    });
  },

  updatePresence(token: string, presenceMode: PresenceMode) {
    return request<AuthResponse['user']>('/api/me/presence', {
      method: 'PATCH',
      token,
      body: { presenceMode },
    });
  },

  async bootstrap(token: string) {
    const bootstrap = await request<BootstrapDTO>(
      '/api/app/bootstrap?history=windowed&chatSync=1',
      {
        token,
      },
    );
    assertStationContentContract(
      bootstrap?.stationContent,
      '/api/app/bootstrap.stationContent',
    );
    if (
      bootstrap.chatSyncCursor !== undefined &&
      (typeof bootstrap.chatSyncCursor !== 'string' ||
        !bootstrap.chatSyncCursor)
    )
      throw new Error('聊天同步游标无效，请重试。');
    return bootstrap;
  },

  sync(
    updatedAfter: string | null,
    token: string,
    options?: { chatSync: true },
  ) {
    const query = new URLSearchParams({ history: 'windowed' });
    if (updatedAfter) query.set('updatedAfter', updatedAfter);
    if (options?.chatSync) query.set('chatSync', '1');
    return request<AppSyncDTO>(`/api/app/sync?${query.toString()}`, { token });
  },

  async chatSyncPage(cursor: string, token: string) {
    const query = new URLSearchParams({ cursor });
    const page = await request<ChatSyncPageDTO>(
      `/api/app/chat-sync?${query.toString()}`,
      { token },
    );
    if (
      !Array.isArray(page?.threads) ||
      ![
        page.messagesByThread,
        page.updatedMessagesByThread,
        page.deletedMessageIdsByThread,
      ].every(
        entries =>
          entries &&
          !Array.isArray(entries) &&
          typeof entries === 'object' &&
          Object.values(entries).every(Array.isArray),
      ) ||
      typeof page.nextCursor !== 'string' ||
      !page.nextCursor ||
      typeof page.hasMore !== 'boolean' ||
      (page.hasMore && page.nextCursor === cursor) ||
      (page.retryAfterMs !== undefined &&
        (page.hasMore ||
          !Number.isSafeInteger(page.retryAfterMs) ||
          page.retryAfterMs <= 0))
    )
      throw new Error('聊天同步响应无效，请重试。');
    return page;
  },
};
