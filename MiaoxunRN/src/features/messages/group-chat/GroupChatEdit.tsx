import React from 'react';
import { Text, TextInput, View } from 'react-native';
import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../../../services/api/groupChatApi';

import type { Page, GroupChatProps } from './groupChatTypes';
import { groupChatStyles as s } from './groupChatStyles';
import { Action, Feedback, Label } from './GroupChatFormFields';
import { groupNicknameError } from './groupChatLabels';
import { couldSubmit, type GroupChatActions } from './useGroupChatActions';
import { GroupPage } from './GroupChatPage';

const maxAnnouncementLength = 500;

export function renderNickname(
  page: Extract<Page, { kind: 'nickname' }>,
  { groupId, token }: GroupChatProps,
  {
    common,
    t,
    closeNested,
    error,
    ownNickname,
    currentRevision,
    profileReady,
    canEditNickname,
    update,
    ownMember,
    setPage,
    writing,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  const { palette, language } = common;
  const nickname = page.nickname.trim();
  const invalid =
    /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(
      page.nickname,
    ) || nickname.length > 30;
  const canSave =
    !invalid &&
    nickname !== ownNickname &&
    couldSubmit(currentRevision, profileReady, canEditNickname);
  const save = () => {
    if (!canSave) return;
    update(page.revision, () =>
      groupChatApi.updateNickname(
        groupId,
        { nickname, baseRevision: page.revision },
        token,
      ),
    );
  };
  return (
    <GroupPage
      {...common}
      title={t('我在本群的昵称', 'My name in this group')}
      onBack={closeNested}
    >
      <Label {...common}>
        {t(
          '最多 30 个字符。留空后使用个人昵称。',
          'Up to 30 characters. Leave blank to use your profile name.',
        )}
      </Label>
      <TextInput
        testID="group-management-nickname-input"
        accessibilityLabel={t('我在本群的昵称', 'My name in this group')}
        value={page.nickname}
        placeholder={ownMember?.profileName}
        placeholderTextColor={palette.secondaryText}
        onChangeText={value => setPage({ ...page, nickname: value })}
        editable={!writing && Boolean(canEditNickname)}
        maxLength={30}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="done"
        onSubmitEditing={save}
        style={[
          s.input,
          {
            color: palette.text,
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
      />
      {error || !currentRevision || invalid ? (
        <Feedback palette={palette} error>
          {error ||
            (!currentRevision
              ? t(
                  '群资料已被更新，请返回后重新编辑。',
                  'Group info changed. Go back and edit again.',
                )
              : groupNicknameError(language))}
        </Feedback>
      ) : null}
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-nickname-save"
        label={t('保存群昵称', 'Save group name')}
        busy={writing}
        disabled={!canSave}
        onPress={save}
      />
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-nickname-cancel"
        label={t('取消', 'Cancel')}
        secondary
        disabled={writing}
        onPress={closeNested}
      />
    </GroupPage>
  );
}

export function renderPublishAnnouncement(
  page: Extract<Page, { kind: 'publish-announcement' }>,
  {
    common,
    t,
    closeNested,
    error,
    details,
    canManage,
    profileReady,
    writing,
    saveEdit,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  const { palette } = common;
  const { draft } = page;
  const announcement = draft.announcement.trim();
  const publish = Boolean(announcement);
  const stale = draft.revision !== details?.revision || !canManage;
  return (
    <GroupPage
      {...common}
      title={
        publish
          ? t('发布群公告', 'Publish announcement')
          : t('清除群公告', 'Clear announcement')
      }
      onBack={closeNested}
    >
      <Label {...common}>
        {publish
          ? t(
              '发出后，群成员会收到群内提醒，并可确认已读。',
              'Group members will see a reminder and can confirm they have read it.',
            )
          : t(
              '清除后，群成员将看不到这条公告及其提醒。',
              'This removes the announcement and its reminder for group members.',
            )}
      </Label>
      {publish ? (
        <Text
          testID="group-management-announcement-preview"
          style={[s.body, { color: palette.text }]}
        >
          {announcement}
        </Text>
      ) : null}
      {error || stale ? (
        <Feedback palette={palette} error>
          {error ||
            t(
              '群资料已变化，请返回重新核对。',
              'Group info changed. Go back and review the draft.',
            )}
        </Feedback>
      ) : null}
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-announcement-publish"
        label={
          publish
            ? t('确认发布', 'Publish')
            : t('确认清除', 'Clear announcement')
        }
        destructive={!publish}
        disabled={!profileReady || stale}
        busy={writing}
        onPress={() => saveEdit(draft)}
      />
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-announcement-cancel"
        label={t('返回编辑', 'Back to editing')}
        secondary
        disabled={writing}
        onPress={closeNested}
      />
    </GroupPage>
  );
}

export function renderGroupEdit(
  page: Extract<Page, { kind: 'edit' }>,
  details: GroupChatDetailsDTO,
  { groupAnnouncementReadEnabled }: GroupChatProps,
  {
    common,
    t,
    closeNested,
    error,
    currentRevision,
    profileReady,
    canManage,
    setPage,
    writing,
    navigate,
    edit,
    saveEdit,
  }: GroupChatActions,
  destructiveColors: React.ComponentProps<typeof Action>['destructiveColors'],
) {
  const { palette } = common;
  const title = page.title.trim();
  const announcement = page.announcement.trim();
  const changed =
    title !== details.title || announcement !== details.announcement;
  const announcementChanged = announcement !== details.announcement;
  const ready = Boolean(
    title && changed && couldSubmit(currentRevision, profileReady, canManage),
  );
  return (
    <GroupPage
      {...common}
      title={t('编辑群资料', 'Edit group info')}
      onBack={closeNested}
    >
      <View style={s.field}>
        <Label {...common}>{t('群名称', 'Group name')}</Label>
        <TextInput
          testID="group-management-title"
          accessibilityLabel={t('群名称', 'Group name')}
          value={page.title}
          onChangeText={value => setPage({ ...page, title: value })}
          editable={!writing && canManage}
          maxLength={80}
          style={[
            s.input,
            {
              color: palette.text,
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        />
      </View>
      <View style={s.field}>
        <Label {...common}>{t('群公告', 'Group announcement')}</Label>
        <TextInput
          testID="group-management-announcement"
          accessibilityLabel={t('群公告', 'Group announcement')}
          value={page.announcement}
          onChangeText={value => setPage({ ...page, announcement: value })}
          editable={!writing && canManage}
          maxLength={maxAnnouncementLength}
          multiline
          style={[
            s.input,
            s.announcementInput,
            {
              color: palette.text,
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        />
        <Text
          testID="group-management-announcement-length"
          style={[s.label, { color: palette.secondaryText }]}
          accessibilityLabel={t(
            `公告长度 ${page.announcement.length} / ${maxAnnouncementLength}`,
            `Announcement length ${page.announcement.length} of ${maxAnnouncementLength}`,
          )}
        >
          {`${page.announcement.length} / ${maxAnnouncementLength}`}
        </Text>
      </View>
      {error || !currentRevision ? (
        <Feedback palette={palette} error>
          {error ||
            t(
              '群资料已被更新，请返回后重新编辑。',
              'Group info changed. Go back and edit again.',
            )}
        </Feedback>
      ) : null}
      {!currentRevision && profileReady && canManage ? (
        <>
          {page.originalTitle !== details.title ? (
            <Label {...common}>
              {t(
                `当前群名称：${details.title}`,
                `Current group name: ${details.title}`,
              )}
            </Label>
          ) : null}
          {page.originalAnnouncement !== details.announcement ? (
            <>
              <Label {...common}>
                {t('当前群公告', 'Current announcement')}
              </Label>
              <Text
                testID="group-management-announcement-current"
                style={[s.body, { color: palette.text }]}
              >
                {details.announcement || t('暂无公告', 'No announcement')}
              </Text>
            </>
          ) : null}
          <Action
            destructiveColors={destructiveColors}
            {...common}
            id="group-management-edit-review"
            secondary
            label={t(
              '按最新资料继续编辑',
              'Review against the latest group info',
            )}
            onPress={() => {
              navigate({
                ...edit(details),
                title:
                  page.title.trim() === page.originalTitle
                    ? details.title
                    : page.title,
                announcement:
                  page.announcement.trim() === page.originalAnnouncement
                    ? details.announcement
                    : page.announcement,
              });
            }}
          />
        </>
      ) : null}
      <Action
        destructiveColors={destructiveColors}
        {...common}
        id="group-management-save"
        label={t('保存群资料', 'Save group info')}
        disabled={!ready}
        busy={writing}
        onPress={() => {
          if (!ready) return;
          if (groupAnnouncementReadEnabled && announcementChanged)
            navigate({ kind: 'publish-announcement', draft: page });
          else saveEdit(page);
        }}
      />
    </GroupPage>
  );
}
