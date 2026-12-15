import React from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

import { Language } from '../session/useMiaoxunSession';
import { ProfileVisibilityDTO } from '../../models/api';
import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { Appearance, ThemeColors } from '../../shared/theme';
import {
  SettingsLinkRow,
  SettingsSection,
  SettingsRow,
  SettingsSegmentRow,
  SettingsSwitchRow,
} from '../../shared/settingsUi';
import { ChatHeader, SegmentedControl } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { SecondFloorPageScrollProps } from '../second-floor/secondFloorScroll';
import { AccountPasswordForm } from './AccountPasswordForm';
import { BlockedUsersList } from '../profile/BlockedUsersList';
import type {
  UIPreferencePreviewDTO,
  UIPreferences,
} from '../../models/uiPreferences';
import {
  describeUIPreferenceChanges,
  formatUIPreferenceValue,
} from '../ui/uiPreferenceDiff';

const profileVisibilityRows = [
  ['discoverable', '允许通过搜索找到我', 'Allow others to find me in search'],
  ['showBio', '展示职业资料与简介', 'Show professional profile and bio'],
  ['showAiId', '展示 AI ID', 'Show AI ID'],
  ['showCounts', '展示关注/粉丝/收藏数', 'Show counts'],
  ['showFollowingList', '允许别人查看我的关注', 'Show following list'],
  ['showFollowersList', '允许别人查看我的粉丝', 'Show followers list'],
  ['showAlbum', '展示相册', 'Show albums'],
  ['showPosts', '展示动态', 'Show posts'],
  ['showCommunity', '展示社区', 'Show community'],
  ['showActivityArea', '展示活动区域', 'Show activity area'],
] as const satisfies ReadonlyArray<
  readonly [keyof ProfileVisibilityDTO, string, string]
>;

function expansionIcon(expanded: boolean, palette: ThemeColors) {
  const Icon = expanded ? ChevronUp : ChevronDown;
  return <Icon size={16} color={palette.secondaryText} />;
}

