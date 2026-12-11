import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { textFor } from '../../shared/i18n';
import {
  SettingsLinkRow,
  SettingsSection,
  SettingsSwitchRow,
} from '../../shared/settingsUi';
import { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useReduceMotion } from '../../shared/useReduceMotion';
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
import { ChatPageSurface } from './ChatPageSurface';
import { ConversationConfirmation } from './ConversationActionsSheet';

type SettingsPage =
  | { kind: 'group' }
  | { kind: 'search'; attachmentKind?: ChatHistoryShortcutKind }
  | { kind: 'clear'; busy?: boolean; error?: string };

export type ThreadSettingsProps = {
  visible: boolean;
  threadId: string;
  muted: boolean;
  palette: ThemeColors;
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
  groupMemberMuteEnabled?: boolean;
  groupReadReceipts?: {
    value?: boolean;
    saving: boolean;
    loading: boolean;
    error: boolean;
    onChange: (value: boolean) => void;
    onRetry: () => void;
  };
  groupAnnouncementReadEnabled?: boolean;
  groupAnnouncementVersion?: number;
  groupAnnouncementSyncVersion?: number;
  groupManagementRevision?: number;
  groupMembershipStatus?: 'active' | 'left' | 'removed';
  groupDisbanded?: boolean;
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
  callOwnsBack?: boolean;
  reduceMotion?: boolean;
  onBackActionChange?: (back?: () => void) => void;
};

