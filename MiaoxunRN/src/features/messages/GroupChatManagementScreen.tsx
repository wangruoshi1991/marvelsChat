import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ChevronRight,
  ClipboardCheck,
  Megaphone,
  Pencil,
  QrCode,
  UserPlus,
} from 'lucide-react-native';
import {
  groupChatApi,
  type GroupChatDetailsDTO,
  type GroupChatRole,
} from '../../services/api/groupChatApi';
import { MiaoxunApiError } from '../../services/api/http';
import type { GroupAnnouncementState } from '../../services/api/groupAnnouncementApi';
import { textFor } from '../../shared/i18n';
import { SettingGroup } from '../../shared/settingsUi';
import type { Palette } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { GroupChatInvitePicker } from './GroupChatInvitePicker';
import { ChatGroupAnnouncementPanel } from './ChatGroupAnnouncementSheet';
import { GroupJoinManagementScreen } from './GroupJoinManagementScreen';

type Member = GroupChatDetailsDTO['members'][number];
type Intent = 'leave' | 'remove' | 'transfer' | 'promote' | 'demote';
type Confirmation = {
  kind: 'confirm';
  action: Intent;
  member?: Member;
  revision: number;
};
type EditPage = {
  kind: 'edit';
  title: string;
  announcement: string;
  originalTitle: string;
  originalAnnouncement: string;
  revision: number;
};
type Page =
  | EditPage
  | { kind: 'publish-announcement'; draft: EditPage }
  | { kind: 'announcement' }
  | { kind: 'nickname'; nickname: string; revision: number }
  | { kind: 'invite'; revision: number }
  | { kind: 'member'; id: string }
  | { kind: 'join-code' | 'join-requests' }
  | Confirmation;

type Props = {
  token: string;
  groupId: string;
  currentUserId: string;
  groupRevision?: number;
  groupJoinApprovalEnabled?: boolean;
  groupMentionsEnabled?: boolean;
  groupAnnouncementReadEnabled?: boolean;
  groupAnnouncementVersion?: number;
  groupAnnouncementSyncVersion?: number;
  palette: Palette;
  language: Language;
  onBack: () => void;
  onNestedBackChange: (close?: () => void) => void;
  onGroupChanged?: (details?: GroupChatDetailsDTO) => void | Promise<void>;
  onGroupAnnouncementChanged?: (state: GroupAnnouncementState) => void;
  onGroupLeft: (revision?: number) => void | Promise<void>;
};

