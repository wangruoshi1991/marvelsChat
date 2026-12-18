import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Ellipsis, Mail, MailOpen, Pin, PinOff } from 'lucide-react-native';
import type { Language } from '../../../models/language';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { conversationActionLabel } from '../ConversationActionsSheet';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadRowModel } from './threadRowModel';
import { conversationSwipeActions } from './useThreadRowSwipe';

const swipeActionIconSize = 18;

type SwipeAction = (typeof conversationSwipeActions)[number];

export function ThreadSwipeActions({
  thread,
  revealed,
  busy,
  isUnread,
  palette,
  language,
  revealWidth,
  actionWidth,
  visibleActionWidth,
  swipeActions,
}: {
  thread: ThreadRowModel;
  revealed: boolean;
  busy: boolean;
  isUnread: boolean;
  palette: ThemeColors;
  language: Language;
  revealWidth: number;
  actionWidth: number;
  visibleActionWidth: SharedValue<number>;
  swipeActions: Record<SwipeAction, () => void>;
}) {
  return (
    <View
      testID={`conversation-swipe-actions-${thread.stableId}`}
      pointerEvents={revealed ? 'auto' : 'none'}
      accessibilityElementsHidden={!revealed}
      importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
      style={[
        s.swipeActions,
        { width: revealWidth, backgroundColor: palette.soft },
      ]}
    >
      {conversationSwipeActions.map((action, index) => {
        const Icon =
          action === 'pin'
            ? thread.pinned
              ? PinOff
              : Pin
            : action === 'unread'
            ? isUnread
              ? MailOpen
              : Mail
            : Ellipsis;
        const label =
          action === 'more'
            ? textFor(language, '更多', 'More')
            : conversationActionLabel(thread, action, language);
        return (
          <SwipeActionSlot
            key={action}
            action={action}
            actionWidth={actionWidth}
            busy={busy}
            icon={<Icon size={swipeActionIconSize} color={palette.text} />}
            index={index}
            label={label}
            onPress={swipeActions[action]}
            palette={palette}
            revealed={revealed}
            threadId={thread.stableId}
            visibleWidth={visibleActionWidth}
          />
        );
      })}
    </View>
  );
}

function SwipeActionSlot({
  action,
  actionWidth,
  busy,
  icon,
  index,
  label,
  onPress,
  palette,
  revealed,
  threadId,
  visibleWidth,
}: {
  action: SwipeAction;
  actionWidth: number;
  busy: boolean;
  icon: React.ReactNode;
  index: number;
  label: string;
  onPress: () => void;
  palette: ThemeColors;
  revealed: boolean;
  threadId: string;
  visibleWidth: SharedValue<number>;
}) {
  const labelWidth = useSharedValue(0);
  const slideStyle = useAnimatedStyle(() => ({
    // The three slots start stacked at the edge and separate with the row.
    transform: [
      {
        translateX:
          (actionWidth - visibleWidth.value) *
          (conversationSwipeActions.length - index),
      },
    ],
  }));
  const centerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (visibleWidth.value - actionWidth) / 2 }],
  }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: Math.min(
      1,
      Math.max(0, (visibleWidth.value - swipeActionIconSize - 2) / 8),
    ),
  }));
  const labelStyle = useAnimatedStyle(() => {
    if (visibleWidth.value >= actionWidth) return { opacity: 1 };
    const width = labelWidth.value;
    if (!width) return { opacity: 0 };
    const start = Math.min(width + 2, actionWidth - 2);
    const end = Math.min(start + 8, actionWidth);
    return {
      opacity: Math.min(
        1,
        Math.max(0, (visibleWidth.value - start) / (end - start)),
      ),
    };
  });
  return (
    <Reanimated.View
      testID={`conversation-swipe-slot-${action}-${threadId}`}
      style={[s.swipeActionSlot, { backgroundColor: palette.soft }, slideStyle]}
    >
      <Pressable
        accessible={revealed}
        accessibilityRole={revealed ? 'button' : undefined}
        accessibilityLabel={revealed ? label : undefined}
        accessibilityState={{ disabled: busy || !revealed }}
        disabled={busy || !revealed}
        testID={revealed ? `conversation-${action}-${threadId}` : undefined}
        style={[s.swipeAction, { borderColor: palette.border }]}
        onPress={onPress}
      >
        <Reanimated.View
          testID={`conversation-swipe-content-${action}-${threadId}`}
          style={[s.swipeActionContent, centerStyle]}
        >
          <Reanimated.View style={iconStyle}>{icon}</Reanimated.View>
          <Reanimated.View style={labelStyle}>
            <Text
              onLayout={({ nativeEvent }) => {
                labelWidth.value = nativeEvent.layout.width;
              }}
              style={[s.swipeLabel, { color: palette.text }]}
            >
              {label}
            </Text>
          </Reanimated.View>
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
  );
}
