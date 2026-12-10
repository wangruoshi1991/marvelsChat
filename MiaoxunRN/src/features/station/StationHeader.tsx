import { Check, MapPin } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AvatarConfigDTO, PublicPresenceStatus } from '../../models/api';
import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { ThemeColors } from '../../shared/theme';
import { UserAvatarRenderer } from '../messages/messageTypes';
import { Language } from '../session/useMiaoxunSession';
import { resolveStationColors } from './stationTheme';
import { StationTab } from './stationTypes';

/**
 * The profile card follows the station scroll position over this distance.
 * Keeping the range explicit makes the gesture work even when the selected
 * panel has no records: the scroll container reserves enough empty space for
 * the same header gesture instead of depending on panel content height.
 */
export const STATION_COLLAPSE_SCROLL_DISTANCE = 72;
export const STATION_EXPAND_SCROLL_DISTANCE = 16;

const expandedCardPadding = 18;
const collapsedCardPadding = 12;

function cardHorizontalPadding(progress: number) {
  'worklet';
  return interpolate(
    progress,
    [0, 1],
    [expandedCardPadding, collapsedCardPadding],
  );
}

/**
 * Prototype `.me-profile`: the card holds exactly five items in the right
 * column — kicker, name, friend code, bio, location — plus the 3D block on the
 * left and the online badge on its corner. QR, profile edit and tags are not
 * part of the card; their entries live in the page-level overflow menu.
 *
 * Collapsing animates this one card. `.me-profile.is-collapsed` keeps
 * `.me-avatar-wrap` as the *same* element and shrinks it to a 46px circle, so
 * the 3D stage is resized rather than swapped out — the WebView never reloads.
 */
