import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import type { Palette } from '../../shared/theme';
import { isV6Palette } from '../../shared/v6Palette';
import { workspacePalette } from '../../shared/workspacePalette';

export function miaoShortcutCardColors(palette: Palette) {
  return isV6Palette(palette)
    ? {
        surface: '#FFFFFF',
        text: '#10121E',
        secondaryText: '#777777',
      }
    : workspacePalette(palette);
}

export function MiaoShortcutCard({
  palette,
  style,
  ...props
}: React.ComponentProps<typeof Animated.View> & { palette: Palette }) {
  return (
    <Animated.View
      {...props}
      style={[
        styles.card,
        { backgroundColor: miaoShortcutCardColors(palette).surface },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    top: 3,
    left: 28,
    right: 28,
    borderRadius: 19,
    shadowColor: '#000000',
    shadowOpacity: 0.09,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
});