export function ThreadSettingsScreen({
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
  ...props
}: Omit<ThreadSettingsProps, 'visible' | 'onClose'> & {
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const closing = useRef(false);
  const panelBack = useRef<(() => void) | undefined>(undefined);
  const registerBack = useCallback((back?: () => void) => {
    panelBack.current = back;
  }, []);
  const close = () => {
    if (!navigation.isFocused()) return;
    closing.current = true;
    try {
      navigation.goBack();
    } finally {
      closing.current = false;
    }
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      navigation.dispatch(data.action);
    } else if (!callOwnsBack && navigation.isFocused()) {
      panelBack.current?.();
    }
  });
  useAndroidEscape(focused && !callOwnsBack, () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else panelBack.current?.();
  });
  return (
    <SafeAreaProvider>
      <ThreadSettingsSheet
        {...props}
        visible
        onClose={close}
        callOwnsBack={callOwnsBack}
        onBackActionChange={registerBack}
      />
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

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
  groupMemberMuteEnabled = false,
  groupReadReceipts,
  groupAnnouncementReadEnabled = false,
  groupAnnouncementVersion,
  groupAnnouncementSyncVersion,
  groupManagementRevision,
  groupMembershipStatus,
  groupDisbanded,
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
  callOwnsBack = false,
  reduceMotion: reduceMotionOverride,
  onBackActionChange,
}: ThreadSettingsProps) {
  const systemReduceMotion = useReduceMotion();
  const reduceMotion = reduceMotionOverride ?? systemReduceMotion;
  const scope = useMemo(
    () => ({ visible, token, threadId }),
    [visible, token, threadId],
  );
  const isCurrentSheet = useCurrentScope(scope);
  const closed = useRef<object | undefined>(undefined);
  const isOpen = () => visible && isCurrentSheet() && closed.current !== scope;
  const latestWrite = useRef(0);
  const [navigation, setNavigation] = React.useState<{
    scope: object;
    page: SettingsPage;
  }>();
  const clearWrite = useRef<{ scope: object } | undefined>(undefined);
  const groupBack = useRef<(() => void) | undefined>(undefined);
  const rememberGroupBack = React.useCallback((closeGroup?: () => void) => {
    groupBack.current = closeGroup;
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
    if (!isOpen() || callOwnsBack) return;
    groupBack.current = undefined;
    picker.current = undefined;
    setNavigation(page ? { scope, page } : undefined);
  };

  const updateMuted = (nextMuted: boolean) => {
    if (!isOpen() || callOwnsBack) return;
    const write = ++latestWrite.current;
    onSetMuted(nextMuted).catch(error => {
      if (!isOpen() || write !== latestWrite.current) return;
      onActionError(
        error instanceof Error
          ? error.message
          : textFor(language, '设置同步失败', 'Setting sync failed'),
      );
    });
  };

  const closeSheet = (afterWrite = false) => {
    if (!isOpen() || (!afterWrite && callOwnsBack)) return false;
    closed.current = scope;
    onClose();
    return true;
  };
  const openProfile = () => {
    if (closeSheet()) onOpenProfile?.();
  };
  const cancelClear = () => {
    if (clearWrite.current?.scope !== scope) navigate();
  };
  const confirmClear = async () => {
    if (
      !clear ||
      !onClearHistory ||
      !isOpen() ||
      callOwnsBack ||
      clearWrite.current?.scope === scope
    )
      return;
    const write = { scope };
    clearWrite.current = write;
    setNavigation({ scope, page: { kind: 'clear', busy: true } });
    try {
      await onClearHistory();
      closeSheet(true);
    } catch (error) {
      if (isOpen()) {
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
  const handleBack = () => {
    if (!isOpen() || callOwnsBack) return;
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
  useLayoutEffect(() => {
    onBackActionChange?.(visible ? handleBack : undefined);
    return () => onBackActionChange?.();
  });
  if (!visible) return null;

  return (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={handleBack}
      backGestureEnabled={!clear?.busy && !callOwnsBack}
      reduceMotion={reduceMotion}
      testID="chat-thread-settings-page"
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
          groupMemberMuteEnabled={groupMemberMuteEnabled}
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
            if (closeSheet()) onOpenMessage(message);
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
            onBack={() => closeSheet()}
          />
          <ScrollView
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
          >
            {onOpenProfile ? (
              <SettingsSection palette={palette}>
                <SettingsLinkRow
                  title={textFor(language, '查看主页', 'View profile')}
                  palette={palette}
                  onPress={openProfile}
                />
              </SettingsSection>
            ) : null}
            {groupId && token && onGroupLeft && groupManagementEnabled ? (
              <SettingsSection palette={palette}>
                {groupReadOnly ? (
                  <Text
                    testID="group-history-retained"
                    style={[s.retainedNotice, { color: palette.secondaryText }]}
                  >
                    {groupDisbanded
                      ? textFor(
                          language,
                          '群聊已解散。仍可查看自己的旧记录。',
                          'The group was disbanded. Your existing history is available.',
                        )
                      : groupMembershipStatus === 'removed'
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
                  <SettingsLinkRow
                    title={textFor(language, '群聊资料', 'Group info')}
                    palette={palette}
                    disabled={!canOpenGroup}
                    onPress={() => navigate({ kind: 'group' })}
                  />
                )}
              </SettingsSection>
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
            <SettingsSection palette={palette}>
              <SettingsSwitchRow
                title={textFor(language, '消息免打扰', 'Mute notifications')}
                value={muted}
                palette={palette}
                onChange={updateMuted}
              />
            </SettingsSection>
            {groupId && !groupReadOnly && groupReadReceipts ? (
              <View testID="chat-group-read-receipts-setting">
                <SettingsSection
                  title={textFor(
                    language,
                    '群回执隐私',
                    'Group receipt privacy',
                  )}
                  palette={palette}
                >
                  {groupReadReceipts.value !== undefined ? (
                    <SettingsSwitchRow
                      testID="chat-group-read-receipts-switch"
                      title={textFor(
                        language,
                        '本群共享已读状态',
                        'Share read status in this group',
                      )}
                      value={groupReadReceipts.value}
                      palette={palette}
                      disabled={
                        groupReadReceipts.saving || groupReadReceipts.loading
                      }
                      onChange={groupReadReceipts.onChange}
                    />
                  ) : null}
                  {groupReadReceipts.error ? (
                    <SettingsLinkRow
                      palette={palette}
                      title={textFor(
                        language,
                        '回执设置同步失败，点击重试',
                        'Could not sync receipt settings. Retry',
                      )}
                      onPress={groupReadReceipts.onRetry}
                    />
                  ) : groupReadReceipts.saving ||
                    groupReadReceipts.loading ||
                    groupReadReceipts.value === undefined ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      style={[
                        s.retainedNotice,
                        { color: palette.secondaryText },
                      ]}
                    >
                      {groupReadReceipts.saving
                        ? textFor(
                            language,
                            '正在保存已读设置…',
                            'Saving read receipt settings…',
                          )
                        : textFor(
                            language,
                            '正在加载已读设置…',
                            'Loading read receipt settings…',
                          )}
                    </Text>
                  ) : null}
                  <Text
                    style={[s.retainedNotice, { color: palette.secondaryText }]}
                  >
                    {textFor(
                      language,
                      '开启后，仅消息发送者能看到共享已读人数。小群中可能据此推断成员阅读情况。关闭会撤回你的已读共享；已送达回执仍会正常记录。',
                      'Only the sender sees the total shared read count. It may reveal who read a message in a small group. Turning sharing off withdraws your reads. Delivery receipts continue.',
                    )}
                  </Text>
                </SettingsSection>
              </View>
            ) : null}
            {canOpenSearch ? (
              <SettingsSection
                title={textFor(
                  language,
                  '查找与共享内容',
                  'Search and shared content',
                )}
                palette={palette}
              >
                <SettingsLinkRow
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
                  <SettingsLinkRow
                    title={textFor(language, '聊天图片', 'Chat photos')}
                    testID="chat-settings-shared-photos"
                    palette={palette}
                    onPress={() =>
                      navigate({ kind: 'search', attachmentKind: 'image' })
                    }
                  />
                ) : null}
                {searchFiltersEnabled ? (
                  <SettingsLinkRow
                    title={textFor(language, '聊天文件', 'Chat files')}
                    testID="chat-settings-shared-files"
                    palette={palette}
                    onPress={() =>
                      navigate({ kind: 'search', attachmentKind: 'file' })
                    }
                  />
                ) : null}
              </SettingsSection>
            ) : null}
            {onClearHistory ? (
              <SettingsSection palette={palette}>
                <SettingsLinkRow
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
              </SettingsSection>
            ) : null}
          </ScrollView>
        </View>
      )}
    </ChatPageSurface>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 14, paddingVertical: 12 },
  confirmation: { gap: 8, padding: 16 },
  retainedNotice: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 14 },
});
