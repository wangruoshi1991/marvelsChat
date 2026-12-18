import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BookOpen,
  Bot,
  Box,
  House,
  Images,
  Layers,
  Newspaper,
  PencilLine,
  QrCode,
  Star,
} from 'lucide-react-native';
import { buildApiUrl } from '../../services/apiClient';
import { displayText, textFor } from '../../shared/i18n';
import {
  fontSizes,
  lineHeights,
  radii,
  semanticColors,
  spaces,
  workspaceTokens,
} from '../../shared/theme/tokens';
import {
  ManagementCard,
  ManagementGroup,
  type ManagementItem,
} from '../../shared/ui/ManagementGroup';
import { visibleSecondFloorTools, type SecondFloorTool } from '../second-floor';
import type { useMiaoxunSession } from '../session';
import type { StationContentEntry, StationPage } from './stationTypes';

type Session = ReturnType<typeof useMiaoxunSession>;

export function PersonalManagement({
  session,
  visible,
  onNavigate,
  onOpenStationContent,
  onActionMessage,
  onOpenTool,
  onOpenProfileEdit,
  onOpenQRCode,
  onOpenAvatar3d,
}: {
  session: Pick<
    Session,
    'appearance' | 'language' | 'profile' | 'user' | 'token' | 'uiPreferences'
  >;
  visible: boolean;
  onNavigate: (page: StationPage) => void;
  onOpenStationContent: (entry: StationContentEntry) => void;
  onActionMessage: (message: string) => void;
  onOpenTool: (tool: SecondFloorTool) => void;
  onOpenProfileEdit: () => void;
  onOpenQRCode: (restoreFocus?: () => void) => void;
  onOpenAvatar3d: () => void;
}) {
  const { appearance, language, profile, user, token, uiPreferences } = session;
  const colors = semanticColors[appearance];
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const qrButton = useRef<View>(null);
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const nickname = displayText(language, profile.nickname);
  const bio = displayText(language, profile.bio);
  const avatarPath = profile.avatarUrl;
  const avatarUri =
    avatarPath && /^\/api\//.test(avatarPath)
      ? buildApiUrl(avatarPath)
      : undefined;
  const actions: ManagementItem[] = [
    {
      id: 'me-collections',
      label: t('我的收藏', 'My favorites'),
      icon: Star,
      value: profile.collectionsCount,
      onPress: () =>
        onActionMessage(
          t('收藏列表暂未开放', 'The favorites list is not available yet.'),
        ),
    },
    {
      id: 'me-creations',
      label: t('我的成果', 'My outcomes'),
      icon: Layers,
      onPress: () => onNavigate('creations'),
    },
    {
      id: 'me-diary-list',
      label: t('我的日记', 'My diary'),
      icon: BookOpen,
      onPress: () => onOpenStationContent({ type: 'list', kind: 'diary' }),
    },
    {
      id: 'me-album-list',
      label: t('我的相册', 'My albums'),
      icon: Images,
      onPress: () => onOpenStationContent({ type: 'list', kind: 'album' }),
    },
    {
      id: 'me-posts',
      label: t('动态管理', 'Manage posts'),
      icon: Newspaper,
      onPress: () => onNavigate('timeline'),
    },
    {
      id: 'me-station',
      label: t('小站管理', 'Manage station'),
      icon: House,
      onPress: () => onNavigate('posts'),
    },
    {
      id: 'me-agents',
      label: t('Agent 管理', 'Manage agents'),
      icon: Bot,
      onPress: () => onNavigate('agents'),
    },
    {
      id: 'me-avatar3d',
      label: t('3D 形象', '3D avatar'),
      icon: Box,
      onPress: onOpenAvatar3d,
    },
  ];
  const tools: ManagementItem[] = [];
  const settings: ManagementItem[] = [];
  for (const { key, label, icon } of visibleSecondFloorTools(uiPreferences)) {
    const item = {
      id: 'me-tool-' + key,
      icon,
      label: t(label[0], label[1]),
      onPress: () => onOpenTool(key),
    };
    if (key === 'permissions')
      settings.push({ ...item, label: t('权限说明', 'Permissions') });
    else if (key === 'settings')
      settings.push({
        ...item,
        label: t('设置与隐私', 'Settings and privacy'),
      });
    else tools.push(item);
  }
  return (
    <ScrollView
      testID="me-home"
      style={[
        s.screen,
        { backgroundColor: colors.surface },
        !visible && s.hidden,
      ]}
      contentContainerStyle={s.content}
      contentInsetAdjustmentBehavior="never"
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <Text
        accessibilityRole="header"
        style={[s.heading, { color: colors.bodyText }]}
      >
        {t('个人管理', 'Personal management')}
      </Text>
      <ManagementCard colors={colors}>
        <View style={s.profile}>
          <View style={s.identity}>
            <View
              style={[s.avatar, { backgroundColor: colors.accentSoft }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {avatarUri && failedAvatar !== avatarUri ? (
                <Image
                  key={avatarUri}
                  testID="me-avatar-image"
                  accessibilityIgnoresInvertColors
                  source={{
                    uri: avatarUri,
                    headers: { Authorization: 'Bearer ' + token },
                  }}
                  onError={() => setFailedAvatar(avatarUri)}
                  style={s.avatar}
                />
              ) : (
                <Text
                  style={[s.initial, { color: colors.bodyText }]}
                  numberOfLines={1}
                >
                  {Array.from(profile.avatarText.trim() || nickname.trim())[0]}
                </Text>
              )}
            </View>
            <View style={s.name}>
              <Text
                accessibilityRole="header"
                style={[s.nickname, { color: colors.bodyText }]}
              >
                {nickname}
              </Text>
              {user?.aiId ? (
                <Text selectable style={[s.meta, { color: colors.mutedText }]}>
                  AI ID {user.aiId}
                </Text>
              ) : null}
            </View>
            <Pressable
              testID="me-qr"
              ref={qrButton}
              accessibilityRole="button"
              accessibilityLabel={t('我的二维码', 'My QR code')}
              style={s.qr}
              onPress={() =>
                onOpenQRCode(() => {
                  if (qrButton.current)
                    AccessibilityInfo.sendAccessibilityEvent(
                      qrButton.current,
                      'focus',
                    );
                })
              }
            >
              <QrCode size={fontSizes.size24} color={colors.bodyText} />
            </Pressable>
          </View>
          {profile.headline ? (
            <Text style={[s.headline, { color: colors.bodyText }]}>
              {profile.headline}
            </Text>
          ) : null}
          {bio ? (
            <Text
              style={[s.bio, { color: colors.mutedText }]}
              numberOfLines={3}
            >
              {bio}
            </Text>
          ) : null}
          <Pressable
            testID="me-edit"
            accessibilityRole="button"
            onPress={onOpenProfileEdit}
            style={({ pressed }) => [
              s.edit,
              { backgroundColor: pressed ? colors.accent : colors.accentSoft },
            ]}
          >
            <PencilLine
              accessible={false}
              size={fontSizes.size16}
              color={colors.bodyText}
            />
            <Text style={[s.editLabel, { color: colors.bodyText }]}>
              {t('编辑资料', 'Edit profile')}
            </Text>
          </Pressable>
        </View>
      </ManagementCard>
      <ManagementGroup
        title={t('我的操作', 'My actions')}
        colors={colors}
        items={actions}
      />
      <ManagementGroup
        title={t('工具', 'Tools')}
        colors={colors}
        items={tools}
      />
      <ManagementGroup
        title={t('设置', 'Settings')}
        colors={colors}
        items={settings}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  hidden: { display: 'none' },
  content: {
    padding: spaces.space16,
    paddingBottom: spaces.space32,
    gap: spaces.space16,
  },
  heading: {
    fontSize: fontSizes.size28,
    lineHeight: lineHeights.size28,
    fontWeight: '700',
  },
  profile: { padding: spaces.space16, gap: spaces.space12 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spaces.space12 },
  avatar: {
    width: spaces.space32 * 2,
    height: spaces.space32 * 2,
    borderRadius: radii.radius20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initial: {
    fontSize: fontSizes.size26,
    lineHeight: lineHeights.size26,
    fontWeight: '700',
  },
  name: { flex: 1, gap: spaces.space4 },
  nickname: {
    fontSize: fontSizes.size20,
    lineHeight: lineHeights.size20,
    fontWeight: '700',
  },
  meta: { fontSize: fontSizes.size14, lineHeight: lineHeights.size14 },
  qr: {
    width: workspaceTokens.minTouch,
    height: workspaceTokens.minTouch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: { ...workspaceTokens.typography.heading },
  bio: { fontSize: fontSizes.size15, lineHeight: lineHeights.size15 },
  edit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: workspaceTokens.minTouch,
    paddingHorizontal: spaces.space12,
    paddingVertical: spaces.space8,
    borderRadius: radii.radius12,
    gap: spaces.space8,
  },
  editLabel: {
    flexShrink: 1,
    fontSize: fontSizes.size15,
    lineHeight: lineHeights.size15,
    fontWeight: '600',
  },
});
