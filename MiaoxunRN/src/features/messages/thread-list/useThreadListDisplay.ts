import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { isLightPalette, type ThemeColors } from '../../../shared/theme';
import { isV6Scheme, isXunScheme } from '../../../shared/theme/schemes';
import { workspacePalette } from '../../../shared/workspacePalette';
import {
  componentUIPreference,
  isUIModuleVisible,
  uiButtonSlot,
  uiRowGap,
} from '../../ui';
import type { ThreadListScreenProps } from './threadListTypes';

type TabColors = {
  v6BadgeText: string;
  v6Selected: string;
  xunChatBadge: string;
  xunTasksBadge: string;
  xunInactiveBadge: string;
  xunBadgeText: string;
};

const unreadBadgeInlineFontScale = 1.3;

export function useThreadTheme(palette: ThemeColors) {
  const v6Theme = isV6Scheme(palette.scheme);
  const xunTheme = isXunScheme(palette.scheme);
  const { height, width, fontScale } = useWindowDimensions();
  const inlineUnreadBadge = xunTheme && fontScale >= unreadBadgeInlineFontScale;
  return { v6Theme, xunTheme, height, width, inlineUnreadBadge };
}

export function useThreadListDisplay(
  { palette, uiPreferences, groupJoinTasks }: ThreadListScreenProps,
  tabs: TabColors,
) {
  const theme = useThreadTheme(palette);
  const { v6Theme, xunTheme, inlineUnreadBadge } = theme;
  const colors = useMemo(() => workspacePalette(palette), [palette]);
  // Light mode paints the page gradient behind the tabs, so the list must not
  // cover it with a flat fill; dark mode keeps its own background.
  const lightTheme = isLightPalette(palette);
  const pageBackground = xunTheme
    ? colors.background
    : lightTheme
    ? 'transparent'
    : colors.background;
  const badgeBackground = v6Theme
    ? colors.mint
    : xunTheme
    ? tabs.xunChatBadge
    : colors.text;
  const taskBadgeBackground = xunTheme ? tabs.xunTasksBadge : badgeBackground;
  const inactiveBadgeBackground = xunTheme
    ? tabs.xunInactiveBadge
    : badgeBackground;
  const badgeText = v6Theme
    ? tabs.v6BadgeText
    : xunTheme
    ? tabs.xunBadgeText
    : colors.surface;
  const tabsBackground = v6Theme || xunTheme ? 'transparent' : colors.soft;
  const tabsBorder = v6Theme || xunTheme ? 'transparent' : colors.border;
  const selectedTabBackground = v6Theme
    ? tabs.v6Selected
    : xunTheme
    ? 'transparent'
    : colors.surface;
  const topActionThemeStyle = useMemo(
    () => ({
      backgroundColor: xunTheme ? 'transparent' : colors.surface,
      borderColor: xunTheme ? 'transparent' : colors.border,
    }),
    [colors.border, colors.surface, xunTheme],
  );

  const newActionPreference = componentUIPreference(
    uiPreferences,
    'messages',
    'xun.threadList.newThread',
  );
  const openSecondFloorPreference = componentUIPreference(
    uiPreferences,
    'messages',
    'xun.threadList.openSecondFloor',
  );
  const messageButtonScale = uiPreferences?.surfaces.messages.buttonScale ?? 1;
  const newActionScale = Math.max(
    0.8,
    Math.min(1.3, messageButtonScale * (newActionPreference.sizeScale ?? 1)),
  );
  const newActionHeight = Math.max(44, 44 * newActionScale);
  const messageRowGap = uiRowGap(uiPreferences, 'messages', xunTheme ? 0 : 3);
  const newActionSlot = uiButtonSlot(
    uiPreferences,
    'messages',
    'newAction',
    'xun.threadList.newThread',
  );
  const centeredXunTopAction =
    xunTheme &&
    !inlineUnreadBadge &&
    (newActionSlot === undefined || newActionSlot === 'topRight');

  const taskInboxVisible = isUIModuleVisible(
    uiPreferences,
    'messages',
    'taskInbox',
  );
  const groupJoinTaskCount = taskInboxVisible
    ? (groupJoinTasks?.approvals?.requests.filter(
        request => request.status === 'pending',
      ).length ?? 0) +
      (groupJoinTasks?.notices.filter(notice => !notice.readAt).length ?? 0)
    : 0;

  return {
    ...theme,
    colors,
    pageBackground,
    badgeBackground,
    taskBadgeBackground,
    inactiveBadgeBackground,
    badgeText,
    tabsBackground,
    tabsBorder,
    selectedTabBackground,
    topActionThemeStyle,
    newActionPreference,
    openSecondFloorPreference,
    newActionScale,
    newActionHeight,
    messageRowGap,
    newActionSlot,
    centeredXunTopAction,
    taskInboxVisible,
    groupJoinTaskCount,
  };
}

export type ThreadListDisplay = ReturnType<typeof useThreadListDisplay>;
