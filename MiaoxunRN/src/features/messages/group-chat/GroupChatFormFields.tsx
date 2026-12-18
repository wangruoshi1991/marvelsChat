import React from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import type { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';

import { groupChatStyles as s } from './groupChatStyles';

export function Label({
  palette,
  children,
}: {
  palette: ThemeColors;
  language: Language;
  children: React.ReactNode;
}) {
  return (
    <Text style={[s.label, { color: palette.secondaryText }]}>{children}</Text>
  );
}

export function Feedback({
  palette,
  error = false,
  children,
}: {
  palette: ThemeColors;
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

export function Action({
  destructiveColors,
  palette,
  label,
  id,
  disabled,
  destructive,
  secondary,
  busy,
  onPress,
}: {
  palette: ThemeColors;
  language: Language;
  destructiveColors: { text: string; background: string };
  label: string;
  id: string;
  disabled?: boolean;
  destructive?: boolean;
  secondary?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const color = secondary
    ? palette.text
    : destructive
    ? destructiveColors.text
    : palette.surface;
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        !secondary && {
          backgroundColor: destructive
            ? destructiveColors.background
            : palette.text,
        },
        pressed && s.pressed,
        (disabled || busy) && s.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[s.strong, { color }]}>{label}</Text>
      )}
    </Pressable>
  );
}