export function GroupChatManagementScreen({
  token,
  groupId,
  currentUserId,
  groupRevision,
  groupJoinApprovalEnabled,
  groupMentionsEnabled,
  groupAnnouncementReadEnabled,
  groupAnnouncementVersion,
  groupAnnouncementSyncVersion,
  palette,
  language,
  onBack,
  onNestedBackChange,
  onGroupChanged,
  onGroupAnnouncementChanged,
  onGroupLeft,
}: Props) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const scope = useMemo(
    () => ({ token, groupId, currentUserId }),
    [token, groupId, currentUserId],
  );
  const isCurrent = useCurrentScope(scope);
  const [details, setDetails] = useState<GroupChatDetailsDTO>();
  const [page, setPage] = useState<Page>();
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const latest = useRef<GroupChatDetailsDTO | undefined>(undefined);
  const expectedRevision = useRef<number | undefined>(undefined);
  expectedRevision.current = groupRevision;
  const write = useRef<object | null>(null);
  const read = useRef<object | null>(null);
  const groupChanged = useRef(onGroupChanged);
  groupChanged.current = onGroupChanged;
  const common = { palette, language };

  const project = useCallback((value: GroupChatDetailsDTO) => {
    if (value.revision < (latest.current?.revision ?? 0)) return false;
    if (value.revision < (expectedRevision.current ?? 0)) return false;
    latest.current = value;
    setDetails(value);
    return true;
  }, []);

  const load = useCallback(
    async (showError = true) => {
      if (!isCurrent()) return;
      const request = {};
      read.current = request;
      const active = () => isCurrent() && read.current === request;
      setLoading(true);
      if (showError) setError('');
      try {
        const value = await groupChatApi.details(groupId, token);
        if (active() && !project(value) && showError)
          setError(
            textFor(
              language,
              '群状态正在同步，请刷新。',
              'Group state is syncing. Refresh to continue.',
            ),
          );
      } catch (issue) {
        if (!active()) return;
        if (issue instanceof MiaoxunApiError && issue.status === 404) {
          setDetails(undefined);
          latest.current = undefined;
          Promise.resolve(groupChanged.current?.()).catch(() => undefined);
        }
        if (showError) setError(groupError(language, issue, true));
      } finally {
        if (active()) setLoading(false);
      }
    },
    [groupId, isCurrent, language, project, token],
  );

  useEffect(() => {
    if (!latest.current || (groupRevision ?? 0) > latest.current.revision)
      load();
  }, [groupRevision, load]);

  const navigate = (next?: Page) => {
    if (write.current) return;
    Keyboard.dismiss();
    setPage(next);
    setError('');
    setFeedback('');
  };
  const closeNested = () => {
    if (page?.kind === 'confirm' && page.member)
      navigate({ kind: 'member', id: page.member.id });
    else if (page?.kind === 'publish-announcement' && !write.current)
      setPage(page.draft);
    else navigate();
  };
  const confirmationBack = useRef<(() => void) | undefined>(undefined);
  const rememberConfirmationBack = useCallback((close?: () => void) => {
    confirmationBack.current = close;
  }, []);
  const nestedCloseRef = useRef(closeNested);
  nestedCloseRef.current = () => (confirmationBack.current ?? closeNested)();
  const nestedBack = Boolean(page);
  useEffect(() => {
    onNestedBackChange(nestedBack ? () => nestedCloseRef.current() : undefined);
    return () => onNestedBackChange();
  }, [nestedBack, onNestedBackChange]);

  const update = async (
    revision: number,
    run: () => Promise<GroupChatDetailsDTO>,
  ) => {
    if (write.current || !isCurrent()) return;
    if (
      revision !== latest.current?.revision ||
      (expectedRevision.current ?? 0) > revision
    ) {
      setError(
        groupError(
          language,
          new MiaoxunApiError('', { code: 'GROUP_STATE_CHANGED' }),
        ),
      );
      return;
    }
    const request = {};
    write.current = request;
    const active = () => isCurrent() && write.current === request;
    setWriting(true);
    setError('');
    setFeedback('');
    try {
      const value = await run();
      if (!active()) return;
      project(value);
      setPage(undefined);
      setFeedback(t('已保存', 'Saved'));
      try {
        await groupChanged.current?.(value);
      } catch {
        if (active())
          setFeedback(
            t(
              '已保存，会话列表同步失败。',
              'Saved. Could not refresh the conversation list.',
            ),
          );
      }
    } catch (issue) {
      if (!active()) return;
      setError(groupError(language, issue));
      if (
        issue instanceof MiaoxunApiError &&
        (issue.status === 403 || issue.status === 404 || issue.status === 409)
      )
        await load(false);
    } finally {
      if (active()) setWriting(false);
      if (write.current === request) write.current = null;
    }
  };
  const leave = async () => {
    if (write.current || !isCurrent()) return;
    const request = {};
    write.current = request;
    setWriting(true);
    setError('');
    try {
      const result = await groupChatApi.leave(groupId, token);
      if (isCurrent()) await onGroupLeft(result.groupManagementRevision);
    } catch (issue) {
      if (isCurrent()) {
        setError(groupError(language, issue));
        if (
          issue instanceof MiaoxunApiError &&
          (issue.status === 404 || issue.status === 409)
        )
          await load(false);
      }
    } finally {
      if (isCurrent()) setWriting(false);
      if (write.current === request) write.current = null;
    }
  };

  const names = {
    leave: t('退出群聊', 'Leave group'),
    remove: t('移出群聊', 'Remove from group'),
    transfer: t('转让群主', 'Transfer ownership'),
    promote: t('设为管理员', 'Make admin'),
    demote: t('取消管理员', 'Remove admin role'),
  };
  const canManage = details?.role === 'owner' || details?.role === 'admin';
  const ownMember = details?.members.find(entry => entry.id === currentUserId);
  const ownNickname = ownMember?.nickname ?? '';
  const canEditNickname = groupMentionsEnabled && Boolean(ownMember);
  const isOwner = details?.role === 'owner';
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
  const confirm = (action: Intent, member?: Member) =>
    details &&
    navigate({ kind: 'confirm', action, member, revision: details.revision });
  const pressConfirmation = (intent: Confirmation) => {
    const { member, action, revision } = intent;
    if (action === 'leave') {
      if (!mustTransfer) leave();
      return;
    }
    if (!member) return;
    const base = { baseRevision: revision };
    update(revision, () => {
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
    });
  };
  const member =
    page?.kind === 'member'
      ? details?.members.find(item => item.id === page.id)
      : undefined;
  const currentRevision =
    page && 'revision' in page && details?.revision === page.revision;
  const goBack = () => {
    if (!write.current) onBack();
  };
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

  if (page?.kind === 'nickname' && details) {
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
          {...common}
          id="group-management-nickname-save"
          label={t('保存群昵称', 'Save group name')}
          busy={writing}
          disabled={!canSave}
          onPress={save}
        />
        <Action
          {...common}
          id="group-management-nickname-cancel"
          label={t('取消', 'Cancel')}
          disabled={writing}
          onPress={closeNested}
        />
      </GroupPage>
    );
  }

  if (page?.kind === 'publish-announcement') {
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
          {...common}
          id="group-management-announcement-cancel"
          label={t('返回编辑', 'Back to editing')}
          disabled={writing}
          onPress={closeNested}
        />
      </GroupPage>
    );
  }

  if (page?.kind === 'edit' && details) {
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
        <Label {...common}>{t('群名称', 'Group name')}</Label>
        <TextInput
          testID="group-management-title"
          accessibilityLabel={t('群名称', 'Group name')}
          value={page.title}
          onChangeText={value => setPage({ ...page, title: value })}
          editable={!writing}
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
        <Label {...common}>{t('群公告', 'Group announcement')}</Label>
        <TextInput
          testID="group-management-announcement"
          accessibilityLabel={t('群公告', 'Group announcement')}
          value={page.announcement}
          onChangeText={value => setPage({ ...page, announcement: value })}
          editable={!writing}
          maxLength={500}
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
              {...common}
              id="group-management-edit-review"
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

  if (page?.kind === 'confirm' && details) {
    const target = page.member?.name ?? '';
    const explanation =
      page.action === 'leave'
        ? t(
            '退出后仍可查看自己的旧记录。',
            'Your existing history stays available.',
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
          {...common}
          id="group-management-confirm"
          label={names[page.action]}
          destructive={page.action === 'remove' || page.action === 'leave'}
          busy={writing}
          disabled={!couldSubmit(currentRevision, profileReady, allowed)}
          onPress={() => pressConfirmation(page)}
        />
        <Action
          {...common}
          id="group-management-cancel"
          label={t('取消', 'Cancel')}
          disabled={writing}
          onPress={closeNested}
        />
      </GroupPage>
    );
  }

  if (page?.kind === 'member') {
    return (
      <GroupPage
        {...common}
        title={member?.name ?? t('群成员', 'Group member')}
        onBack={closeNested}
      >
        {member ? (
          <>
            <Label {...common}>{roleText(language, member.role)}</Label>
            {canActOn(member) && profileReady ? (
              <>
                {isOwner ? (
                  <>
                    <Action
                      {...common}
                      id="group-management-change-role"
                      label={
                        names[member.role === 'admin' ? 'demote' : 'promote']
                      }
                      onPress={() =>
                        confirm(
                          member.role === 'admin' ? 'demote' : 'promote',
                          member,
                        )
                      }
                    />
                    <Action
                      {...common}
                      id="group-management-transfer"
                      label={names.transfer}
                      onPress={() => confirm('transfer', member)}
                    />
                  </>
                ) : null}
                <Action
                  {...common}
                  id="group-management-remove"
                  label={names.remove}
                  destructive
                  onPress={() => confirm('remove', member)}
                />
              </>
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
            {...common}
            id="group-management-retry"
            label={t('重试读取群资料', 'Retry loading group info')}
            onPress={() => load()}
          />
        </>
      ) : null}
      {feedback ? <Feedback palette={palette}>{feedback}</Feedback> : null}
      {details ? (
        <>
          <SettingGroup title={t('群资料', 'Group details')} palette={palette}>
            <Text
              testID="group-management-current-title"
              style={[s.title, { color: palette.text }]}
            >
              {details.title}
            </Text>
            <Label {...common}>{t('群公告', 'Group announcement')}</Label>
            <Text
              testID="group-management-current-announcement"
              numberOfLines={groupAnnouncementReadEnabled ? 3 : undefined}
              style={[s.body, { color: palette.text }]}
            >
              {details.announcement || t('暂无公告', 'No announcement')}
            </Text>
            {groupAnnouncementReadEnabled ? (
              <Action
                {...common}
                id="group-management-open-announcement"
                label={t('查看群公告', 'View group announcement')}
                icon={Megaphone}
                onPress={() => navigate({ kind: 'announcement' })}
              />
            ) : null}
            {canManage ? (
              <Action
                {...common}
                id="group-management-edit"
                label={t('编辑群资料', 'Edit group info')}
                icon={Pencil}
                disabled={!profileReady}
                onPress={() => navigate(edit(details))}
              />
            ) : null}
          </SettingGroup>
          {canEditNickname ? (
            <SettingGroup
              title={t('我在本群的昵称', 'My name in this group')}
              palette={palette}
            >
              <Text
                testID="group-management-current-nickname"
                style={[s.body, { color: palette.text }]}
              >
                {ownMember?.name}
              </Text>
              <Action
                {...common}
                id="group-management-nickname-edit"
                label={t('编辑我的群昵称', 'Edit my group name')}
                icon={Pencil}
                disabled={!profileReady}
                onPress={() =>
                  navigate({
                    kind: 'nickname',
                    nickname: ownNickname,
                    revision: details.revision,
                  })
                }
              />
            </SettingGroup>
          ) : null}
          {canManage && groupJoinApprovalEnabled ? (
            <SettingGroup
              title={t('入群管理', 'Join settings')}
              palette={palette}
            >
              <Action
                {...common}
                id="group-management-join-code"
                label={t('群二维码', 'Group QR code')}
                icon={QrCode}
                disabled={!profileReady}
                onPress={() => navigate({ kind: 'join-code' })}
              />
              <Action
                {...common}
                id="group-management-join-requests"
                label={t('入群审批', 'Join requests')}
                icon={ClipboardCheck}
                disabled={!profileReady}
                onPress={() => navigate({ kind: 'join-requests' })}
              />
            </SettingGroup>
          ) : null}
          <SettingGroup
            title={t(
              `群成员（${details.members.length}）`,
              `Members (${details.members.length})`,
            )}
            palette={palette}
          >
            {canManage ? (
              <Action
                {...common}
                id="group-management-invite"
                label={
                  slots
                    ? t('邀请好友', 'Invite friends')
                    : t('群人数已满', 'Group is full')
                }
                icon={UserPlus}
                disabled={!profileReady || !slots}
                onPress={() =>
                  navigate({ kind: 'invite', revision: details.revision })
                }
              />
            ) : null}
            {details.members.map(entry => {
              const role = roleText(language, entry.role);
              const self = entry.id === currentUserId;
              const actionable = profileReady && canActOn(entry);
              const row = (
                <>
                  <View style={[s.avatar, { backgroundColor: palette.soft }]}>
                    <Text style={{ color: palette.text }}>
                      {entry.avatarText || entry.name.slice(0, 1)}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[s.grow, { color: palette.text }]}
                  >
                    {entry.name}
                    {self ? t('（我）', ' (you)') : ''}
                  </Text>
                  <Text style={{ color: palette.secondaryText }}>{role}</Text>
                  {actionable ? (
                    <ChevronRight size={15} color={palette.secondaryText} />
                  ) : null}
                </>
              );
              return actionable ? (
                <Pressable
                  key={entry.id}
                  testID={`group-management-member-${entry.id}`}
                  accessibilityRole="button"
                  style={[s.member, { borderColor: palette.border }]}
                  onPress={() => navigate({ kind: 'member', id: entry.id })}
                >
                  {row}
                </Pressable>
              ) : (
                <View
                  key={entry.id}
                  testID={`group-management-member-${entry.id}`}
                  style={[s.member, { borderColor: palette.border }]}
                >
                  {row}
                </View>
              );
            })}
          </SettingGroup>
          {mustTransfer ? (
            <Label {...common}>
              {t(
                '群主退出前需先转让群主身份。',
                'Transfer ownership before leaving the group.',
              )}
            </Label>
          ) : null}
          <Action
            {...common}
            id="group-management-leave"
            label={names.leave}
            destructive
            disabled={!profileReady || mustTransfer}
            onPress={() => confirm('leave')}
          />
        </>
      ) : null}
    </GroupPage>
  );
}

function couldSubmit(current?: boolean, ready?: boolean, allowed?: boolean) {
  return Boolean(current && ready && allowed);
}

function roleText(language: Language, role: GroupChatRole) {
  switch (role) {
    case 'owner':
      return textFor(language, '群主', 'Owner');
    case 'admin':
      return textFor(language, '管理员', 'Admin');
    case 'member':
      return textFor(language, '成员', 'Member');
  }
}

function groupNicknameError(language: Language) {
  return textFor(
    language,
    '群昵称过长或包含不支持的字符，请修改后再试。',
    'The group nickname is too long or contains unsupported characters.',
  );
}

function groupError(language: Language, issue: unknown, loading = false) {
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
    default:
      return loading
        ? t('加载群资料失败，请重试。', 'Could not load group info. Try again.')
        : t(
            '群操作未获确认，请重试。',
            'The group change was not confirmed. Try again.',
          );
  }
}

function GroupPage({
  title,
  palette,
  language,
  onBack,
  children,
}: {
  title: string;
  palette: Palette;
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

function Label({
  palette,
  children,
}: {
  palette: Palette;
  language: Language;
  children: React.ReactNode;
}) {
  return (
    <Text style={[s.label, { color: palette.secondaryText }]}>{children}</Text>
  );
}

function Feedback({
  palette,
  error = false,
  children,
}: {
  palette: Palette;
  error?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Text
      accessibilityRole={error ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={[s.label, { color: error ? palette.rose : palette.secondaryText }]}
    >
      {children}
    </Text>
  );
}

function Action({
  palette,
  label,
  id,
  disabled,
  destructive,
  busy,
  onPress,
  icon: Icon,
}: {
  palette: Palette;
  language: Language;
  label: string;
  id: string;
  disabled?: boolean;
  destructive?: boolean;
  busy?: boolean;
  onPress: () => void;
  icon?: typeof Pencil;
}) {
  const color = destructive ? palette.rose : palette.text;
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        s.action,
        { backgroundColor: palette.soft, borderColor: palette.border },
        (disabled || busy) && s.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {Icon ? <Icon size={17} color={color} /> : null}
          <Text style={[s.strong, { color }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  content: { paddingVertical: 12, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', paddingHorizontal: 12 },
  label: { paddingHorizontal: 12, paddingVertical: 6 },
  body: { paddingHorizontal: 12, paddingBottom: 8, lineHeight: 21 },
  grow: { flex: 1 },
  strong: { fontWeight: '700', flexShrink: 1 },
  disabled: { opacity: 0.55 },
  action: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    minHeight: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 12,
  },
  announcementInput: { minHeight: 110, textAlignVertical: 'top' },
  member: {
    minHeight: 52,
    gap: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
    flexDirection: 'row',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
