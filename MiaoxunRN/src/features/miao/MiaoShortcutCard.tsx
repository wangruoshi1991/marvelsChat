import { isV6Scheme } from '../../shared/theme/schemes';
import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import type { ThemeColors } from '../../shared/theme';
import { workspacePalette } from '../../shared/workspacePalette';

export function miaoShortcutCardColors(palette: ThemeColors) {
  return isV6Scheme(palette.scheme)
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
}: React.ComponentProps<typeof Animated.View> & { palette: ThemeColors }) {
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
