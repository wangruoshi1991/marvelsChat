import { isXunScheme } from './theme/schemes';
import React from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  Circle,
  ChevronDown,
  ArrowLeft,
  Settings,
  type LucideIcon,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';

import { contactIconAssets } from '../assets/icons';
import type { Language } from '../models/language';
import { textFor } from './i18n';
import { styles } from './styles';
import { isLightPalette, ThemeColors } from './theme';
import { useOptionalTheme } from './theme/ThemeProvider';
import {
  bottomBarTokens,
  fontSizes,
  semanticColors,
  spaces,
  xunColors,
} from './theme/tokens';

export type IconComponent = LucideIcon;
export type RootTab = 'agents' | 'messages' | 'station';

function RootNavIcon({
  kind,
  color,
  strokeWidth,
}: {
  kind: 'home' | 'chat' | 'me';
  color: string;
  strokeWidth: number;
}) {
  return (
    <Svg height={27} viewBox="0 0 24 24" width={27}>
      {kind === 'home' ? (
        <Path
          d="M3 11 12 3l9 8M6 10v10h12V10M9 17h6"
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={strokeWidth}
        />
      ) : kind === 'chat' ? (
        <>
          <Path
            d="M20 11a8 8 0 0 1-8 8H5l-3 2v-9a9 9 0 0 1 18-1Z"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={strokeWidth}
          />
          <Path
            d="M8 10v3m5-3v3"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={strokeWidth}
          />
        </>
      ) : (
        <Path
          d="M5 15c4 5 10 4 14-1M7 5v3m9-3 3-1"
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={strokeWidth}
        />
      )}
    </Svg>
  );
}

