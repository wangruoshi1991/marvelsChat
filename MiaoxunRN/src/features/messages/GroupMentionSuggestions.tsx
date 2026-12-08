import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../../services/api/groupChatApi';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export type MentionMember = GroupChatDetailsDTO['members'][number];

export function GroupMentionSuggestions({
  token,
  groupId,
  revision,
  self,
  query,
  palette,
  language,
  onSelect,
  onClose,
  limitReached,
  allowAll,
  allAlreadySelected,
}: {
  token: string;
  groupId: string;
  revision?: number;
  self: string;
  query: string;
  palette: ThemeColors;
  language: Language;
  onSelect: (member: Pick<MentionMember, 'id' | 'name'>) => void;
  onClose: () => void;
  limitReached: boolean;
  allowAll?: boolean;
  allAlreadySelected?: boolean;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    revision?: number;
    attempt: number;
    members: MentionMember[] | null;
    canMentionAll?: boolean;
  }>();
  useEffect(() => {
    if (limitReached) return;
    let active = true;
    groupChatApi.details(groupId, token).then(
      details => {
        if (!active) return;
        const members =
          revision === undefined || details.revision >= revision
            ? details.members.filter(
                member => member.id !== self && member.mentionable === true,
              )
            : null;
        setResult({
          revision,
          attempt,
          members,
          canMentionAll: details.role === 'owner' || details.role === 'admin',
        });
      },
      () => {
        if (active) setResult({ revision, attempt, members: null });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, groupId, limitReached, revision, self, token]);
  const current =
    result?.revision === revision && result?.attempt === attempt
      ? result
      : undefined;
  const queryText = query.trim().toLowerCase();
  const members = current?.members;
  const filtered = members?.filter(member =>
    [member.name, member.profileName, member.aiId].some(value =>
      value?.toLowerCase().includes(queryText),
    ),
  );
  const allAvatar = t('全', '@');
  const allName = t('全体成员', 'All members');
  const showAll =
    allowAll &&
    !allAlreadySelected &&
    current?.canMentionAll &&
    Boolean(members?.length) &&
    allName.toLowerCase().includes(queryText);
  const details = (member: MentionMember) => {
    const names =
      member.profileName === member.name ? [] : [member.profileName];
    if (
      members?.some(item => item.id !== member.id && item.name === member.name)
    )
      names.push(member.aiId);
    return names.filter(Boolean).join(' · ');
  };
  return (
    <View
      testID="group-mention-suggestions"
      style={[
        s.panel,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={s.header}>
        <Text
          accessibilityRole="header"
          style={[s.title, { color: palette.text }]}
        >
          {t('选择要 @ 的成员', 'Mention a group member')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('关闭成员选择', 'Close member picker')}
          onPress={onClose}
          style={s.close}
        >
          <Text style={{ color: palette.text }}>{t('取消', 'Cancel')}</Text>
        </Pressable>
      </View>
      {limitReached ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[s.state, { color: palette.text }]}
        >
          {t(
            '每条消息最多提及 20 人次',
            'A message can contain up to 20 mentions',
          )}
        </Text>
      ) : !current ? (
        <ActivityIndicator
          accessibilityLabel={t('正在读取群成员', 'Loading members')}
          color={palette.text}
          style={s.state}
        />
      ) : members === null ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt(value => value + 1)}
          style={s.state}
        >
          <Text style={{ color: palette.text }}>
            {t(
              '群成员读取失败，点按重试',
              'Could not load members. Tap to retry.',
            )}
          </Text>
        </Pressable>
      ) : !filtered?.length && !showAll ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[s.state, { color: palette.secondaryText }]}
        >
          {t('没有匹配的群成员', 'No matching members')}
        </Text>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="always"
          nestedScrollEnabled
          style={s.list}
        >
          {showAll ? (
            <Pressable
              testID="group-mention-all"
              accessibilityRole="button"
              accessibilityLabel={allName}
              accessibilityHint={t(
                '发送后提醒当前所有其他群成员',
                'Alerts all other current group members when sent',
              )}
              onPress={() => onSelect({ id: 'all', name: allName })}
              style={[s.member, { borderColor: palette.border }]}
            >
              <Text
                style={[
                  s.avatar,
                  { backgroundColor: palette.soft, color: palette.text },
                ]}
              >
                {allAvatar}
              </Text>
              <View style={s.names}>
                <Text style={[s.title, { color: palette.text }]}>
                  {allName}
                </Text>
                <Text style={{ color: palette.secondaryText }}>
                  {t(
                    '提醒群内所有其他成员',
                    'Mention everyone else in the group',
                  )}
                </Text>
              </View>
            </Pressable>
          ) : null}
          {filtered?.map(member => {
            const subtitle = details(member);
            return (
              <Pressable
                key={member.id}
                testID={`group-mention-member-${member.id}`}
                accessibilityRole="button"
                accessibilityLabel={[member.name, subtitle]
                  .filter(Boolean)
                  .join('，')}
                onPress={() => onSelect(member)}
                style={[s.member, { borderColor: palette.border }]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    s.avatar,
                    { backgroundColor: palette.soft, color: palette.text },
                  ]}
                >
                  {member.avatarText}
                </Text>
                <View style={s.names}>
                  <Text
                    numberOfLines={1}
                    style={[s.title, { color: palette.text }]}
                  >
                    {member.name}
                  </Text>
                  {subtitle ? (
                    <Text
                      numberOfLines={1}
                      style={{ color: palette.secondaryText }}
                    >
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { borderBottomWidth: StyleSheet.hairlineWidth },
  header: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  title: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  close: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  state: { paddingHorizontal: 16, paddingVertical: 12, minHeight: 44 },
  list: { maxHeight: 168 },
  member: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 30,
    paddingVertical: 5,
    borderRadius: 7,
    textAlign: 'center',
    overflow: 'hidden',
  },
  names: { flex: 1, gap: 2 },
});
