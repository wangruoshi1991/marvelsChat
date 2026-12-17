import React from 'react';
import { Pressable, Text } from 'react-native';
import { albumStyles as styles } from './chatAlbumStyles';

export function AlbumTextButton({
  label,
  color,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  color: string;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[styles.textButton, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonCopy, { color }]}>{label}</Text>
    </Pressable>
  );
}
