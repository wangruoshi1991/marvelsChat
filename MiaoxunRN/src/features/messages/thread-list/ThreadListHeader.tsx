import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Search } from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import { isUIModuleVisible, uiFontSize } from '../../ui';
import { ThreadTabBadge } from './ThreadListBadge';
import {
  type HeaderActionProps,
  ThreadListLeadingAction,
  ThreadListNewAction,
} from './ThreadListHeaderActions';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadListScreenProps } from './threadListTypes';

type HeaderProps = Omit<HeaderActionProps, 'noticeMode'> &
  Pick<ThreadListScreenProps, 'selectedMessageTab' | 'onOpenSearch'> & {
    xunSearchIcon: React.ReactNode;
    unread: number;
  };

export function ThreadListHeader({
  selectedMessageTab,
  onOpenSearch,
  unread,
  xunSearchIcon,
  ...actions
}: HeaderProps) {
  const { language, uiPreferences, onSelectMessageTab, display } = actions;
  const {
    colors,
    xunTheme,
    inlineUnreadBadge,
    tabsBackground,
    tabsBorder,
    selectedTabBackground,
    messageRowGap,
    groupJoinTaskCount,
  } = display;
  const noticeMode = selectedMessageTab === 'notice';
  const searchLabel = textFor(
    language,
    '搜索对话、任务或Agent',
    'Search conversations, tasks, or agents',
  );
  return (
    <>
      <View
        style={[
          s.topBar,
          xunTheme && s.xunTopBar,
          { gap: Math.max(4, messageRowGap) },
        ]}
      >
        <ThreadListLeadingAction {...actions} noticeMode={noticeMode} />
        {noticeMode ? (
          <Text
            accessibilityRole="header"
            style={[s.noticeTitle, { color: colors.text }]}
          >
            {textFor(language, '通知', 'Notices')}
          </Text>
        ) : isUIModuleVisible(uiPreferences, 'messages', 'tabs') ? (
          <View
            style={[
              s.switch,
              xunTheme && s.xunSwitch,
              inlineUnreadBadge && s.xunInlineBadgeSwitch,
              {
                backgroundColor: tabsBackground,
                borderColor: tabsBorder,
              },
            ]}
          >
            {(['chat', 'tasks'] as const).map(tab => {
              const selected = selectedMessageTab === tab;
              const count = tab === 'chat' ? unread : groupJoinTaskCount;
              const countLabel =
                tab === 'chat'
                  ? textFor(language, `${count} 条未读`, `${count} unread`)
                  : textFor(
                      language,
                      `${count} 条入群申请待处理或未读`,
                      `${count} pending or unread group join requests`,
                    );
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityValue={
                    count > 0 ? { text: countLabel } : undefined
                  }
                  onPress={() => onSelectMessageTab(tab)}
                  style={[
                    s.switchButton,
                    xunTheme && s.xunSwitchButton,
                    selected && {
                      backgroundColor: selectedTabBackground,
                    },
                  ]}
                >
                  <Text
                    style={[
                      s.switchText,
                      xunTheme &&
                        (selected ? s.xunSwitchText : s.xunSwitchInactiveText),
                      {
                        color: selected ? colors.text : colors.secondaryText,
                        fontSize: uiFontSize(uiPreferences, xunTheme ? 16 : 14),
                      },
                    ]}
                  >
                    {textFor(
                      language,
                      tab === 'chat' ? '对话' : '任务',
                      tab === 'chat' ? 'Chats' : 'Tasks',
                    )}
                  </Text>
                  {count > 0 ? (
                    <ThreadTabBadge
                      display={display}
                      count={count}
                      selected={selected}
                      tab={tab}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <ThreadListNewAction {...actions} noticeMode={noticeMode} />
      </View>
      {!noticeMode &&
      (!xunTheme || selectedMessageTab === 'chat') &&
      isUIModuleVisible(uiPreferences, 'messages', 'composer') ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchLabel}
          onPress={onOpenSearch}
          style={[
            s.searchBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: uiPreferences?.surfaces.messages.cardRadius ?? 30,
            },
          ]}
        >
          {xunTheme ? (
            xunSearchIcon
          ) : (
            <Search size={20} color={colors.secondaryText} />
          )}
          <Text
            style={[
              s.searchPlaceholder,
              {
                color: colors.secondaryText,
                fontSize: uiFontSize(uiPreferences, 13),
              },
            ]}
          >
            {searchLabel}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}