export function StationProfileHeader({
  collapsed = false,
  collapseProgress,
  stage,
  palette,
  language,
  nickname,
  friendCode,
  avatarText,
  avatarConfig,
  bio,
  identityTags = [],
  presenceStatus,
  locationLabel,
  renderUserAvatar,
  onCopyFriendCode,
  onOpenLocation,
}: {
  /** `.me-profile.is-collapsed`: 64px card, 46px round avatar, name only. */
  collapsed?: boolean;
  /** 0 = expanded, 1 = collapsed; drives every geometry interpolation. */
  collapseProgress: SharedValue<number>;
  /** The 3D stage replaces the avatar cell inside the info card. */
  stage?: React.ReactNode;
  palette: ThemeColors;
  language: Language;
  nickname: string;
  friendCode?: string;
  avatarText: string;
  avatarConfig: AvatarConfigDTO;
  bio: string;
  /** Tags derived from saved profile fields; absent data stays empty. */
  identityTags?: string[];
  presenceStatus?: PublicPresenceStatus;
  /** Display region only (city / province); never a full street address. */
  locationLabel: string;
  renderUserAvatar: UserAvatarRenderer;
  onCopyFriendCode: () => void;
  onOpenLocation?: () => void;
}) {
  const colors = resolveStationColors(palette);
  const textColor = colors.text;
  const secondaryTextColor = colors.secondaryText;
  const isOnline = presenceStatus === 'online';
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const expandedStageHeight = Math.min(windowHeight * 0.25, 220);
  const expandedCardMinHeight = expandedStageHeight + 24;

  // Measuring the outer width avoids re-rendering on each change to the
  // row's horizontal padding. The row fills the card's inner width.
  const cardWidth = useSharedValue(windowWidth - 64 + 2 * expandedCardPadding);

  const [detailsHidden, setDetailsHidden] = useState(collapsed);
  useAnimatedReaction(
    () => {
      'worklet';
      return collapseProgress.value >= 0.5;
    },
    (hidden, previous) => {
      'worklet';
      if (hidden !== (previous ?? collapsed))
        scheduleOnRN(setDetailsHidden, hidden);
    },
  );

  const cardStyle = useAnimatedStyle(() => {
    const progress = collapseProgress.value;
    return {
      borderRadius: interpolate(progress, [0, 1], [12, 10]),
      minHeight: interpolate(progress, [0, 1], [expandedCardMinHeight, 64]),
      paddingHorizontal: cardHorizontalPadding(progress),
      paddingVertical: interpolate(progress, [0, 1], [12, 8]),
    };
  });
  const stageStyle = useAnimatedStyle(() => {
    const progress = collapseProgress.value;
    const rowWidth = cardWidth.value - 2 * cardHorizontalPadding(progress);
    const expandedStageWidth = Math.max(rowWidth * 0.42, 64);
    // The copy column reflows beside the stage and the same WebView follows
    // its real viewport. A transform would leave both layout dimensions fixed.
    return {
      borderRadius: interpolate(progress, [0, 1], [9, 23]),
      height: interpolate(progress, [0, 1], [expandedStageHeight, 46]),
      width: interpolate(progress, [0, 1], [expandedStageWidth, 46]),
    };
  });
  const stageFillerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      collapseProgress.value,
      [0, 0.45],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));
  const avatarFillerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      collapseProgress.value,
      [0.45, 1],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      collapseProgress.value,
      [0, 0.4],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));
  const nameStyle = useAnimatedStyle(() => ({
    fontSize: interpolate(collapseProgress.value, [0, 1], [21, 16]),
    letterSpacing: interpolate(collapseProgress.value, [0, 1], [0, -0.3]),
  }));

  return (
    <Animated.View
      style={[
        styles.stationIdentityCard,
        {
          // V6 keeps the profile header on the page canvas. The existing
          // measured card and collapse geometry stay intact; only the large
          // legacy surface is removed so the page matches the prototype.
          backgroundColor: colors.isV6 ? colors.background : colors.surface,
        },
        cardStyle,
      ]}
      onLayout={event => {
        const measuredWidth = event.nativeEvent.layout.width;
        if (measuredWidth > 0 && measuredWidth !== cardWidth.value)
          cardWidth.value = measuredWidth;
      }}
      testID="station-profile-card"
    >
      <View
        style={styles.stationIdentityTopRowWithStage}
        testID="station-profile-main-row"
      >
        <Animated.View
          style={[
            styles.stationIdentityStage,
            colors.isV6 && { backgroundColor: colors.soft },
            stageStyle,
          ]}
          testID="station-profile-avatar-cell"
        >
          {stage ? (
            <>
              <Animated.View
                accessibilityElementsHidden={detailsHidden}
                importantForAccessibility={
                  detailsHidden ? 'no-hide-descendants' : 'auto'
                }
                pointerEvents={detailsHidden ? 'none' : 'auto'}
                style={[styles.stationIdentityStageFiller, stageFillerStyle]}
              >
                {stage}
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                style={[styles.stationIdentityAvatarFiller, avatarFillerStyle]}
              >
                {renderUserAvatar({
                  text: avatarText,
                  config: avatarConfig,
                  size: 46,
                })}
              </Animated.View>
            </>
          ) : null}
          {isOnline ? (
            <Animated.View
              accessibilityLabel={textFor(
                language,
                '数字形象在线',
                'Digital avatar online',
              )}
              style={[
                styles.stationIdentityStageBadge,
                colors.isV6 && {
                  backgroundColor: colors.accent,
                  borderColor: colors.surface,
                },
                badgeStyle,
              ]}
            >
              <Check
                color={colors.isV6 ? colors.background : '#FFFFFF'}
                size={12}
                strokeWidth={3.4}
              />
            </Animated.View>
          ) : null}
        </Animated.View>

        <View style={styles.stationIdentityCopy} testID="station-profile-copy">
          <StationProfileDetailGroup
            collapseProgress={collapseProgress}
            hidden={detailsHidden}
            rootTestID="station-profile-kicker"
          >
            <Text
              style={[
                styles.stationIdentityKicker,
                colors.isV6 && { color: colors.accent },
              ]}
            >
              {textFor(language, '我的信息', 'My info')}
            </Text>
          </StationProfileDetailGroup>
          <Animated.Text
            numberOfLines={1}
            testID="station-profile-name"
            style={[
              styles.stationIdentityName,
              { color: textColor },
              nameStyle,
            ]}
          >
            {nickname}
          </Animated.Text>
          <StationProfileDetailGroup
            collapseProgress={collapseProgress}
            hidden={detailsHidden}
            rootTestID="station-profile-details"
          >
            {friendCode ? (
              <Pressable
                accessibilityLabel={textFor(
                  language,
                  `复制好友号 ${friendCode}`,
                  `Copy friend code ${friendCode}`,
                )}
                accessibilityRole="button"
                hitSlop={4}
                onPress={onCopyFriendCode}
                style={[
                  styles.stationIdentityIdPill,
                  { backgroundColor: colors.soft },
                ]}
                testID="station-friend-code"
              >
                <Text
                  style={[
                    styles.stationIdentityId,
                    { color: secondaryTextColor },
                  ]}
                >
                  {textFor(language, '好友号', 'Friend code')}
                </Text>
                <Text
                  style={[
                    styles.stationIdentityId,
                    { color: textColor, fontVariant: ['tabular-nums'] },
                  ]}
                >
                  {`${friendCode.slice(0, 4)} ${friendCode.slice(
                    4,
                    8,
                  )} ${friendCode.slice(8, 12)} ${friendCode.slice(12)}`}
                </Text>
              </Pressable>
            ) : (
              <Text
                style={[
                  styles.stationIdentityId,
                  { color: secondaryTextColor },
                ]}
              >
                {textFor(language, '好友号暂不可用', 'Friend code unavailable')}
              </Text>
            )}
            {bio ? (
              <Text
                style={[
                  styles.stationIdentityBio,
                  colors.isV6 && { color: secondaryTextColor },
                ]}
              >
                {bio}
              </Text>
            ) : null}

            {identityTags.length ? (
              <View
                accessibilityLabel={textFor(
                  language,
                  '已选标签',
                  'Selected tags',
                )}
                style={styles.stationIdentityTags}
                testID="station-profile-tags"
              >
                {identityTags.map(tag => (
                  <View
                    key={tag}
                    style={[
                      styles.stationIdentityTag,
                      {
                        backgroundColor: colors.soft,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stationIdentityTagText,
                        { color: secondaryTextColor },
                      ]}
                    >
                      {tag}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {onOpenLocation ? (
              <Pressable
                accessibilityLabel={textFor(
                  language,
                  '社区与活动区域',
                  'Community and activity area',
                )}
                accessibilityRole="button"
                hitSlop={6}
                onPress={onOpenLocation}
                style={styles.stationIdentityLocation}
              >
                <MapPin color={secondaryTextColor} size={14} strokeWidth={2} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.stationIdentityLocationText,
                    colors.isV6 && { color: secondaryTextColor },
                  ]}
                >
                  {locationLabel ||
                    textFor(language, '设置社区与活动区域', 'Set your area')}
                </Text>
              </Pressable>
            ) : null}
          </StationProfileDetailGroup>
        </View>
      </View>
    </Animated.View>
  );
}

function StationProfileDetailGroup({
  children,
  collapseProgress,
  hidden,
  rootTestID,
}: {
  children: React.ReactNode;
  collapseProgress: SharedValue<number>;
  hidden: boolean;
  rootTestID: string;
}) {
  const contentHeight = useSharedValue<number | null>(null);
  const [measured, setMeasured] = useState(false);
  const clipStyle = useAnimatedStyle(() => {
    const progress = collapseProgress.value;
    const height = contentHeight.value;
    return {
      height:
        height === null
          ? undefined
          : interpolate(progress, [0, 1], [height, 0], Extrapolation.CLAMP),
      opacity: interpolate(progress, [0, 0.5], [1, 0], Extrapolation.CLAMP),
    };
  });

  return (
    <Animated.View
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[profileDetailStyles.clip, clipStyle]}
      testID={rootTestID}
    >
      <View
        collapsable={false}
        onLayout={event => {
          const height = event.nativeEvent.layout.height;
          // A clipped native layout can briefly report zero. Both groups have
          // permanent content, so zero is not their natural height and must not
          // lock the expanded group closed.
          if (Number.isFinite(height) && height > 0) {
            if (!measured) setMeasured(true);
            if (height !== contentHeight.value) contentHeight.value = height;
          }
        }}
        style={[
          profileDetailStyles.content,
          measured && profileDetailStyles.measuredContent,
        ]}
        testID={`${rootTestID}-content`}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const profileDetailStyles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  // The first natural layout sizes the clip. After that, detach the content
  // from its animated height so clipping cannot feed a smaller measurement
  // back into the expanded height. Width stays tied to the right column for
  // real text reflow, including while the group is collapsed.
  content: { flexShrink: 0 },
  measuredContent: { left: 0, position: 'absolute', right: 0, top: 0 },
});

/** Prototype `.me-switch`: two equal segments, nothing else in the trough. */
export function StationTabs({
  palette,
  language,
  value,
  onChange,
}: {
  palette: ThemeColors;
  language: Language;
  value: StationTab;
  onChange: (tab: StationTab) => void;
}) {
  const colors = resolveStationColors(palette);
  const textColor = colors.text;
  const tabs: { label: string; value: StationTab }[] = [
    { label: textFor(language, '动态', 'Posts'), value: 'posts' },
    { label: textFor(language, '我的 Agent', 'My Agents'), value: 'agents' },
  ];

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.stationSwitch,
        { backgroundColor: colors.soft, borderColor: colors.border },
        colors.isV6 && styles.stationSwitchV6,
      ]}
    >
      {tabs.map(item => {
        const isSelected = item.value === value;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            key={item.value}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [
              styles.stationSwitchButton,
              isSelected && [
                styles.stationSwitchButtonSelected,
                { backgroundColor: colors.surface },
                colors.isV6 && styles.stationSwitchButtonSelectedV6,
              ],
              // Prototype `.me-switch-button:active { transform: scale(.97) }`.
              pressed && styles.stationSwitchButtonPressed,
            ]}
            testID={`station-tab-${item.value}`}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.stationSwitchText,
                { color: isSelected ? textColor : colors.secondaryText },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
