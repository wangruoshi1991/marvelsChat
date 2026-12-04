import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { styles } from '../styles';
import type { Palette } from '../theme';

/** A window-level sibling of the navigator for overlays that survive routes. */
export function OverlayHost({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  const layer = (
    <View
      testID="app-overlay-host"
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {children}
    </View>
  );
  return Platform.OS === 'ios' ? (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
      {layer}
    </FullWindowOverlay>
  ) : (
    layer
  );
}

export function Toast({
  message,
  palette,
}: {
  message: string;
  palette: Palette;
}) {
  return (
    <View testID="app-toast" pointerEvents="none" style={styles.toastWrap}>
      <View style={[styles.toast, { backgroundColor: palette.text }]}>
        <Text style={[styles.toastText, { color: palette.background }]}>
          {message}
        </Text>
      </View>
    </View>
  );
}
