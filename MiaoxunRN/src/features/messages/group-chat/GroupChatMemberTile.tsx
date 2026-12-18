import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import type { ThemeColors } from '../../../shared/theme';

import type { Member } from './groupChatTypes';
import { groupChatStyles as s } from './groupChatStyles';

type MemberDisplay = {
  member: Member;
  name: string;
  role: string;
  palette: ThemeColors;
  onPress?: () => void;
};

export function MemberAvatar({
  member,
  palette,
}: Pick<MemberDisplay, 'member' | 'palette'>) {
  return (
    <View style={[s.avatar, { backgroundColor: palette.soft }]}>
      <Text numberOfLines={1} style={[s.avatarText, { color: palette.text }]}>
        {member.avatarText || member.name.slice(0, 1)}
      </Text>
    </View>
  );
}

export function MemberTile({
  member,
  name,
  role,
  palette,
  onPress,
}: MemberDisplay) {
  const content = (
    <>
      <MemberAvatar member={member} palette={palette} />
      <Text numberOfLines={2} style={[s.tileText, { color: palette.text }]}>
        {name}
      </Text>
      {member.role !== 'member' ? (
        <Text
          numberOfLines={1}
          style={[s.tileRole, { color: palette.secondaryText }]}
        >
          {role}
        </Text>
      ) : null}
    </>
  );
  const props = {
    accessible: true,
    accessibilityLabel: `${name}, ${role}`,
    style: s.memberTile,
    testID: `group-management-member-${member.id}`,
  };
  return onPress ? (
    <Pressable {...props} accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    <View {...props}>{content}</View>
  );
}

export function MemberListRow({
  member,
  name,
  role,
  palette,
  onPress,
}: MemberDisplay) {
  const content = (
    <>
      <MemberAvatar member={member} palette={palette} />
      <Text style={[s.grow, { color: palette.text }]}>{name}</Text>
      <Text style={[s.secondary, { color: palette.secondaryText }]}>
        {role}
      </Text>
      {onPress ? (
        <ChevronRight size={16} color={palette.secondaryText} />
      ) : null}
    </>
  );
  const props = {
    accessible: true,
    accessibilityLabel: `${name}, ${role}`,
    style: s.member,
    testID: `group-management-member-${member.id}`,
  };
  return onPress ? (
    <Pressable {...props} accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    <View {...props}>{content}</View>
  );
}
