import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SettingsLinkRow, SettingsSection } from '../../../shared/settingsUi';
import { groupMuteExpiryText } from '../groupMemberMute';

import type { Page, GroupChatProps } from './groupChatTypes';
import { groupChatStyles as s } from './groupChatStyles';
import { Feedback, Label } from './GroupChatFormFields';
import { MemberListRow, MemberAvatar } from './GroupChatMemberTile';
import { roleText } from './groupChatLabels';
import type { GroupChatActions } from './useGroupChatActions';
import { GroupPage } from './GroupChatPage';

export function renderMembers(
  { currentUserId }: GroupChatProps,
  {
    common,
    t,
    closeNested,
    loading,
    error,
    feedback,
    details,
    profileReady,
    canActOn,
    navigate,
  }: GroupChatActions,
) {
  const { palette, language } = common;
  return (
    <GroupPage
      {...common}
      title={t('群成员', 'Group members')}
      onBack={closeNested}
    >
      {loading ? <ActivityIndicator color={palette.text} /> : null}
      {error ? (
        <Feedback palette={palette} error>
          {error}
        </Feedback>
      ) : null}
      {feedback ? <Feedback palette={palette}>{feedback}</Feedback> : null}
      {details ? (
        <SettingsSection palette={palette}>
          {details.members.map(entry => {
            const actionable = profileReady && canActOn(entry);
            const name =
              entry.id === currentUserId
                ? entry.name + t('（我）', ' (you)')
                : entry.name;
            const role = roleText(language, entry.role);
            return (
              <MemberListRow
                key={entry.id}
                member={entry}
                name={name}
                role={role}
                palette={palette}
                onPress={
                  actionable
                    ? () =>
                        navigate({
                          kind: 'member',
                          id: entry.id,
                          fromMemberList: true,
                        })
                    : undefined
                }
              />
            );
          })}
        </SettingsSection>
      ) : null}
    </GroupPage>
  );
}
export function renderMemberProfile(
  page: Extract<Page, { kind: 'member' }>,
  {
    common,
    t,
    closeNested,
    error,
    feedback,
    member,
    mutedUntil,
    canActOn,
    profileReady,
    details,
    canMute,
    writing,
    navigate,
    isOwner,
    names,
    confirm,
  }: GroupChatActions,
) {
  const { palette, language } = common;
  return (
    <GroupPage
      {...common}
      title={t('成员资料', 'Member info')}
      onBack={closeNested}
    >
      {feedback ? <Feedback palette={palette}>{feedback}</Feedback> : null}
      {error ? (
        <Feedback palette={palette} error>
          {error}
        </Feedback>
      ) : null}
      {member ? (
        <>
          <View style={s.memberProfile}>
            <MemberAvatar member={member} palette={palette} />
            <View style={s.grow}>
              <Text style={[s.profileName, { color: palette.text }]}>
                {member.name}
              </Text>
              <Text style={[s.secondary, { color: palette.secondaryText }]}>
                {roleText(language, member.role)}
              </Text>
              {mutedUntil ? (
                <Text
                  testID="group-management-member-muted-until"
                  style={[s.secondary, { color: palette.secondaryText }]}
                >
                  {t(
                    `禁言至 ${groupMuteExpiryText(language, mutedUntil)}`,
                    `Muted until ${groupMuteExpiryText(language, mutedUntil)}`,
                  )}
                </Text>
              ) : null}
            </View>
          </View>
          {canActOn(member) && profileReady && details ? (
            <SettingsSection palette={palette}>
              {canMute(member) ? (
                <SettingsLinkRow
                  palette={palette}
                  testID={
                    mutedUntil
                      ? 'group-management-unmute-member'
                      : 'group-management-mute-member'
                  }
                  title={
                    mutedUntil
                      ? t('解除禁言', 'Lift mute')
                      : t('禁言', 'Mute member')
                  }
                  disabled={writing}
                  onPress={() =>
                    navigate({
                      kind: 'mute',
                      id: member.id,
                      revision: details.revision,
                      duration: mutedUntil ? 'clear' : undefined,
                      fromMemberList: page.fromMemberList,
                    })
                  }
                />
              ) : null}
              {isOwner ? (
                <SettingsLinkRow
                  palette={palette}
                  testID="group-management-change-role"
                  title={names[member.role === 'admin' ? 'demote' : 'promote']}
                  onPress={() =>
                    confirm(
                      member.role === 'admin' ? 'demote' : 'promote',
                      member,
                    )
                  }
                />
              ) : null}
              {isOwner ? (
                <SettingsLinkRow
                  palette={palette}
                  testID="group-management-transfer"
                  title={names.transfer}
                  onPress={() => confirm('transfer', member)}
                />
              ) : null}
              <SettingsLinkRow
                palette={palette}
                testID="group-management-remove"
                title={names.remove}
                destructive
                onPress={() => confirm('remove', member)}
              />
            </SettingsSection>
          ) : null}
        </>
      ) : (
        <Label {...common}>
          {t('该成员已不在群中。', 'This person is no longer in the group.')}
        </Label>
      )}
    </GroupPage>
  );
}
