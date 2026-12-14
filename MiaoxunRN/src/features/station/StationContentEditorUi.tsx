import React from 'react';
import {
  Image,
  Pressable,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { ChevronRight, Globe2, LockKeyhole, Users } from 'lucide-react-native';

import { contactIconAssets } from '../../assets/icons';
import type { StationVisibility } from '../../models/api';
import { choose } from '../../shared/dialog';
import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export const visibilityLabel = (
  visibility: StationVisibility,
  language: Language,
) =>
  ({
    private: textFor(language, '仅自己', 'Only Me'),
    friends: textFor(language, '好友可见', 'Friends'),
    public: textFor(language, '公开', 'Public'),
  }[visibility]);

export function StationVisibilityRow({
  disabled,
  language,
  onChange,
  palette,
  style,
  visibility,
}: {
  disabled?: boolean;
  language: Language;
  onChange: (value: StationVisibility) => void;
  palette: ThemeColors;
  style: StyleProp<ViewStyle>;
  visibility: StationVisibility;
}) {
  const Icon =
    visibility === 'public'
      ? Globe2
      : visibility === 'friends'
      ? Users
      : LockKeyhole;
  const title = textFor(language, '谁可以看', 'Visibility');
  const openVisibilityMenu = () => {
    choose({
      title,
      buttons: [
        {
          text: textFor(language, '仅自己可见', 'Only Me'),
          onPress: () => onChange('private'),
        },
        {
          text: visibilityLabel('friends', language),
          onPress: () => onChange('friends'),
        },
        {
          text: visibilityLabel('public', language),
          onPress: () => onChange('public'),
        },
        { text: textFor(language, '取消', 'Cancel'), style: 'cancel' },
      ],
    });
  };

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={openVisibilityMenu}
      style={style}
    >
      <Icon color={palette.secondaryText} size={18} strokeWidth={1.9} />
      <Text
        style={[styles.stationCreateVisibilityTitle, { color: palette.text }]}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.stationCreateVisibilityValue,
          { color: palette.secondaryText },
        ]}
      >
        {visibilityLabel(visibility, language)}
      </Text>
      <ChevronRight color={palette.secondaryText} size={17} strokeWidth={1.8} />
    </Pressable>
  );
}

export function StationContentEditorHeader({
  title,
  action,
  actionDisabled,
  palette,
  onBack,
  onAction,
}: {
  title: string;
  action: string;
  actionDisabled?: boolean;
  palette: ThemeColors;
  onBack: () => void;
  onAction: () => void;
}) {
  return (
    <View
      style={[
        styles.stationEditorHeader,
        { backgroundColor: palette.surface, borderBottomColor: palette.border },
      ]}
    >
      <Pressable
        accessibilityLabel="返回"
        accessibilityRole="button"
        onPress={onBack}
        style={styles.stationEditorHeaderSide}
      >
        <Image
          resizeMode="contain"
          source={contactIconAssets.back}
          style={[styles.stationEditorBackIcon, { tintColor: palette.text }]}
        />
      </Pressable>
      <Text
        numberOfLines={1}
        style={[styles.stationEditorHeaderTitle, { color: palette.text }]}
      >
        {title}
      </Text>
      <View style={styles.stationEditorHeaderSide}>
        <Pressable
          accessibilityLabel={action}
          accessibilityRole="button"
          disabled={actionDisabled}
          onPress={onAction}
          style={[
            styles.stationEditorSaveButton,
            styles.stationEditorPrimaryBackground,
            actionDisabled && styles.disabledButton,
          ]}
        >
          <Text style={styles.stationEditorSaveText}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function StationContentEditorSection({
  title,
  palette,
  onLayout,
  children,
}: {
  title: string;
  palette: ThemeColors;
  onLayout?: React.ComponentProps<typeof View>['onLayout'];
  children: React.ReactNode;
}) {
  return (
    <View
      onLayout={onLayout}
      style={[
        styles.stationEditorSection,
        { backgroundColor: palette.surface, borderBottomColor: palette.border },
      ]}
    >
      <Text style={[styles.stationEditorSectionTitle, { color: palette.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function StationContentEditorField({
  label,
  palette,
  children,
}: {
  label: string;
  palette: ThemeColors;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.stationEditorField}>
      <Text
        style={[
          styles.stationEditorFieldLabel,
          { color: palette.secondaryText },
        ]}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}
