import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, ChevronRight } from 'lucide-react-native';
import type { NoticeDTO } from '../../models/api';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export type GroupJoinTasks = {
  notices: NoticeDTO[];
  onOpen: (notice?: NoticeDTO) => void;
};

export function GroupJoinTaskNotices({
  palette,
  language,
  fontSize,
  tasks,
}: {
  palette: ThemeColors;
  language: Language;
  fontSize: number;
  tasks?: GroupJoinTasks;
}) {
  if (!tasks) return null;
  return (
    <View style={s.section}>
      {tasks.notices
        .filter(notice => !notice.readAt)
        .map(notice => (
          <JoinRequestRow
            key={notice.id}
            palette={palette}
            fontSize={fontSize}
            title={
              notice.kind === 'group.join.approved'
                ? textFor(
                    language,
                    '入群申请已通过',
                    'Group join request approved',
                  )
                : textFor(
                    language,
                    '入群申请未通过',
                    'Group join request declined',
                  )
            }
            onPress={() => tasks.onOpen(notice)}
          />
        ))}
      <JoinRequestRow
        palette={palette}
        fontSize={fontSize}
        title={textFor(language, '入群申请', 'Group join requests')}
        onPress={() => tasks.onOpen()}
      />
    </View>
  );
}

function JoinRequestRow({
  palette,
  fontSize,
  title,
  onPress,
}: {
  palette: ThemeColors;
  fontSize: number;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[
        s.row,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Bell color={palette.secondaryText} size={18} />
      <Text style={[s.label, { color: palette.text, fontSize }]}>{title}</Text>
      <ChevronRight color={palette.secondaryText} size={18} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  section: { alignSelf: 'stretch', gap: 6 },
  row: {
    minHeight: 44,
    alignSelf: 'stretch',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: { flex: 1, fontWeight: '600' },
});
