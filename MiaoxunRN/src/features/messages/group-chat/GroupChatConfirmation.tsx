import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../../../services/api/groupChatApi';
import { SettingsSection } from '../../../shared/settingsUi';

import type { Page, GroupChatProps } from './groupChatTypes';
import { groupChatStyles as s } from './groupChatStyles';
import { Action, Feedback, Label } from './GroupChatFormFields';
import { couldSubmit, type GroupChatActions } from './useGroupChatActions';
import { GroupPage } from './GroupChatPage';

const muteDurations = [
  ['10m', '10 分钟', '10 minutes'],
  ['1h', '1 小时', '1 hour'],
  ['24h', '24 小时', '24 hours'],
  ['7d', '7 天', '7 days'],
] as const;
export function renderGroupConfirmation(
  page: Extract<Page, { kind: 'confirm' }>,
  details: GroupChatDetailsDTO,
  {
    common,
    t,
    closeNested,
    error,
    mustTransfer,
    canDisband,
    canActOn,
    isOwner,
    names,
    currentRevision,
    writing,
    profileReady,
    pressConfirmation,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  const { palette } = common;
  const target = page.member?.name ?? '';
  const explanation =
    page.action === 'leave'
      ? t(
          '退出后仍可查看自己的旧记录。',
          'Your existing history stays available.',
        )
      : page.action === 'disband'
      ? t(
          '确认解散群聊？所有成员将收到通知，已有聊天记录仍可查看。',
          'Disband this group? Every member will be notified and can still view their chat history.',
        )
      : page.action === 'remove'
      ? t(
          `将 ${target} 移出群聊？其已有记录仍保留。`,
          `Remove ${target}? They keep their existing history.`,
        )
      : page.action === 'transfer'
      ? t(
          `将群主转让给 ${target}？你将成为普通成员。`,
          `Transfer ownership to ${target}? You will become a member.`,
        )
      : t(
          `确认更改 ${target} 的群角色？`,
          `Change the group role for ${target}?`,
        );
  const actual = details.members.find(entry => entry.id === page.member?.id);
  const allowed =
    page.action === 'leave'
      ? !mustTransfer
      : page.action === 'disband'
      ? canDisband
      : Boolean(
          actual && canActOn(actual) && (isOwner || page.action === 'remove'),
        );
  return (
    <GroupPage {...common} title={names[page.action]} onBack={closeNested}>
      <Label {...common}>{explanation}</Label>
      {error || !currentRevision ? (
        <Feedback palette={palette} error>
          {error ||
            t(
              '群状态已更新，请返回重新确认。',
              'Group state changed. Go back and confirm again.',
            )}
        </Feedback>
      ) : null}
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-confirm"
        label={names[page.action]}
        destructive={
          page.action === 'remove' ||
          page.action === 'leave' ||
          page.action === 'disband'
        }
        busy={writing}
        disabled={!couldSubmit(currentRevision, profileReady, allowed)}
        onPress={() => pressConfirmation(page)}
      />
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-cancel"
        label={t('取消', 'Cancel')}
        secondary
        disabled={writing}
        onPress={closeNested}
      />
    </GroupPage>
  );
}

export function renderMemberMute(
  page: Extract<Page, { kind: 'mute' }>,
  { groupId, token }: GroupChatProps,
  {
    common,
    t,
    closeNested,
    error,
    member,
    canMute,
    mutedUntil,
    currentRevision,
    profileReady,
    update,
    writing,
    setPage,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  const { palette } = common;
  const clearing = page.duration === 'clear';
  const allowed = Boolean(
    member && canMute(member) && (clearing ? mutedUntil : !mutedUntil),
  );
  const ready = couldSubmit(currentRevision, profileReady, allowed);
  const save = () => {
    if (!ready || !page.duration) return;
    const duration = page.duration;
    update(
      page.revision,
      () =>
        groupChatApi.setMemberMute(
          groupId,
          page.id,
          { baseRevision: page.revision, duration },
          token,
        ),
      {
        page: {
          kind: 'member',
          id: page.id,
          fromMemberList: page.fromMemberList,
        },
        muteFeedback: clearing
          ? t('已解除禁言', 'Mute lifted')
          : t('已禁言', 'Member muted'),
      },
    );
  };
  return (
    <GroupPage
      {...common}
      title={
        clearing ? t('解除禁言', 'Lift mute') : t('成员禁言', 'Mute member')
      }
      onBack={closeNested}
    >
      {member ? (
        <Label {...common}>
          {clearing
            ? t(
                `解除 ${member.name} 的禁言后，该成员可以继续在群内发送消息。`,
                `Lift the mute to let ${member.name} send group messages again.`,
              )
            : t(
                `选择 ${member.name} 的禁言时长。到期后可自动恢复发送。`,
                `Choose how long to mute ${member.name}. They can send group messages again when the mute expires.`,
              )}
        </Label>
      ) : null}
      {!clearing ? (
        <View accessibilityRole="radiogroup">
          <SettingsSection palette={palette}>
            {muteDurations.map(([duration, zh, en]) => {
              const checked = page.duration === duration;
              return (
                <Pressable
                  key={duration}
                  testID={`group-management-mute-duration-${duration}`}
                  accessibilityRole="radio"
                  accessibilityState={{
                    checked,
                    disabled: writing || !ready,
                  }}
                  disabled={writing || !ready}
                  style={s.member}
                  onPress={() => setPage({ ...page, duration })}
                >
                  <Text style={[s.grow, { color: palette.text }]}>
                    {t(zh, en)}
                  </Text>
                  {checked ? <Check size={18} color={palette.text} /> : null}
                </Pressable>
              );
            })}
          </SettingsSection>
        </View>
      ) : null}
      {error || !currentRevision || !allowed ? (
        <Feedback palette={palette} error>
          {error ||
            t(
              '群成员状态已更新，请返回核对后重新操作。',
              'Member state changed. Go back and review it before trying again.',
            )}
        </Feedback>
      ) : null}
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-mute-confirm"
        label={
          clearing
            ? t('确认解除禁言', 'Lift mute')
            : t('确认禁言', 'Confirm mute')
        }
        destructive={!clearing}
        disabled={!ready || !page.duration}
        busy={writing}
        onPress={save}
      />
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-mute-cancel"
        label={t('取消', 'Cancel')}
        secondary
        disabled={writing}
        onPress={closeNested}
      />
    </GroupPage>
  );
}
