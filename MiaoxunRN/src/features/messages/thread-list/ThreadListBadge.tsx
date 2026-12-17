import React from 'react';
import { Text, View } from 'react-native';
import type { ThemeColors } from '../../../shared/theme';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadRowModel } from './threadRowModel';
import type { ThreadListDisplay } from './useThreadListDisplay';

export function ThreadListBadge({
  thread,
  palette,
  xunTheme,
  v6Theme,
  inlineUnreadBadge,
  badgeText,
  xunUnread,
}: {
  thread: ThreadRowModel;
  palette: ThemeColors;
  xunTheme: boolean;
  v6Theme: boolean;
  inlineUnreadBadge: boolean;
  badgeText: string;
  xunUnread: string;
}) {
  return (
    <View
      testID={`conversation-unread-indicator-${thread.stableId}`}
      style={[
        s.badge,
        xunTheme && !inlineUnreadBadge && s.xunUnread,
        !thread.unread && s.manualUnread,
        {
          backgroundColor: thread.muted
            ? palette.secondaryText
            : v6Theme
            ? palette.mint
            : xunTheme
            ? xunUnread
            : palette.text,
        },
      ]}
    >
      {thread.unread > 0 ? (
        <Text
          style={[
            s.badgeText,
            xunTheme && s.xunUnreadText,
            { color: badgeText },
          ]}
        >
          {thread.unreadLabel}
        </Text>
      ) : null}
    </View>
  );
}

export function ThreadTabBadge({
  display,
  tab,
  selected,
  count,
}: {
  display: ThreadListDisplay;
  tab: 'chat' | 'tasks';
  selected: boolean;
  count: number;
}) {
  const { xunTheme, inlineUnreadBadge, badgeText } = display;
  const backgroundColor = !selected
    ? display.inactiveBadgeBackground
    : tab === 'chat'
    ? display.badgeBackground
    : display.taskBadgeBackground;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        s.badge,
        xunTheme && !inlineUnreadBadge && s.xunTabBadge,
        { backgroundColor },
      ]}
    >
      <Text
        style={[
          s.badgeText,
          xunTheme && s.xunTabBadgeText,
          { color: badgeText },
        ]}
      >
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}
