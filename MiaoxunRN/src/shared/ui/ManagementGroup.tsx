import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import {
  fontSizes,
  lineHeights,
  radii,
  spaces,
  workspaceTokens,
  type SemanticColors,
} from '../theme/tokens';

export function ManagementCard({
  colors,
  children,
}: {
  colors: SemanticColors;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        s.card,
        { backgroundColor: colors.raisedSurface, borderColor: colors.border },
      ]}
    >
      {children}
    </View>
  );
}

export type ManagementItem = {
  id: string;
  label: string;
  icon: LucideIcon;
} & (
  | { onPress: () => void; value?: number }
  | { value: number; onPress?: never }
);

export function ManagementGroup({
  colors,
  title,
  items,
}: {
  colors: SemanticColors;
  title: string;
  items: ManagementItem[];
}) {
  if (!items.length) return null;
  return (
    <View style={s.group}>
      <Text
        accessibilityRole="header"
        style={[s.title, { color: colors.mutedText }]}
      >
        {title}
      </Text>
      <ManagementCard colors={colors}>
        {items.map(({ id, label, icon: Icon, onPress, value }, index) => (
          <Pressable
            key={id}
            testID={id}
            accessible
            accessibilityRole={onPress ? 'button' : 'text'}
            accessibilityLabel={
              value === undefined ? label : label + ' ' + value
            }
            disabled={!onPress}
            onPress={onPress}
            style={({ pressed }) => [
              s.row,
              index > 0 && [s.divider, { borderTopColor: colors.border }],
              pressed && { backgroundColor: colors.accentSoft },
            ]}
          >
            <View style={[s.icon, { backgroundColor: colors.accentSoft }]}>
              <Icon
                accessible={false}
                color={colors.bodyText}
                size={fontSizes.size20}
              />
            </View>
            <Text style={[s.label, { color: colors.bodyText }]}>{label}</Text>
            {value !== undefined ? (
              <Text style={[s.value, { color: colors.mutedText }]}>
                {value}
              </Text>
            ) : null}
            {onPress ? (
              <ChevronRight
                accessible={false}
                color={colors.mutedText}
                size={fontSizes.size18}
              />
            ) : null}
          </Pressable>
        ))}
      </ManagementCard>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.radius20,
    overflow: 'hidden',
  },
  group: { gap: spaces.space8 },
  title: {
    paddingHorizontal: spaces.space4,
    fontSize: fontSizes.size15,
    lineHeight: lineHeights.size15,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: workspaceTokens.minTouch,
    paddingVertical: spaces.space12,
    paddingHorizontal: spaces.space16,
    gap: spaces.space12,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  icon: { borderRadius: radii.radius12, padding: spaces.space8 },
  label: { flex: 1, ...workspaceTokens.typography.heading },
  value: {
    fontSize: fontSizes.size16,
    lineHeight: lineHeights.size16,
    fontVariant: ['tabular-nums'],
  },
});