export function SegmentedControl<T extends string>({
  fill,
  palette,
  value,
  options,
  onChange,
}: {
  fill?: boolean;
  palette: ThemeColors;
  value: T;
  options: Array<{ label: string; value: T; badge?: number }>;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      style={[
        styles.segment,
        fill && styles.segmentFill,
        { backgroundColor: palette.soft, borderColor: palette.border },
      ]}
    >
      {options.map(option => {
        const selected = value === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={[
              styles.segmentButton,
              selected && {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.segmentLabelRow}>
              <Text
                style={[
                  styles.segmentText,
                  { color: selected ? palette.text : palette.secondaryText },
                ]}
              >
                {option.label}
              </Text>
              {option.badge && option.badge > 0 ? (
                <View
                  style={[
                    styles.segmentBadge,
                    { backgroundColor: palette.rose },
                  ]}
                >
                  <Text style={styles.segmentBadgeText}>
                    {option.badge > 99 ? '99+' : option.badge}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChatHeader({
  palette,
  language,
  title,
  subtitle,
  subtitleStatus,
  typingSubtitle,
  onBack,
  backTestID,
  backRef,
  onOpenSettings,
}: {
  palette: ThemeColors;
  language: Language;
  title: string;
  subtitle?: string;
  subtitleStatus?: 'online' | 'offline';
  typingSubtitle?: string;
  onBack: () => void;
  backTestID?: string;
  backRef?: React.Ref<View>;
  onOpenSettings?: () => void;
}) {
  const xun = isXunScheme(palette.scheme);
  return (
    <View
      style={[
        styles.chatHeader,
        xun && styles.chatHeaderXun,
        {
          backgroundColor: palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <Pressable
        ref={backRef}
        testID={backTestID}
        accessibilityRole="button"
        accessibilityLabel={textFor(language, '返回', 'Back')}
        hitSlop={10}
        onPress={onBack}
        style={[styles.chatBackButton, xun && styles.chatBackButtonXun]}
      >
        {xun ? (
          <ArrowLeft color={palette.text} size={20} strokeWidth={1.8} />
        ) : (
          <Image
            source={contactIconAssets.back}
            resizeMode="contain"
            style={[styles.chatBackIcon, xun && styles.chatBackIconXun]}
          />
        )}
      </Pressable>
      <View style={styles.chatHeaderTitleWrap}>
        <Text
          style={[
            styles.chatHeaderTitle,
            xun && styles.chatHeaderTitleXun,
            { color: palette.text },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {typingSubtitle || subtitle ? (
          <View style={styles.chatHeaderSubtitleRow}>
            {subtitleStatus && !typingSubtitle ? (
              <Circle
                color={subtitleStatus === 'online' ? '#34C759' : '#FF3B30'}
                fill={subtitleStatus === 'online' ? '#34C759' : '#FF3B30'}
                size={7}
                strokeWidth={0}
              />
            ) : null}
            <Text
              testID={typingSubtitle ? 'chat-typing-indicator' : undefined}
              accessibilityLiveRegion={typingSubtitle ? 'polite' : undefined}
              style={[
                styles.chatHeaderSubtitle,
                { color: palette.secondaryText },
              ]}
              numberOfLines={1}
            >
              {typingSubtitle || subtitle}
            </Text>
          </View>
        ) : null}
      </View>
      {onOpenSettings ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={textFor(language, '聊天设置', 'Chat settings')}
          hitSlop={10}
          onPress={onOpenSettings}
          style={[
            styles.chatHeaderActionButton,
            xun && styles.chatHeaderActionButtonXun,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Settings color={palette.mint} size={21} strokeWidth={2.4} />
        </Pressable>
      ) : (
        <View style={styles.chatHeaderSpacer} />
      )}
    </View>
  );
}

export function SheetHeader({
  title,
  palette,
  onBack,
}: {
  title: string;
  palette: ThemeColors;
  onBack: () => void;
}) {
  return (
    <View style={styles.settingsHeader}>
      <Pressable
        accessibilityLabel="返回"
        onPress={onBack}
        style={[
          styles.settingsDismissButton,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <ChevronDown color={palette.mint} size={22} strokeWidth={3} />
      </Pressable>
      <Text style={[styles.settingsLargeTitle, { color: palette.text }]}>
        {title}
      </Text>
    </View>
  );
}

export function Header({
  palette,
  title,
  titleRef,
  onBack,
  backAccessibilityLabel,
}: {
  palette: ThemeColors;
  title: string;
  titleRef?: React.Ref<Text>;
  onBack: () => void;
  backAccessibilityLabel?: string;
}) {
  const xun = isXunScheme(palette.scheme);
  return (
    <View style={[styles.header, { borderBottomColor: palette.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backAccessibilityLabel}
        hitSlop={4}
        onPress={onBack}
        style={[
          styles.backButton,
          xun ? styles.backButtonXun : { backgroundColor: palette.soft },
        ]}
      >
        {xun ? (
          <ArrowLeft color={palette.text} size={22} strokeWidth={1.8} />
        ) : (
          <ChevronDown color={palette.mint} size={22} strokeWidth={3} />
        )}
      </Pressable>
      <Text
        ref={titleRef}
        accessibilityRole={titleRef ? 'header' : undefined}
        style={[styles.headerTitle, { color: palette.text }]}
      >
        {title}
      </Text>
      <View style={styles.headerSpacer} />
    </View>
  );
}

export function BottomBar({
  palette,
  language,
  selectedTab,
  onSelectTab,
  isFloating = false,
  isImmersive = false,
  disabled = false,
}: {
  palette: ThemeColors;
  language: Language;
  selectedTab: RootTab;
  onSelectTab: (tab: RootTab) => void;
  isFloating?: boolean;
  // placeholder: wired when continuous browsing lands
  isImmersive?: boolean;
  disabled?: boolean;
}) {
  const theme = useOptionalTheme();
  const dark =
    isImmersive ||
    (theme ? theme.appearance === 'dark' : !isLightPalette(palette));
  const colors = dark ? semanticColors.dark : semanticColors.light;
  const Material =
    isFloating && Platform.OS === 'ios'
      ? (
          require('../services/native/MiaoxunBarMaterialNativeComponent') as typeof import('../services/native/MiaoxunBarMaterialNativeComponent')
        ).default
      : null;
  return (
    <View
      testID="bottom-bar"
      style={[
        navigationStyles.bar,
        {
          backgroundColor: Material ? undefined : colors.raisedSurface,
          borderColor: colors.border,
        },
        isFloating && navigationStyles.capsule,
      ]}
    >
      {Material ? (
        <Material
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          dark={dark}
        />
      ) : null}
      {(
        [
          {
            key: 'agents',
            label: textFor(language, '妙', 'Miao'),
            icon: 'home',
          },
          {
            key: 'messages',
            label: textFor(language, '讯', 'Chats'),
            icon: 'chat',
          },
          { key: 'station', label: textFor(language, '我', 'Me'), icon: 'me' },
        ] as const
      ).map(({ key, label, icon }) => {
        const selected = selectedTab === key;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelectTab(key)}
            style={[
              navigationStyles.tab,
              isFloating && navigationStyles.floatingTab,
            ]}
          >
            <RootNavIcon
              kind={icon}
              color={selected ? xunColors.mint : colors.mutedText}
              strokeWidth={selected ? 2.25 : 1.8}
            />
            <Text
              style={[
                navigationStyles.label,
                { color: selected ? colors.bodyText : colors.mutedText },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const navigationStyles = StyleSheet.create({
  bar: {
    height: bottomBarTokens.height,
    minHeight: bottomBarTokens.height,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    paddingHorizontal: 0,
  },
  capsule: {
    height: bottomBarTokens.capsuleHeight,
    minHeight: bottomBarTokens.capsuleHeight,
    marginHorizontal: spaces.space16,
    marginBottom: spaces.space12,
    borderRadius: bottomBarTokens.capsuleHeight / 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spaces.space4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: bottomBarTokens.labelGap,
    paddingTop: bottomBarTokens.paddingTop,
    paddingBottom: bottomBarTokens.paddingBottom,
  },
  floatingTab: {
    paddingTop: spaces.space4,
    paddingBottom: spaces.space4,
  },
  label: { fontSize: fontSizes.size13, fontWeight: '600' },
});

export function MessageInlineAction({
  icon: Icon,
  title,
  palette,
  danger,
  onPress,
  accessibilityLabel,
  style,
  labelLines = 2,
}: {
  icon?: IconComponent;
  title: string;
  palette: ThemeColors;
  danger?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  labelLines?: 1 | 2;
}) {
  const color = danger ? palette.rose : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      onPress={onPress}
      style={[styles.messageInlineAction, style]}
    >
      {Icon ? <Icon color={color} size={17} strokeWidth={2.4} /> : null}
      <Text
        numberOfLines={labelLines}
        style={[styles.messageInlineActionText, { color }]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
