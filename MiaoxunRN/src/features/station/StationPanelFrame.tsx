import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../../shared/styles';
import { ThemeColors } from '../../shared/theme';
import { resolveStationColors } from './stationTheme';

export function StationPanelHeading({
  title,
  detail,
  palette,
}: {
  title: string;
  detail: string;
  palette: ThemeColors;
}) {
  const colors = resolveStationColors(palette);
  return (
    <View style={styles.stationPageHeading}>
      <View style={styles.stationPageTitleRow}>
        <Text style={[styles.stationPageTitle, { color: colors.text }]}>
          {title}
        </Text>
        <Text
          style={[
            styles.stationPageDetail,
            {
              backgroundColor: colors.text,
              color: colors.background,
            },
          ]}
        >
          {detail}
        </Text>
      </View>
    </View>
  );
}

export function StationModule({
  palette,
  title,
  action,
  onAction,
  actionDisabled,
  children,
}: {
  palette: ThemeColors;
  title: string;
  action: string;
  onAction: () => void;
  actionDisabled: boolean;
  children: React.ReactNode;
}) {
  const colors = resolveStationColors(palette);
  return (
    <View
      style={[
        styles.stationModuleCard,
        { backgroundColor: colors.surface, shadowColor: palette.shadow },
      ]}
    >
      <View style={styles.stationModuleTitleRow}>
        <Text style={[styles.stationModuleTitle, { color: colors.text }]}>
          {title}
        </Text>
        <View style={styles.stationModuleActions}>
          <Pressable
            accessibilityLabel={action}
            accessibilityRole="button"
            disabled={actionDisabled}
            onPress={onAction}
            style={[
              styles.stationModuleAddButton,
              styles.stationModuleTextButton,
              { backgroundColor: colors.soft },
              actionDisabled && styles.disabledButton,
            ]}
          >
            <Text style={[styles.stationModuleAddText, { color: colors.text }]}>
              {action}
            </Text>
          </Pressable>
        </View>
      </View>
      {children}
    </View>
  );
}
