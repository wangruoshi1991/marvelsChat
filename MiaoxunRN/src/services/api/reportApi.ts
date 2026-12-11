import { request } from './http';

export type ReportReason = 'spam' | 'harassment' | 'other';

export const reportApi = {
  submit(
    targetType: 'user' | 'message',
    targetId: string,
    reason: ReportReason,
    token: string,
  ) {
    return request<{ ok: boolean }>('/api/reports', {
      method: 'POST',
      token,
      body: { targetType, targetId, reason },
    });
  },
};
