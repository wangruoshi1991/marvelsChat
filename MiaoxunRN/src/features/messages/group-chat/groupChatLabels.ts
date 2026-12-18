import type { GroupChatRole } from '../../../services/api/groupChatApi';
import { MiaoxunApiError } from '../../../services/api/http';
import { textFor } from '../../../shared/i18n';
import type { Language } from '../../../models/language';

export function roleText(language: Language, role: GroupChatRole) {
  switch (role) {
    case 'owner':
      return textFor(language, '群主', 'Owner');
    case 'admin':
      return textFor(language, '管理员', 'Admin');
    case 'member':
      return textFor(language, '成员', 'Member');
  }
}

export function groupNicknameError(language: Language) {
  return textFor(
    language,
    '群昵称过长或包含不支持的字符，请修改后再试。',
    'The group nickname is too long or contains unsupported characters.',
  );
}

export function groupError(
  language: Language,
  issue: unknown,
  loading = false,
) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const code = issue instanceof MiaoxunApiError ? issue.code : undefined;
  switch (code) {
    case 'GROUP_NICKNAME_INVALID':
      return groupNicknameError(language);
    case 'GROUP_STATE_CHANGED':
      return t(
        '群状态已更新，请重新确认后再试。',
        'Group state changed. Review it and try again.',
      );
    case 'GROUP_OWNER_TRANSFER_REQUIRED':
      return t('请先转让群主身份。', 'Transfer ownership first.');
    case 'GROUP_MEMBER_LIMIT':
      return t(
        '群人数已满，请减少邀请人数。',
        'Group limit reached. Invite fewer people.',
      );
    case 'GROUP_FRIEND_REQUIRED':
      return t('只能邀请当前好友。', 'You can invite current friends only.');
    case 'GROUP_MEMBER_ALREADY_ACTIVE':
      return t(
        '选择的好友已在群聊中，请重新选择。',
        'A selected friend is already in the group. Choose again.',
      );
    case 'GROUP_PERMISSION_REQUIRED':
      return t('你的群权限已变化。', 'Your group permissions changed.');
    case 'GROUP_NOT_FOUND':
      return t('群资料已不可用。', 'Group info is unavailable.');
    case 'GROUP_MEMBER_NOT_FOUND':
      return t('该成员已不在群中。', 'This person is no longer in the group.');
    default:
      return loading
        ? t('加载群资料失败，请重试。', 'Could not load group info. Try again.')
        : t(
            '群操作未获确认，请重试。',
            'The group change was not confirmed. Try again.',
          );
  }
}
