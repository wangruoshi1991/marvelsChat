import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../../../services/api/groupChatApi';
import { useActiveGroupMute } from '../groupMemberMute';

import type {
  Member,
  Intent,
  Confirmation,
  EditPage,
  GroupChatProps,
} from './groupChatTypes';
import { useGroupChatManagement } from './useGroupChatManagement';

export function couldSubmit(
  current?: boolean,
  ready?: boolean,
  allowed?: boolean,
) {
  return Boolean(current && ready && allowed);
}

export function useGroupChatActions(props: GroupChatProps) {
  const {
    token,
    groupId,
    currentUserId,
    groupMemberMuteEnabled,
    groupMentionsEnabled,
    groupRevision,
  } = props;
  const state = useGroupChatManagement(props);
  const { t, details, page, navigate, loading, endMembership, update } = state;
  const names = {
    leave: t('退出群聊', 'Leave group'),
    disband: t('解散群聊', 'Disband group'),
    remove: t('移出群聊', 'Remove from group'),
    transfer: t('转让群主', 'Transfer ownership'),
    promote: t('设为管理员', 'Make admin'),
    demote: t('取消管理员', 'Remove admin role'),
  };
  const canManage = details?.role === 'owner' || details?.role === 'admin';
  const ownMember = details?.members.find(entry => entry.id === currentUserId);
  const ownNickname = ownMember?.nickname ?? '';
  const ownMutedUntil = useActiveGroupMute(
    groupMemberMuteEnabled ? ownMember?.mutedUntil : undefined,
  );
  const canEditNickname = groupMentionsEnabled && Boolean(ownMember);
  const isOwner = details?.role === 'owner';
  const canDisband = isOwner && details?.canDisband === true;
  const slots = details
    ? Math.max(0, details.maxMembers - details.members.length)
    : 0;
  const profileReady =
    Boolean(details) &&
    !loading &&
    (details?.revision ?? 0) >= (groupRevision ?? 0);
  const mustTransfer = Boolean(isOwner && (details?.members.length ?? 0) > 1);
  const canActOn = (member: Member) =>
    member.id !== currentUserId &&
    (isOwner || (details?.role === 'admin' && member.role === 'member'));
  const canMute = (member: Member) =>
    Boolean(
      groupMemberMuteEnabled && member.role !== 'owner' && canActOn(member),
    );
  const confirm = (action: Intent, member?: Member) =>
    details &&
    navigate({
      kind: 'confirm',
      action,
      member,
      revision: details.revision,
      fromMemberList: page?.kind === 'member' && page.fromMemberList,
    });
  const pressConfirmation = (intent: Confirmation) => {
    const { member, action, revision } = intent;
    if (action === 'leave') {
      if (!mustTransfer) endMembership();
      return;
    }
    if (action === 'disband') {
      if (canDisband && couldSubmit(currentRevision, profileReady, true))
        endMembership(revision);
      return;
    }
    if (!member) return;
    const base = { baseRevision: revision };
    update(
      revision,
      () => {
        if (action === 'transfer')
          return groupChatApi.transferOwnership(
            groupId,
            { ...base, userId: member.id },
            token,
          );
        if (action === 'remove')
          return groupChatApi.removeMember(groupId, member.id, base, token);
        return groupChatApi.setMemberRole(
          groupId,
          member.id,
          {
            ...base,
            role: action === 'promote' ? 'admin' : 'member',
          },
          token,
        );
      },
      intent.fromMemberList ? { page: { kind: 'members' } } : undefined,
    );
  };
  const member =
    page?.kind === 'member' || page?.kind === 'mute'
      ? details?.members.find(item => item.id === page.id)
      : undefined;
  const mutedUntil = useActiveGroupMute(
    groupMemberMuteEnabled ? member?.mutedUntil : undefined,
  );
  const currentRevision =
    page && 'revision' in page && details?.revision === page.revision;
  const edit = (value: GroupChatDetailsDTO): EditPage => ({
    kind: 'edit',
    title: value.title,
    announcement: value.announcement,
    originalTitle: value.title,
    originalAnnouncement: value.announcement,
    revision: value.revision,
  });
  const saveEdit = (draft: EditPage) => {
    const title = draft.title.trim();
    const announcement = draft.announcement.trim();
    update(draft.revision, () =>
      groupChatApi.updateDetails(
        groupId,
        {
          baseRevision: draft.revision,
          ...(title !== draft.originalTitle && { title }),
          ...(announcement !== draft.originalAnnouncement && { announcement }),
        },
        token,
      ),
    );
  };

  return {
    ...state,
    names,
    canManage,
    ownMember,
    ownNickname,
    ownMutedUntil,
    canEditNickname,
    isOwner,
    canDisband,
    slots,
    profileReady,
    mustTransfer,
    canActOn,
    canMute,
    confirm,
    pressConfirmation,
    member,
    mutedUntil,
    currentRevision,
    edit,
    saveEdit,
  };
}
export type GroupChatActions = ReturnType<typeof useGroupChatActions>;
