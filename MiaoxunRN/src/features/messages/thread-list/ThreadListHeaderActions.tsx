import React, { useRef } from 'react';
import { AccessibilityInfo, Pressable, Text, View } from 'react-native';
import { ArrowLeft, Plus } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { textFor } from '../../../shared/i18n';
import { uiFontSize } from '../../ui';
import {
  threadListStyles as s,
  xunTopBarHeight,
  xunTopBarPaddingTop,
} from './threadListStyles';
import type { ThreadListScreenProps } from './threadListTypes';
import type { ThreadListDisplay } from './useThreadListDisplay';
import type { ThreadListGestures } from './useThreadListGestures';

export type HeaderActionProps = Pick<
  ThreadListScreenProps,
  | 'language'
  | 'uiPreferences'
  | 'onOpenSecondFloor'
  | 'onSelectMessageTab'
  | 'onOpenMessageActions'
> &
  Pick<ThreadListGestures, 'openFromControl' | 'supportedEntranceGesture'> & {
    display: ThreadListDisplay;
    noticeMode: boolean;
  };

export function ThreadListLeadingAction({
  display: { colors, xunTheme, newActionPreference, openSecondFloorPreference },
  language,
  uiPreferences,
  openFromControl,
  supportedEntranceGesture,
  noticeMode,
  onSelectMessageTab,
  onOpenSecondFloor,
}: HeaderActionProps) {
  return (
    <>
      {!noticeMode &&
      (!supportedEntranceGesture || newActionPreference.visible === false) &&
      onOpenSecondFloor &&
      openSecondFloorPreference.visible !== false ? (
        <Pressable
          testID="second-floor-fallback-entry"
          accessibilityRole="button"
          accessibilityLabel={
            openSecondFloorPreference.label ||
            textFor(language, '打开二楼', 'Open second floor')
          }
          onPress={openFromControl}
          style={[s.iconButton, s.secondFloorFallback]}
        >
          <Text
            style={{
              color: colors.text,
              fontSize: uiFontSize(uiPreferences, 12),
            }}
          >
            {openSecondFloorPreference.label ||
              textFor(language, '二楼', 'Second floor')}
          </Text>
        </Pressable>
      ) : null}
      {noticeMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={textFor(
            language,
            '返回对话',
            'Back to conversations',
          )}
          hitSlop={4}
          onPress={() => onSelectMessageTab('chat')}
          style={[
            s.iconButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <ArrowLeft size={20} color={colors.text} />
        </Pressable>
      ) : !xunTheme ? (
        <View style={s.topBarSpacer} />
      ) : null}
    </>
  );
}

export function ThreadListNewAction({
  display,
  language,
  uiPreferences,
  onOpenSecondFloor,
  openFromControl,
  onOpenMessageActions,
  noticeMode,
}: HeaderActionProps) {
  const {
    colors,
    xunTheme,
    inlineUnreadBadge,
    newActionPreference,
    openSecondFloorPreference,
    centeredXunTopAction,
    newActionSlot,
    newActionScale,
    newActionHeight,
    topActionThemeStyle,
  } = display;
  const newButton = useRef<View>(null);
  if (noticeMode) return <View style={s.topBarSpacer} />;
  if (newActionPreference.visible === false) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        newActionPreference.label || textFor(language, '新建', 'New')
      }
      ref={newButton}
      accessibilityActions={
        onOpenSecondFloor && openSecondFloorPreference.visible !== false
          ? [
              {
                name: 'openSecondFloor',
                label:
                  openSecondFloorPreference.label ||
                  textFor(language, '打开二楼', 'Open second floor'),
              },
            ]
          : undefined
      }
      onAccessibilityAction={event => {
        if (
          event.nativeEvent.actionName === 'openSecondFloor' &&
          openSecondFloorPreference.visible !== false
        )
          openFromControl();
      }}
      hitSlop={4}
      onPress={() => {
        const button = newButton.current;
        if (!button) {
          onOpenMessageActions(undefined, false);
          return;
        }
        const restoreFocus = () => {
          if (newButton.current === button)
            AccessibilityInfo.sendAccessibilityEvent(button, 'focus');
        };
        button.measureInWindow((_x, y, _width, buttonHeight) => {
          if (newButton.current === button)
            onOpenMessageActions(y + buttonHeight - 6, false, restoreFocus);
        });
      }}
      style={[
        s.iconButton,
        centeredXunTopAction && s.xunTopAction,
        centeredXunTopAction && {
          top: (xunTopBarHeight + xunTopBarPaddingTop - newActionHeight) / 2,
        },
        (inlineUnreadBadge || newActionSlot === 'headerRight') &&
          s.headerRightAction,
        !xunTheme && newActionSlot === 'topRight' && s.topRightAction,
        topActionThemeStyle,
        s.minimumTouchTarget,
        {
          width: Math.max(
            newActionPreference.label ? 64 : 44,
            44 * newActionScale,
          ),
          height: newActionHeight,
          borderRadius: uiPreferences?.surfaces.messages.buttonRadius ?? 7,
        },
      ]}
    >
      {newActionPreference.icon ? (
        <Text
          style={[
            s.newActionIcon,
            { color: colors.text, fontSize: 17 * newActionScale },
          ]}
        >
          {newActionPreference.icon}
        </Text>
      ) : xunTheme ? (
        <Svg
          height={25 * newActionScale}
          viewBox="0 0 24 24"
          width={25 * newActionScale}
        >
          <Path
            d="M12 4v16M4 12h16"
            fill="none"
            stroke={colors.text}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.3}
          />
        </Svg>
      ) : (
        <Plus size={20 * newActionScale} color={colors.text} />
      )}
      {newActionPreference.label ? (
        <Text
          numberOfLines={1}
          style={[
            s.newActionLabel,
            {
              color: colors.text,
              fontSize: uiFontSize(uiPreferences, 10),
            },
          ]}
        >
          {newActionPreference.label}
        </Text>
      ) : null}
    </Pressable>
  );
}
