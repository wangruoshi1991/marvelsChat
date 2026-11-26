import React, { useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { textFor } from '../../shared/i18n';
import { SettingGroup, SettingsSwitchRow } from '../../shared/settingsUi';
import { Palette } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { Language } from '../session/useMiaoxunSession';
import { GroupChatMembersSection } from './GroupChatMembersSection';
import { GroupChatManagementScreen } from './GroupChatManagementScreen';
import type { GroupChatDetailsDTO } from '../../services/api/groupChatApi';
import type { GroupAnnouncementState } from '../../services/api/groupAnnouncementApi';
import {
  ChatHistorySearch,
  type ChatHistoryShortcutKind,
} from './ChatHistorySearch';
import type { MessageDTO } from '../../models/api';
import { ChatPageModal } from './ChatPageModal';
import { ConversationConfirmation } from './ConversationActionsSheet';

type SettingsPage =
  | { kind: 'group' }
  | { kind: 'search'; attachmentKind?: ChatHistoryShortcutKind }
  | { kind: 'clear'; busy?: boolean; error?: string };

export function ThreadSettingsSheet({
  visible,
  threadId,
  muted,
  palette,
  language,
  onClose,
  onSetMuted,
  onClearHistory,
  onOpenProfile,
  onOpenMessage,
  token,
  groupId,
  groupManagementEnabled = false,
  groupJoinApprovalEnabled = false,
  groupMentionsEnabled = false,
  groupAnnouncementReadEnabled = false,
  groupAnnouncementVersion,
  groupAnnouncementSyncVersion,
  groupManagementRevision,
  groupMembershipStatus,
  currentUserId,
  onGroupChanged,
  onGroupAnnouncementChanged,
  searchFiltersEnabled = false,
  historyRevision = 0,
  deletedMessageIds,
  recalledMessageIds,
  hasLeftGroup,
  onGroupLeft,
  onActionError,
}: {
  visible: boolean;
  threadId: string;
  muted: boolean;
  palette: Palette;
  language: Language;
  onClose: () => void;
  onSetMuted: (muted: boolean) => Promise<void>;
  onClearHistory?: () => Promise<void>;
  onOpenProfile?: () => void;
  onOpenMessage?: (message: MessageDTO) => void;
  token?: string;
  groupId?: string | null;
  groupManagementEnabled?: boolean;
  groupJoinApprovalEnabled?: boolean;
  groupMentionsEnabled?: boolean;
  groupAnnouncementReadEnabled?: boolean;
  groupAnnouncementVersion?: number;
  groupAnnouncementSyncVersion?: number;
  groupManagementRevision?: number;
  groupMembershipStatus?: 'active' | 'left' | 'removed';
  currentUserId?: string;
  onGroupChanged?: (details?: GroupChatDetailsDTO) => void | Promise<void>;
  onGroupAnnouncementChanged?: (state: GroupAnnouncementState) => void;
  searchFiltersEnabled?: boolean;
  historyRevision?: number;
  deletedMessageIds?: ReadonlySet<string>;
  recalledMessageIds?: ReadonlySet<string>;
  hasLeftGroup?: boolean;
  onGroupLeft?: (revision?: number) => void | Promise<void>;
  onActionError: (message: string) => void;
}) {
  const scope = useMemo(
    () => ({ visible, token, threadId }),
    [visible, token, threadId],
  );
  const isCurrentSheet = useCurrentScope(scope);
  const latestWrite = useRef(0);
  const [navigation, setNavigation] = React.useState<{
    scope: object;
    page: SettingsPage;
  }>();
  const clearWrite = useRef<{ scope: object } | undefined>(undefined);
  const groupBack = useRef<(() => void) | undefined>(undefined);
  const rememberGroupBack = React.useCallback((close?: () => void) => {
    groupBack.current = close;
  }, []);
  const groupReadOnly =
    hasLeftGroup ||
    groupMembershipStatus === 'left' ||
    groupMembershipStatus === 'removed';
  const canOpenGroup = Boolean(
    groupId &&
      token &&
      currentUserId &&
      groupManagementEnabled &&
      onGroupLeft &&
      !groupReadOnly,
  );
  const canOpenSearch = Boolean(token && onOpenMessage);
  const openPage = navigation?.scope === scope ? navigation.page : undefined;
  const groupOpen = openPage?.kind === 'group' && canOpenGroup;
  const search =
    openPage?.kind === 'search' &&
    canOpenSearch &&
    (!openPage.attachmentKind || searchFiltersEnabled)
      ? openPage
      : undefined;
  const clear =
    openPage?.kind === 'clear' && onClearHistory ? openPage : undefined;
  const picker = useRef<{ scope: object; close: () => void } | undefined>(
    undefined,
  );
  const searchScope = useMemo(
    () => ({ scope, historyRevision, searchFiltersEnabled, groupId }),
    [scope, historyRevision, searchFiltersEnabled, groupId],
  );
  const navigate = (page?: SettingsPage) => {
    if (!visible || !isCurrentSheet()) return;
    groupBack.current = undefined;
    picker.current = undefined;
    setNavigation(page ? { scope, page } : undefined);
  };

  const updateMuted = (nextMuted: boolean) => {
    if (!visible || !isCurrentSheet()) return;
    const write = ++latestWrite.current;
    onSetMuted(nextMuted).catch(error => {
      if (!isCurrentSheet() || write !== latestWrite.current) return;
      onActionError(
        error instanceof Error
          ? error.message
          : textFor(language, '设置同步失败', 'Setting sync failed'),
      );
    });
  };

  const openProfile = () => {
    closeSheet();
    onOpenProfile?.();
  };
  const closeSheet = () => {
    if (!visible || !isCurrentSheet()) return;
    navigate();
    onClose();
  };
  const cancelClear = () => {
    if (clearWrite.current?.scope !== scope) navigate();
  };
  const confirmClear = async () => {
    if (
      !clear ||
      !onClearHistory ||
      !isCurrentSheet() ||
      clearWrite.current?.scope === scope
    )
      return;
    const write = { scope };
    clearWrite.current = write;
    setNavigation({ scope, page: { kind: 'clear', busy: true } });
    try {
      await onClearHistory();
      if (isCurrentSheet()) closeSheet();
    } catch (error) {
      if (isCurrentSheet()) {
        setNavigation({
          scope,
          page: {
            kind: 'clear',
            error:
              error instanceof Error && error.message
                ? error.message
                : textFor(
                    language,
                    '清空失败，请重试。',
                    'Could not clear history. Try again.',
                  ),
          },
        });
      }
    } finally {
      if (clearWrite.current === write) clearWrite.current = undefined;
    }
  };
  const handleModalBack = () => {
    if (clear) {
      cancelClear();
    } else if (groupOpen) {
      if (groupBack.current) groupBack.current();
      else navigate();
    } else if (!search) {
      closeSheet();
    } else if (picker.current?.scope === searchScope) {
      picker.current.close();
    } else {
      navigate();
    }
  };

  return (
    <ChatPageModal
      backgroundColor={palette.background}
      onBack={handleModalBack}
      backGestureEnabled={!clear?.busy}
      testID="chat-thread-settings-page"
      visible={visible}
    >
      {groupOpen && groupId && token && currentUserId && onGroupLeft ? (
        <GroupChatManagementScreen
          key={`${groupId}:${currentUserId}`}
          token={token}
          groupId={groupId}
          currentUserId={currentUserId}
          groupRevision={groupManagementRevision}
          groupJoinApprovalEnabled={groupJoinApprovalEnabled}
          groupMentionsEnabled={groupMentionsEnabled}
          groupAnnouncementReadEnabled={groupAnnouncementReadEnabled}
          groupAnnouncementVersion={groupAnnouncementVersion}
          groupAnnouncementSyncVersion={groupAnnouncementSyncVersion}
          palette={palette}
          language={language}
          onBack={() => navigate()}
          onNestedBackChange={rememberGroupBack}
          onGroupChanged={onGroupChanged}
          onGroupAnnouncementChanged={onGroupAnnouncementChanged}
          onGroupLeft={revision => {
            navigate();
            return onGroupLeft(revision);
          }}
        />
      ) : search && token && onOpenMessage ? (
        <ChatHistorySearch
          key={`${threadId}:${historyRevision}:${searchFiltersEnabled}:${
            search.attachmentKind || ''
          }`}
          searchFiltersEnabled={searchFiltersEnabled}
          enableSenderFilter={searchFiltersEnabled && Boolean(groupId)}
          initialAttachmentKind={search.attachmentKind}
          deletedMessageIds={deletedMessageIds}
          recalledMessageIds={recalledMessageIds}
          onFilterPickerOpenChange={close => {
            picker.current = close ? { scope: searchScope, close } : undefined;
          }}
          threadId={threadId}
          token={token}
          palette={palette}
          language={language}
          onClose={() => navigate()}
          onOpenMessage={message => {
            closeSheet();
            onOpenMessage(message);
          }}
        />
      ) : clear ? (
        <View style={s.screen}>
          <ChatHeader
            title={textFor(language, '清空聊天记录', 'Clear chat history')}
            language={language}
            palette={palette}
            onBack={cancelClear}
          />
          <ScrollView contentContainerStyle={s.confirmation}>
            <ConversationConfirmation
              action="clear"
              busy={Boolean(clear.busy)}
              error={clear.error ?? ''}
              language={language}
              palette={palette}
              onClose={cancelClear}
              onConfirm={confirmClear}
            />
          </ScrollView>
        </View>
      ) : (
        <View style={s.screen}>
          <ChatHeader
            title={textFor(language, '聊天设置', 'Chat settings')}
            language={language}
            palette={palette}
            onBack={closeSheet}
          />
          <ScrollView
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
          >
            {onOpenProfile ? (
              <SettingGroup
                title={textFor(language, '联系人', 'Contact')}
                palette={palette}
              >
                <SettingsLink
                  title={textFor(language, '查看主页', 'View profile')}
                  palette={palette}
                  onPress={openProfile}
                />
              </SettingGroup>
            ) : null}
            {groupId && token && onGroupLeft && groupManagementEnabled ? (
              <SettingGroup
                title={textFor(language, '群聊', 'Group')}
                palette={palette}
              >
                {groupReadOnly ? (
                  <Text
                    testID="group-history-retained"
                    style={{ color: palette.secondaryText }}
                  >
                    {groupMembershipStatus === 'removed'
                      ? textFor(
                          language,
                          '你已被移出群聊。仍可查看自己的旧记录。',
                          'You were removed from the group. Your existing history is available.',
                        )
                      : textFor(
                          language,
                          '你已退出群聊。仍可查看自己的旧记录。',
                          'You left the group. Your existing history is available.',
                        )}
                  </Text>
                ) : (
                  <SettingsLink
                    title={textFor(language, '群聊资料', 'Group info')}
                    palette={palette}
                    disabled={!canOpenGroup}
                    onPress={() => navigate({ kind: 'group' })}
                  />
                )}
              </SettingGroup>
            ) : groupId && token && onGroupLeft ? (
              <GroupChatMembersSection
                groupId={groupId}
                token={token}
                palette={palette}
                language={language}
                enabled={visible}
                hasLeft={groupReadOnly}
                onGroupLeft={onGroupLeft}
                onActionError={onActionError}
              />
            ) : null}
            <SettingGroup
              title={textFor(language, '通知', 'Notifications')}
              palette={palette}
            >
              <SettingsSwitchRow
                title={textFor(language, '消息免打扰', 'Mute notifications')}
                value={muted}
                palette={palette}
                onChange={updateMuted}
              />
            </SettingGroup>
            {canOpenSearch ? (
              <SettingGroup
                title={textFor(
                  language,
                  '查找与共享内容',
                  'Search and shared content',
                )}
                palette={palette}
              >
                <SettingsLink
                  title={textFor(
                    language,
                    '查找聊天记录',
                    'Search chat history',
                  )}
                  testID="chat-settings-search"
                  palette={palette}
                  onPress={() => navigate({ kind: 'search' })}
                />
                {searchFiltersEnabled ? (
                  <>
                    <SettingsLink
                      title={textFor(language, '聊天图片', 'Chat photos')}
                      testID="chat-settings-shared-photos"
                      palette={palette}
                      onPress={() =>
                        navigate({ kind: 'search', attachmentKind: 'image' })
                      }
                    />
                    <SettingsLink
                      title={textFor(language, '聊天文件', 'Chat files')}
                      testID="chat-settings-shared-files"
                      palette={palette}
                      onPress={() =>
                        navigate({ kind: 'search', attachmentKind: 'file' })
                      }
                    />
                  </>
                ) : null}
              </SettingGroup>
            ) : null}
            {onClearHistory ? (
              <SettingGroup
                title={textFor(language, '聊天记录管理', 'History management')}
                palette={palette}
              >
                <SettingsLink
                  title={textFor(
                    language,
                    '清空聊天记录',
                    'Clear chat history',
                  )}
                  testID="chat-settings-clear-history"
                  palette={palette}
                  destructive
                  onPress={() => navigate({ kind: 'clear' })}
                />
              </SettingGroup>
            ) : null}
          </ScrollView>
        </View>
      )}
    </ChatPageModal>
  );
}

function SettingsLink({
  title,
  testID,
  palette,
  onPress,
  disabled,
  destructive,
}: {
  title: string;
  testID?: string;
  palette: Palette;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        pressed && { backgroundColor: palette.soft },
      ]}
    >
      <Text
        style={[
          s.label,
          {
            color: disabled
              ? palette.secondaryText
              : destructive
              ? palette.rose
              : palette.text,
          },
        ]}
      >
        {title}
      </Text>
      <ChevronRight size={17} color={palette.secondaryText} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 14, paddingVertical: 12 },
  confirmation: { gap: 8, padding: 16 },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  label: { flex: 1, fontSize: 15, fontWeight: '600' },
});
