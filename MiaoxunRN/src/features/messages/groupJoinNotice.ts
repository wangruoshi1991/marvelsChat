import type { NoticeDTO } from '../../models/api';
import { mobileQueryClient } from '../../shared/query/mobileQueryClient';

export const isGroupJoinResultKind = (kind: unknown) =>
  kind === 'group.join.approved' || kind === 'group.join.rejected';

export const isGroupJoinNotice = (notice: NoticeDTO) =>
  notice.targetType === 'group_join_request' &&
  isGroupJoinResultKind(notice.kind);

export const groupJoinTaskQueryDomain = 'group-join-tasks';

export function invalidateGroupJoinTasks(list?: 'approvals' | 'mine') {
  const queryKey = list
    ? [groupJoinTaskQueryDomain, list]
    : [groupJoinTaskQueryDomain];
  mobileQueryClient.cancelQueries({ queryKey, type: 'active' });
  mobileQueryClient.invalidateQueries({ queryKey });
}
