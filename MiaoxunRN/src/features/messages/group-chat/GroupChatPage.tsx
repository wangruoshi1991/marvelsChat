import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Plus } from 'lucide-react-native';
import { SettingsLinkRow, SettingsSection } from '../../../shared/settingsUi';
import type { ThemeColors } from '../../../shared/theme';
import { ChatHeader } from '../../../shared/ui';
import type { Language } from '../../../models/language';
import { groupMuteExpiryText } from '../groupMemberMute';

import type { GroupChatProps } from './groupChatTypes';
import { groupChatStyles as s } from './groupChatStyles';
import { Action, Feedback } from './GroupChatFormFields';
import { MemberTile } from './GroupChatMemberTile';
import { roleText } from './groupChatLabels';
import type { GroupChatActions } from './useGroupChatActions';

const memberPreviewLimit = 4;
export function GroupPage({
  title,
  palette,
  language,
  onBack,
  children,
}: {
  title: string;
  palette: ThemeColors;
  language: Language;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={s.screen}>
      <ChatHeader
        title={title}
        language={language}
        palette={palette}
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function renderGroupInfo(
  {
    palette,
    language,
    currentUserId,
    groupJoinApprovalEnabled,
  }: GroupChatProps,
  {
    common,
    t,
    goBack,
    loading,
    error,
    load,
    feedback,
    details,
    ownMutedUntil,
    profileReady,
    canActOn,
    navigate,
    canManage,
    slots,
    edit,
    canEditNickname,
    ownMember,
    ownNickname,
    names,
    mustTransfer,
    confirm,
    canDisband,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  return (
    <GroupPage {...common} title={t('群聊资料', 'Group info')} onBack={goBack}>
      {loading ? (
        <ActivityIndicator
          accessibilityLabel={t('正在读取群资料', 'Loading group info')}
          color={palette.text}
        />
      ) : null}
      {error ? (
        <>
          <Feedback palette={palette} error>
            {error}
          </Feedback>
          <Action
            destructiveColors={destructiveColors}
            {...common}
            id="group-management-retry"
            label={t('重试读取群资料', 'Retry loading group info')}
            secondary
            onPress={() => load()}
          />
        </>
      ) : null}
      {feedback ? <Feedback palette={palette}>{feedback}</Feedback> : null}
      {details ? (
        <>
          <Text
            testID="group-management-current-title"
            accessibilityRole="header"
            style={[s.title, { color: palette.text }]}
          >
            {details.title}
          </Text>
          {ownMutedUntil ? (
            <Feedback palette={palette}>
              {t(
                `你已被禁言，结束时间为 ${groupMuteExpiryText(
                  language,
                  ownMutedUntil,
                )}。`,
                `You are muted until ${groupMuteExpiryText(
                  language,
                  ownMutedUntil,
                )}.`,
              )}
            </Feedback>
          ) : null}
          <SettingsSection
            title={t(
              `群成员（${details.members.length}）`,
              `Members (${details.members.length})`,
            )}
            palette={palette}
          >
            <View style={s.memberTiles}>
              {details.members.slice(0, memberPreviewLimit).map(entry => (
                <MemberTile
                  key={entry.id}
                  member={entry}
                  name={
                    currentUserId === entry.id
                      ? entry.name + t('（我）', ' (you)')
                      : entry.name
                  }
                  role={roleText(language, entry.role)}
                  palette={palette}
                  onPress={
                    profileReady && canActOn(entry)
                      ? () =>
                          navigate({
                            kind: 'member',
                            id: entry.id,
                            fromMemberList: false,
                          })
                      : undefined
                  }
                />
              ))}
              {canManage ? (
                <Pressable
                  testID="group-management-invite"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !profileReady || !slots }}
                  disabled={!profileReady || !slots}
                  style={[
                    s.memberTile,
                    (!profileReady || !slots) && s.disabled,
                  ]}
                  onPress={() =>
                    navigate({ kind: 'invite', revision: details.revision })
                  }
                >
                  <View style={[s.avatar, { backgroundColor: palette.soft }]}>
                    <Plus color={palette.mint} size={22} strokeWidth={1.8} />
                  </View>
                  <Text style={[s.tileText, { color: palette.text }]}>
                    {slots ? t('邀请', 'Invite') : t('已满', 'Full')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {details.members.length > memberPreviewLimit ? (
              <SettingsLinkRow
                palette={palette}
                testID="group-management-members"
                title={t('查看全部成员', 'View all members')}
                value={String(details.members.length)}
                onPress={() => navigate({ kind: 'members' })}
              />
            ) : null}
          </SettingsSection>
          <SettingsSection palette={palette}>
            <SettingsLinkRow
              palette={palette}
              testID="group-management-open-announcement"
              title={t('群公告', 'Group announcement')}
              value={details.announcement || t('暂无公告', 'No announcement')}
              valueTestID="group-management-current-announcement"
              valueNumberOfLines={2}
              onPress={() => navigate({ kind: 'announcement' })}
            />
            {canManage ? (
              <SettingsLinkRow
                palette={palette}
                testID="group-management-edit"
                title={t('编辑群资料', 'Edit group info')}
                disabled={!profileReady}
                onPress={() => navigate(edit(details))}
              />
            ) : null}
            {canEditNickname ? (
              <SettingsLinkRow
                palette={palette}
                testID="group-management-nickname-edit"
                title={t('我在本群的昵称', 'My name in this group')}
                value={ownMember?.name}
                valueTestID="group-management-current-nickname"
                disabled={!profileReady}
                onPress={() =>
                  navigate({
                    kind: 'nickname',
                    nickname: ownNickname,
                    revision: details.revision,
                  })
                }
              />
            ) : null}
          </SettingsSection>
          {canManage && groupJoinApprovalEnabled ? (
            <SettingsSection palette={palette}>
              <SettingsLinkRow
                palette={palette}
                testID="group-management-join-code"
                title={t('群二维码', 'Group QR code')}
                disabled={!profileReady}
                onPress={() => navigate({ kind: 'join-code' })}
              />
              <SettingsLinkRow
                palette={palette}
                testID="group-management-join-requests"
                title={t('入群审批', 'Join requests')}
                disabled={!profileReady}
                onPress={() => navigate({ kind: 'join-requests' })}
              />
            </SettingsSection>
          ) : null}
          <SettingsSection palette={palette}>
            <SettingsLinkRow
              palette={palette}
              testID="group-management-leave"
              title={names.leave}
              description={
                mustTransfer
                  ? t('请先转让群主身份', 'Transfer ownership first')
                  : undefined
              }
              destructive
              disabled={!profileReady || mustTransfer}
              onPress={() => confirm('leave')}
            />
            {canDisband ? (
              <SettingsLinkRow
                palette={palette}
                testID="group-management-disband"
                title={names.disband}
                destructive
                disabled={!profileReady}
                onPress={() => confirm('disband')}
              />
            ) : null}
          </SettingsSection>
        </>
      ) : null}
    </GroupPage>
  );
}