export function SettingsScreen({
  palette,
  userName,
  userRole,
  language,
  appearance,
  profileVisibility,
  onBack,
  onSetLanguage,
  onSetAppearance,
  onUpdateProfileVisibility,
  onActionError,
  onSignOut,
  onDeleteAccount,
  onChangePassword,
  blockedUsersToken,
  active = true,
  embedded = false,
  header,
  footer,
  scrollProps,
  scrollable = true,
  uiPreferences,
  onPreviewUIPreferences,
  onConfirmUIPreferences,
  onResetUIPreferences,
  onUndoUIPreferences,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  scrollProps?: SecondFloorPageScrollProps;
  scrollable?: boolean;
  palette: ThemeColors;
  userName: string;
  userRole: string;
  language: Language;
  appearance: Appearance;
  profileVisibility: ProfileVisibilityDTO;
  onBack: () => void;
  onSetLanguage: (language: Language) => void;
  onSetAppearance: (appearance: Appearance) => void;
  onUpdateProfileVisibility: (
    visibility: Partial<ProfileVisibilityDTO>,
  ) => Promise<ProfileVisibilityDTO>;
  onActionError: (message: string) => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => void;
  onChangePassword?: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  blockedUsersToken?: string;
  active?: boolean;
  /**
   * Renders inside the second floor's `.xun-floor-panel` body: no large title,
   * no dismiss button — the floor owns those. The rows and fields are the same
   * component either way.
   */
  embedded?: false | 'standard' | 'xun';
  uiPreferences?: UIPreferences;
  onPreviewUIPreferences?: (
    instruction: string,
  ) => Promise<UIPreferencePreviewDTO>;
  onConfirmUIPreferences?: (
    previewId: string,
    baseRevision: number,
  ) => Promise<unknown>;
  onResetUIPreferences?: (baseRevision: number) => Promise<unknown>;
  onUndoUIPreferences?: (baseRevision: number) => Promise<unknown>;
}) {
  const visibilityScope = React.useMemo(
    () => ({ active, onUpdateProfileVisibility }),
    [active, onUpdateProfileVisibility],
  );
  const isCurrentVisibilityScreen = useCurrentScope(visibilityScope);
  const [visibilityExpanded, setVisibilityExpanded] = React.useState(false);
  const [blockedUsersExpanded, setBlockedUsersExpanded] = React.useState(false);
  const [accountSecurityExpanded, setAccountSecurityExpanded] =
    React.useState(false);
  const [uiExpanded, setUIExpanded] = React.useState(false);
  const [uiInstruction, setUIInstruction] = React.useState('');
  const [uiPreview, setUIPreview] =
    React.useState<UIPreferencePreviewDTO | null>(null);
  const [uiBusy, setUIBusy] = React.useState(false);
  const [uiError, setUIError] = React.useState('');
  const uiActionInFlight = React.useRef(false);
  const runUIAction = async (
    action: () => Promise<void>,
    errorZh: string,
    errorEn: string,
  ) => {
    // State disables the controls after rendering; the ref also guards two
    // presses in the same frame and competing preference operations.
    if (uiActionInFlight.current) return;
    uiActionInFlight.current = true;
    setUIBusy(true);
    setUIError('');
    try {
      await action();
    } catch (error) {
      setUIError(
        error instanceof Error
          ? error.message
          : textFor(language, errorZh, errorEn),
      );
    } finally {
      uiActionInFlight.current = false;
      setUIBusy(false);
    }
  };
  const uiPreviewChanges =
    uiPreview && uiPreferences
      ? describeUIPreferenceChanges(uiPreferences, uiPreview)
      : [];
  const updateVisibility = (
    key: keyof ProfileVisibilityDTO,
    value: boolean,
  ) => {
    if (!active || !isCurrentVisibilityScreen()) return;
    onUpdateProfileVisibility({ [key]: value }).catch(error => {
      if (!isCurrentVisibilityScreen()) return;
      onActionError(
        error instanceof Error
          ? error.message
          : textFor(language, '设置同步失败', 'Setting sync failed'),
      );
    });
  };

  const content = (
    <>
      {header}
      {embedded ? null : (
        <ChatHeader
          title={textFor(language, '设置', 'Settings')}
          palette={palette}
          language={language}
          onBack={onBack}
        />
      )}
      <SettingsSection palette={palette}>
        <SettingsLinkRow
          title={userName}
          description={
            userRole === 'admin'
              ? textFor(language, '管理员', 'Admin')
              : textFor(language, '普通用户', 'User')
          }
          palette={palette}
        />
      </SettingsSection>

      <SettingsSection
        title={textFor(language, '显示', 'Display')}
        palette={palette}
      >
        <SettingsSegmentRow
          inline
          title={textFor(language, '小站视觉', 'Station style')}
          palette={palette}
        >
          <SegmentedControl
            palette={palette}
            value={appearance}
            options={[
              { label: textFor(language, '浅色', 'Light'), value: 'light' },
              { label: textFor(language, '深色', 'Dark'), value: 'dark' },
            ]}
            onChange={onSetAppearance}
          />
        </SettingsSegmentRow>
        <SettingsSegmentRow
          inline
          title={textFor(language, '语言', 'Language')}
          palette={palette}
        >
          <SegmentedControl
            palette={palette}
            value={language}
            options={[
              { label: '中文', value: 'zh' },
              { label: 'English', value: 'en' },
            ]}
            onChange={onSetLanguage}
          />
        </SettingsSegmentRow>
      </SettingsSection>

      <SettingsSection palette={palette}>
        <SettingsLinkRow
          title={textFor(language, '隐私设置', 'Privacy settings')}
          palette={palette}
          expanded={visibilityExpanded}
          trailing={expansionIcon(visibilityExpanded, palette)}
          onPress={() => setVisibilityExpanded(current => !current)}
        />
        {visibilityExpanded &&
          profileVisibilityRows.map(([key, zh, en]) => {
            const value = profileVisibility[key];
            if (value === undefined) return null;
            return (
              <SettingsSwitchRow
                key={key}
                title={textFor(language, zh, en)}
                value={value}
                disabled={!active}
                palette={palette}
                onChange={next => updateVisibility(key, next)}
              />
            );
          })}
        {visibilityExpanded ? (
          <Text
            style={[
              styles.settingHint,
              s.sectionNote,
              { color: palette.secondaryText },
            ]}
          >
            {textFor(
              language,
              '目前只有好友可以发起私聊。',
              'Only friends can start a direct chat.',
            )}
          </Text>
        ) : null}
        {visibilityExpanded && blockedUsersToken ? (
          <SettingsLinkRow
            title={textFor(language, '已屏蔽列表', 'Blocked users')}
            palette={palette}
            expanded={blockedUsersExpanded}
            trailing={expansionIcon(blockedUsersExpanded, palette)}
            onPress={() => setBlockedUsersExpanded(current => !current)}
          />
        ) : null}
        {active &&
        visibilityExpanded &&
        blockedUsersExpanded &&
        blockedUsersToken ? (
          <View style={s.uiEditor}>
            <BlockedUsersList
              key={blockedUsersToken}
              language={language}
              palette={palette}
              token={blockedUsersToken}
            />
          </View>
        ) : null}
      </SettingsSection>

      <SettingsSection
        title={textFor(language, '通知', 'Notifications')}
        palette={palette}
      >
        <SettingsRow
          title={textFor(language, '系统推送', 'System push')}
          value={textFor(language, '暂未接入', 'Unavailable')}
          palette={palette}
        />
        <SettingsLinkRow
          title={textFor(language, '通知权限', 'Notification permissions')}
          description={textFor(
            language,
            '前往系统设置查看妙讯的通知权限',
            'View Miaoxun notification permissions in system settings',
          )}
          palette={palette}
          disabled={!active}
          onPress={async () => {
            try {
              await Linking.openSettings();
            } catch {
              onActionError(
                textFor(
                  language,
                  '无法打开系统设置，请手动打开设置并选择妙讯。',
                  'Could not open system settings. Open Settings and select Miaoxun.',
                ),
              );
            }
          }}
        />
        <Text
          style={[
            styles.settingHint,
            s.sectionNote,
            { color: palette.secondaryText },
          ]}
        >
          {textFor(
            language,
            '好友申请和入群审批结果可在讯页查看，群消息在对应会话内查看。',
            'Find friend requests and group join results in Messages. Group messages appear in their conversations.',
          )}
        </Text>
      </SettingsSection>

      {uiPreferences && onPreviewUIPreferences ? (
        <SettingsSection palette={palette}>
          <SettingsLinkRow
            title={textFor(language, 'AI 界面偏好', 'AI interface preferences')}
            palette={palette}
            expanded={uiExpanded}
            disabled={uiBusy}
            trailing={expansionIcon(uiExpanded, palette)}
            onPress={() => setUIExpanded(current => !current)}
          />
          {uiExpanded ? (
            <View style={s.uiEditor}>
              <Text style={[s.uiHint, { color: palette.secondaryText }]}>
                {textFor(
                  language,
                  '告诉 UI Agent 你想调整的按钮、布局或手势；先预览，确认后才会保存。',
                  'Describe a button, layout, or gesture change. Preview first, then confirm to save.',
                )}
              </Text>
              <TextInput
                value={uiInstruction}
                onChangeText={setUIInstruction}
                editable={!uiBusy}
                placeholder={textFor(
                  language,
                  '例如：把妙页参与 Agent 按钮放到右上角',
                  'For example: move the participating Agents button to the top right',
                )}
                placeholderTextColor={palette.secondaryText}
                multiline
                style={[
                  s.uiInput,
                  { color: palette.text, borderColor: palette.border },
                ]}
                accessibilityLabel={textFor(
                  language,
                  '界面调整描述',
                  'Interface change description',
                )}
              />
              <Pressable
                disabled={uiBusy || !uiInstruction.trim()}
                accessibilityState={{
                  disabled: uiBusy || !uiInstruction.trim(),
                  busy: uiBusy,
                }}
                accessibilityRole="button"
                accessibilityLabel={textFor(
                  language,
                  '生成预览',
                  'Preview change',
                )}
                onPress={() =>
                  runUIAction(
                    async () => {
                      setUIPreview(null);
                      setUIPreview(
                        await onPreviewUIPreferences(uiInstruction.trim()),
                      );
                    },
                    '预览失败',
                    'Preview failed',
                  )
                }
                style={[
                  s.uiPrimaryButton,
                  { backgroundColor: palette.mint },
                  (uiBusy || !uiInstruction.trim()) && s.uiDisabled,
                ]}
              >
                <Text style={[s.uiPrimaryLabel, { color: palette.background }]}>
                  {uiBusy
                    ? textFor(language, '处理中…', 'Working…')
                    : textFor(language, '生成预览', 'Preview change')}
                </Text>
              </Pressable>
              {uiError ? (
                <Text
                  accessibilityRole="alert"
                  style={[s.uiHint, { color: palette.rose }]}
                >
                  {uiError}
                </Text>
              ) : null}
              {uiPreview ? (
                <View
                  style={[
                    s.uiPreviewCard,
                    {
                      borderColor: palette.border,
                      backgroundColor: palette.surface,
                    },
                  ]}
                >
                  <Text
                    style={[styles.settingsRowTitle, { color: palette.text }]}
                  >
                    {uiPreview.intent}
                  </Text>
                  <Text style={[s.uiHint, { color: palette.secondaryText }]}>
                    {uiPreview.rationale}
                  </Text>
                  <Text style={[s.uiHint, { color: palette.secondaryText }]}>
                    {textFor(
                      language,
                      `影响页面：${
                        uiPreview.affectedSurfaces.join('、') || '当前页面'
                      }`,
                      `Affected surfaces: ${
                        uiPreview.affectedSurfaces.join(', ') || 'current page'
                      }`,
                    )}
                  </Text>
                  <View
                    accessibilityLabel={textFor(
                      language,
                      '界面调整前后对比',
                      'Interface change comparison',
                    )}
                    style={s.uiPreviewChanges}
                  >
                    <Text style={[s.uiChangeTitle, { color: palette.text }]}>
                      {textFor(language, '调整前后', 'Before and after')}
                    </Text>
                    {uiPreviewChanges.length ? (
                      uiPreviewChanges.map(change => (
                        <Text
                          key={`${change.path}:${String(change.after)}`}
                          style={[s.uiHint, { color: palette.secondaryText }]}
                        >
                          {`${change.path}: ${formatUIPreferenceValue(
                            change.before,
                          )} → ${formatUIPreferenceValue(change.after)}`}
                        </Text>
                      ))
                    ) : (
                      <Text
                        style={[s.uiHint, { color: palette.secondaryText }]}
                      >
                        {textFor(
                          language,
                          '没有检测到可应用的变化。',
                          'No applicable changes were detected.',
                        )}
                      </Text>
                    )}
                  </View>
                  <View style={s.uiPreviewActions}>
                    {onConfirmUIPreferences && uiPreviewChanges.length > 0 ? (
                      <Pressable
                        disabled={uiBusy}
                        accessibilityState={{ disabled: uiBusy, busy: uiBusy }}
                        accessibilityRole="button"
                        accessibilityLabel={textFor(
                          language,
                          '应用调整',
                          'Apply',
                        )}
                        onPress={() =>
                          runUIAction(
                            async () => {
                              await onConfirmUIPreferences(
                                uiPreview.id,
                                uiPreview.baseRevision,
                              );
                              setUIPreview(null);
                              setUIInstruction('');
                            },
                            '应用失败',
                            'Apply failed',
                          )
                        }
                        style={[
                          s.uiPrimaryButton,
                          { backgroundColor: palette.mint },
                          uiBusy && s.uiDisabled,
                        ]}
                      >
                        <Text
                          style={[
                            s.uiPrimaryLabel,
                            { color: palette.background },
                          ]}
                        >
                          {textFor(language, '应用调整', 'Apply')}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      disabled={uiBusy}
                      accessibilityState={{ disabled: uiBusy, busy: uiBusy }}
                      accessibilityRole="button"
                      onPress={() => setUIPreview(null)}
                      style={[
                        s.uiSecondaryButton,
                        { borderColor: palette.border },
                        uiBusy && s.uiDisabled,
                      ]}
                    >
                      <Text
                        style={[s.uiSecondaryLabel, { color: palette.text }]}
                      >
                        {textFor(language, '撤销预览', 'Discard preview')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
              {onResetUIPreferences ? (
                <Pressable
                  disabled={uiBusy}
                  accessibilityState={{ disabled: uiBusy, busy: uiBusy }}
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '恢复界面默认设置',
                    'Restore interface defaults',
                  )}
                  onPress={() =>
                    runUIAction(
                      async () => {
                        await onResetUIPreferences(uiPreferences.revision);
                        setUIPreview(null);
                      },
                      '恢复默认失败',
                      'Reset failed',
                    )
                  }
                  style={uiBusy && s.uiDisabled}
                >
                  <Text style={[s.uiHint, { color: palette.mint }]}>
                    {textFor(
                      language,
                      '恢复界面默认设置',
                      'Restore interface defaults',
                    )}
                  </Text>
                </Pressable>
              ) : null}
              {onUndoUIPreferences ? (
                <Pressable
                  disabled={uiBusy}
                  accessibilityState={{ disabled: uiBusy, busy: uiBusy }}
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '撤销上一次已应用调整',
                    'Undo last applied change',
                  )}
                  onPress={() =>
                    runUIAction(
                      async () => {
                        await onUndoUIPreferences(uiPreferences.revision);
                        setUIPreview(null);
                      },
                      '撤销调整失败',
                      'Undo failed',
                    )
                  }
                  style={uiBusy && s.uiDisabled}
                >
                  <Text style={[s.uiHint, { color: palette.mint }]}>
                    {textFor(
                      language,
                      '撤销上一次已应用调整',
                      'Undo last applied change',
                    )}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </SettingsSection>
      ) : null}
      <SettingsSection
        title={textFor(language, '账户', 'Account')}
        palette={palette}
      >
        {onChangePassword ? (
          <SettingsLinkRow
            title={textFor(language, '账号安全', 'Account security')}
            description={textFor(language, '修改密码', 'Change password')}
            palette={palette}
            expanded={accountSecurityExpanded}
            trailing={expansionIcon(accountSecurityExpanded, palette)}
            onPress={() => setAccountSecurityExpanded(current => !current)}
          />
        ) : null}
        {active && accountSecurityExpanded && onChangePassword ? (
          <View style={s.uiEditor}>
            <AccountPasswordForm
              language={language}
              palette={palette}
              onSubmit={async (current, next) => {
                await onChangePassword(current, next);
                setAccountSecurityExpanded(false);
              }}
            />
          </View>
        ) : null}
        <SettingsLinkRow
          title={textFor(language, '退出登录', 'Log out')}
          description={textFor(
            language,
            '退出会撤销服务端会话并清除本机登录态。',
            'This revokes the server session and clears this device.',
          )}
          destructive
          palette={palette}
          onPress={onSignOut}
        />
        <SettingsLinkRow
          title={textFor(language, '注销账号', 'Delete account')}
          description={textFor(
            language,
            '永久删除账号及相关数据。',
            'Permanently delete the account and related data.',
          )}
          destructive
          palette={palette}
          onPress={onDeleteAccount}
        />
      </SettingsSection>
      {footer}
    </>
  );

  const contentStyle = [
    styles.settingsContent,
    embedded && styles.settingsContentEmbedded,
    embedded === 'xun' && s.floorContent,
    embedded && scrollable && s.floorContentGrow,
  ];
  if (!scrollable) return <View style={contentStyle}>{content}</View>;
  return (
    <ScrollView
      {...scrollProps}
      scrollEnabled
      style={[
        embedded && s.floorScroll,
        !embedded && { backgroundColor: palette.background },
      ]}
      contentContainerStyle={contentStyle}
    >
      {content}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  // A nested ScrollView must stay constrained by the floor panel's viewport.
  // Without an explicit zero basis, iOS can lay the embedded settings list at
  // its content height, leaving no native scroll range and making the floor
  // return gesture see every swipe as a bottom release.
  floorScroll: { flex: 1, flexBasis: 0, minHeight: 0 },
  floorContentGrow: { flexGrow: 1 },
  floorContent: {
    paddingTop: 8,
    paddingHorizontal: 17,
    paddingBottom: 24,
    gap: 12,
  },
  sectionNote: { paddingHorizontal: 16, paddingVertical: 8 },
  uiEditor: { paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  uiHint: { fontSize: 12, lineHeight: 18 },
  uiInput: {
    minHeight: 68,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    textAlignVertical: 'top',
    marginTop: 8,
  },
  uiPrimaryButton: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  uiPrimaryLabel: { fontSize: 13, fontWeight: '700' },
  uiDisabled: { opacity: 0.5 },
  uiSecondaryButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  uiSecondaryLabel: { fontSize: 13, fontWeight: '600' },
  uiPreviewCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginTop: 10,
    gap: 6,
  },
  uiPreviewChanges: {
    borderTopWidth: 1,
    borderTopColor: '#0000001a',
    paddingTop: 8,
    gap: 3,
  },
  uiChangeTitle: { fontSize: 12, fontWeight: '700' },
  uiPreviewActions: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
});
