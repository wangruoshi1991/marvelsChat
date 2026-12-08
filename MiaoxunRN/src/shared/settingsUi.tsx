import React from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { IconComponent } from './ui';
import { styles } from './styles';
import { ThemeColors } from './theme';

export function SettingsSection({
  title,
  palette,
  children,
}: {
  title?: string;
  palette: ThemeColors;
  children: React.ReactNode;
}) {
  return (
    <View>
      {title ? (
        <Text
          accessibilityRole="header"
          style={[list.heading, { color: palette.secondaryText }]}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={[
          list.section,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        {React.Children.map(
          React.Children.toArray(children),
          (child, index) => (
            <View
              style={
                index > 0 && [
                  list.separator,
                  { borderTopColor: palette.border },
                ]
              }
            >
              {child}
            </View>
          ),
        )}
      </View>
    </View>
  );
}

export function SettingsLinkRow({
  title,
  value,
  valueTestID,
  valueNumberOfLines,
  description,
  palette,
  onPress,
  disabled,
  expanded,
  destructive,
  testID,
  trailing,
}: {
  title: string;
  value?: string;
  valueTestID?: string;
  valueNumberOfLines?: number;
  description?: string;
  palette: ThemeColors;
  onPress?: () => void;
  disabled?: boolean;
  expanded?: boolean;
  destructive?: boolean;
  testID?: string;
  trailing?: React.ReactNode;
}) {
  const copy = (
    <>
      <View style={list.copy}>
        <Text
          style={[
            list.title,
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
        {description ? (
          <Text style={[list.description, { color: palette.secondaryText }]}>
            {description}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          testID={valueTestID}
          numberOfLines={valueNumberOfLines}
          style={[list.value, { color: palette.secondaryText }]}
        >
          {value}
        </Text>
      ) : null}
      {trailing ??
        (onPress ? (
          <ChevronRight size={16} color={palette.secondaryText} />
        ) : null)}
    </>
  );
  if (!onPress)
    return (
      <View style={list.row} testID={testID}>
        {copy}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityValue={value ? { text: value } : undefined}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        list.row,
        pressed && { backgroundColor: palette.soft },
      ]}
    >
      {copy}
    </Pressable>
  );
}

export function SettingGroup({
  title,
  palette,
  children,
}: {
  title: string;
  palette: ThemeColors;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.settingGroup,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.settingTitle, { color: palette.secondaryText }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function SettingsSegmentRow({
  title,
  palette,
  inline,
  children,
}: {
  title: string;
  palette: ThemeColors;
  inline?: boolean;
  children: React.ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const sideBySide = inline && fontScale < 1.35;
  return (
    <View
      style={
        sideBySide
          ? [list.row, list.segment]
          : [styles.settingsSegmentRow, inline && list.stackedSegment]
      }
    >
      <Text
        style={
          inline
            ? [list.title, sideBySide && list.copy, { color: palette.text }]
            : [styles.settingsSegmentTitle, { color: palette.secondaryText }]
        }
      >
        {title}
      </Text>
      {sideBySide ? (
        <View style={list.segmentControl}>{children}</View>
      ) : (
        children
      )}
    </View>
  );
}

export function SettingsActionButton({
  title,
  palette,
  primary,
  disabled,
  onPress,
}: {
  title: string;
  palette: ThemeColors;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const textColor = primary ? '#ffffff' : palette.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.settingsActionButton,
        {
          backgroundColor: primary ? palette.mint : palette.soft,
          borderColor: palette.border,
        },
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.settingsActionButtonText, { color: textColor }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function SettingsRow({
  title,
  value,
  palette,
  icon: Icon,
}: {
  title: string;
  value: string;
  palette: ThemeColors;
  icon?: IconComponent;
}) {
  return (
    <View style={list.row}>
      <View style={styles.settingsRowTitleWrap}>
        {Icon ? (
          <Icon color={palette.mint} size={16} strokeWidth={2.4} />
        ) : null}
        <Text style={[list.title, list.copy, { color: palette.text }]}>
          {title}
        </Text>
      </View>
      <Text style={[list.value, { color: palette.secondaryText }]}>
        {value}
      </Text>
    </View>
  );
}

export function SettingsSwitchRow({
  title,
  value,
  palette,
  disabled,
  onChange,
  testID,
}: {
  title: string;
  value: boolean;
  palette: ThemeColors;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  testID?: string;
}) {
  return (
    <View style={list.row}>
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[list.copy, list.title, { color: palette.text }]}
      >
        {title}
      </Text>
      <Switch
        testID={testID}
        accessibilityLabel={title}
        disabled={disabled}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: palette.soft, true: `${palette.mint}66` }}
        thumbColor={value ? palette.mint : palette.secondaryText}
      />
    </View>
  );
}

const list = StyleSheet.create({
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  separator: { borderTopWidth: StyleSheet.hairlineWidth },
  heading: {
    fontSize: 13,
    fontWeight: '500',
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  segment: { flexWrap: 'wrap', rowGap: 6 },
  segmentControl: { width: 146, maxWidth: '100%' },
  stackedSegment: { paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '500' },
  description: { fontSize: 12, marginTop: 3 },
  value: { fontSize: 14, flexShrink: 1, maxWidth: '54%', textAlign: 'right' },
});
