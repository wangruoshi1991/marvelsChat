import type { NoticeDTO } from '../../models/api';

export const isGroupJoinNotice = (notice: NoticeDTO) =>
  notice.targetType === 'group_join_request' &&
  (notice.kind === 'group.join.approved' ||
    notice.kind === 'group.join.rejected');
