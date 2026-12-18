import React from 'react';
import { Text } from 'react-native';
import { groupChatApi } from '../../services/api/groupChatApi';
import { GroupChatInvitePicker } from './GroupChatInvitePicker';
import { ChatGroupAnnouncementPanel } from './ChatGroupAnnouncementSheet';
import { GroupJoinManagementScreen } from './GroupJoinManagementScreen';

import type { GroupChatProps } from './group-chat/groupChatTypes';
import { useGroupChatActions } from './group-chat/useGroupChatActions';
import { GroupPage, renderGroupInfo } from './group-chat/GroupChatPage';
import { Feedback } from './group-chat/GroupChatFormFields';
import { groupChatStyles as s } from './group-chat/groupChatStyles';
import {
  renderNickname,
  renderPublishAnnouncement,
  renderGroupEdit,
} from './group-chat/GroupChatEdit';
import {
  renderGroupConfirmation,
  renderMemberMute,
} from './group-chat/GroupChatConfirmation';
import {
  renderMembers,
  renderMemberProfile,
} from './group-chat/GroupChatMembers';

const destructiveColors = { text: '#ffffff', background: '#a6253b' };

export function GroupChatManagementScreen(props: GroupChatProps) {
  const {
    token,
    groupId,
    currentUserId,
    groupJoinApprovalEnabled,
    groupAnnouncementReadEnabled,
    groupAnnouncementVersion,
    groupAnnouncementSyncVersion,
    palette,
    onGroupAnnouncementChanged,
  } = props;
  const actions = useGroupChatActions(props);
  const {
    page,
    common,
    details,
    t,
    closeNested,
    rememberConfirmationBack,
    error,
    canManage,
    writing,
    currentRevision,
    slots,
    update,
  } = actions;
  if (page?.kind === 'announcement' && groupAnnouncementReadEnabled) {
    return (
      <ChatGroupAnnouncementPanel
        {...common}
        scope={currentUserId}
        groupId={groupId}
        token={token}
        minimumVersion={groupAnnouncementVersion}
        syncVersion={groupAnnouncementSyncVersion}
        onClose={closeNested}
        onBackActionChange={rememberConfirmationBack}
        onChanged={onGroupAnnouncementChanged}
      />
    );
  }

  if (page?.kind === 'announcement') {
    return (
      <GroupPage
        {...common}
        title={t('群公告', 'Group announcement')}
        onBack={closeNested}
      >
        {error ? (
          <Feedback palette={palette} error>
            {error}
          </Feedback>
        ) : null}
        {details ? (
          <Text style={[s.body, { color: palette.text }]}>
            {details.announcement || t('暂无公告', 'No announcement')}
          </Text>
        ) : null}
      </GroupPage>
    );
  }

  if (page?.kind === 'join-code' || page?.kind === 'join-requests') {
    return details && canManage && groupJoinApprovalEnabled ? (
      <GroupJoinManagementScreen
        {...common}
        key={page.kind}
        groupId={groupId}
        groupTitle={details.title}
        token={token}
        page={page.kind}
        onBack={closeNested}
        onConfirmationBackChange={rememberConfirmationBack}
      />
    ) : (
      <GroupPage
        {...common}
        title={t('入群管理', 'Join settings')}
        onBack={closeNested}
      >
        <Feedback palette={palette} error>
          {t(
            '入群管理已不可用，请返回群聊资料。',
            'Join settings are unavailable. Return to group info.',
          )}
        </Feedback>
      </GroupPage>
    );
  }

  if (page?.kind === 'invite' && details) {
    return (
      <GroupChatInvitePicker
        {...common}
        token={token}
        busy={writing || !canManage || !currentRevision}
        error={
          error ||
          (!canManage || !currentRevision
            ? t(
                '群状态已更新，请返回后重新选择。',
                'Group state changed. Go back and select again.',
              )
            : '')
        }
        availableSlots={slots}
        memberIds={new Set(details.members.map(item => item.id))}
        onBack={closeNested}
        onSubmit={ids =>
          update(page.revision, () =>
            groupChatApi.invite(
              groupId,
              { memberUserIds: ids, baseRevision: page.revision },
              token,
            ),
          )
        }
      />
    );
  }

  if (page?.kind === 'nickname' && details)
    return renderNickname(page, props, actions, destructiveColors);
  if (page?.kind === 'publish-announcement')
    return renderPublishAnnouncement(page, actions, destructiveColors);
  if (page?.kind === 'edit' && details)
    return renderGroupEdit(page, details, props, actions, destructiveColors);
  if (page?.kind === 'confirm' && details)
    return renderGroupConfirmation(page, details, actions, destructiveColors);
  if (page?.kind === 'mute')
    return renderMemberMute(page, props, actions, destructiveColors);
  if (page?.kind === 'members') return renderMembers(props, actions);
  if (page?.kind === 'member') return renderMemberProfile(page, actions);
  return renderGroupInfo(props, actions, destructiveColors);
}
