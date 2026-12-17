import React from 'react';
import {
  Pressable,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import { BellOff } from 'lucide-react-native';
import type { Language } from '../../../models/language';
import type { UIPreferences } from '../../../models/uiPreferences';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { uiFontSize } from '../../ui';
import { AgentIconAvatar } from '../AgentIconAvatar';
import type { UserAvatarRenderer } from '../messageTypes';
import { relativeTimeText } from '../messageUtils';
import { ThreadListBadge } from './ThreadListBadge';
import { threadListStyles as s } from './threadListStyles';
import { sameThreadRow } from './threadRowModel';
import { ThreadRowPreview } from './ThreadRowPreview';
import { ThreadSwipeActions } from './ThreadSwipeActions';
import {
  type ThreadRowPressProps,
  useThreadRowPress,
} from './useThreadRowPress';
import { useThreadTheme } from './useThreadListDisplay';
import {
  type ThreadRowSwipeProps,
  useThreadRowSwipe,
} from './useThreadRowSwipe';

export type ThreadRowAccents = {
  v6BadgeText: string;
  xunUnread: string;
  xunPinnedBackground: string;
  xunPinned: ViewStyle;
  xunThreadMain: ViewStyle;
  xunTimeColor: TextStyle;
};

type ThreadRowProps = ThreadRowSwipeProps &
  ThreadRowPressProps & {
    accents: ThreadRowAccents;
    palette: ThemeColors;
    language: Language;
    renderUserAvatar: UserAvatarRenderer;
    uiPreferences?: UIPreferences;
  };

function SwipeRow(props: ThreadRowProps) {
  const {
    active,
    managed,
    revealed,
    busy,
    thread,
    palette,
    accents,
    language,
    renderUserAvatar,
    uiPreferences,
  } = props;
  const {
    row,
    openMenu,
    swipeActions,
    openThread,
    openMention,
    openAnnouncement,
  } = useThreadRowPress(props);
  const { v6Theme, xunTheme, inlineUnreadBadge, width } =
    useThreadTheme(palette);
  const {
    actionWidth,
    revealWidth,
    rowSwipe,
    rowSwipeStyle,
    visibleActionWidth,
  } = useThreadRowSwipe(props, width);
  const rowRadius = uiPreferences?.surfaces.messages.cardRadius ?? 7;

  const mentionedMe = thread.mention;
  const mentionLabel = textFor(language, '有人 @ 我', 'Mentioned you');
  const mentionAction = thread.allowedActions.includes('mention');
  const mentionHint = textFor(
    language,
    '定位最早一条未读提及',
    'Find the first unread mention',
  );
  const announcementAction = thread.allowedActions.includes('announcement');
  const announcementLabel = textFor(language, '群公告更新', 'New announcement');

  const isUnread = thread.unread > 0 || thread.manualUnread === true;
  const time = (
    <Text
      numberOfLines={1}
      style={[
        s.time,
        xunTheme && s.xunTime,
        xunTheme ? accents.xunTimeColor : { color: palette.secondaryText },
      ]}
    >
      {relativeTimeText(thread.timestamp)}
    </Text>
  );
  const unreadBadge = isUnread ? (
    <ThreadListBadge
      thread={thread}
      palette={palette}
      xunTheme={xunTheme}
      v6Theme={v6Theme}
      inlineUnreadBadge={inlineUnreadBadge}
      badgeText={v6Theme ? accents.v6BadgeText : palette.surface}
      xunUnread={accents.xunUnread}
    />
  ) : null;

  // Reset native Pressability responders when the recycler assigns a new thread.
  // A press started on the old thread must never run the new thread's callback.
  return (
    <View style={[s.swipeViewport, managed && { borderRadius: rowRadius }]}>
      {managed ? (
        <ThreadSwipeActions
          key={thread.stableId}
          thread={thread}
          revealed={revealed}
          busy={busy}
          isUnread={isUnread}
          palette={palette}
          language={language}
          revealWidth={revealWidth}
          actionWidth={actionWidth}
          visibleActionWidth={visibleActionWidth}
          swipeActions={swipeActions}
        />
      ) : null}
      <GestureDetector gesture={rowSwipe}>
        <Reanimated.View
          testID={`conversation-gesture-${thread.stableId}`}
          style={rowSwipeStyle}
        >
          <Pressable
            key={thread.stableId}
            ref={row}
            testID={`conversation-row-${thread.stableId}`}
            accessibilityRole="button"
            accessibilityLabel={thread.accessibilityTitle}
            accessibilityValue={{
              text: [
                thread.pinned && textFor(language, '已置顶', 'Pinned'),
                thread.unread > 0
                  ? textFor(
                      language,
                      `${thread.unread} 条未读`,
                      `${thread.unread} unread`,
                    )
                  : isUnread && textFor(language, '未读', 'Unread'),
                mentionedMe && mentionLabel,
                announcementAction && announcementLabel,
                thread.muted && textFor(language, '消息免打扰', 'Muted'),
              ]
                .filter(Boolean)
                .join('，'),
            }}
            accessibilityActions={[
              ...(managed
                ? [
                    {
                      name: 'manage',
                      label: textFor(
                        language,
                        '会话操作',
                        'Conversation actions',
                      ),
                    },
                  ]
                : []),
              ...(mentionAction
                ? [{ name: 'unread-mention', label: mentionHint }]
                : []),
              ...(announcementAction
                ? [{ name: 'group-announcement', label: announcementLabel }]
                : []),
            ]}
            onAccessibilityAction={event => {
              if (!active) return;
              if (managed && event.nativeEvent.actionName === 'manage')
                openMenu();
              if (event.nativeEvent.actionName === 'unread-mention')
                openMention();
              if (event.nativeEvent.actionName === 'group-announcement')
                openAnnouncement();
            }}
            disabled={!active}
            onLongPress={managed ? openMenu : undefined}
            onPress={openThread}
            style={({ pressed }) => [
              s.thread,
              v6Theme && s.v6Thread,
              xunTheme && s.xunThread,
              xunTheme && thread.pinned && accents.xunPinned,
              {
                backgroundColor: pressed
                  ? palette.soft
                  : v6Theme
                  ? managed
                    ? palette.background
                    : 'transparent'
                  : xunTheme
                  ? thread.pinned
                    ? accents.xunPinnedBackground
                    : managed
                    ? palette.background
                    : 'transparent'
                  : palette.surface,
                borderColor:
                  v6Theme || xunTheme ? 'transparent' : palette.border,
                borderRadius: rowRadius,
              },
            ]}
          >
            {thread.agentId ? (
              <View style={s.agentAvatar}>
                <View style={xunTheme ? undefined : s.scaledAvatar}>
                  <AgentIconAvatar
                    agentId={thread.agentId}
                    identity={
                      thread.identity || {
                        status: 'unavailable',
                        code: 'AGENT_IDENTITY_CONTRACT_ERROR',
                        message: 'Agent identity contract unavailable.',
                      }
                    }
                    palette={palette}
                    size={xunTheme ? 44 : undefined}
                    variant={xunTheme ? 'xun' : undefined}
                  />
                </View>
              </View>
            ) : (
              renderUserAvatar({
                text: thread.avatarText,
                config: thread.avatarConfig || undefined,
                size: 44,
              })
            )}
            <View style={[s.threadMain, xunTheme && accents.xunThreadMain]}>
              <View style={xunTheme ? s.xunThreadTitleRow : s.threadTitleRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    s.threadTitle,
                    xunTheme && s.xunThreadTitle,
                    {
                      color: palette.text,
                      fontSize: uiFontSize(uiPreferences, 15),
                    },
                  ]}
                >
                  {thread.title}
                </Text>
                {thread.muted ? (
                  <BellOff
                    testID={`conversation-muted-${thread.stableId}`}
                    size={13}
                    color={palette.secondaryText}
                  />
                ) : null}
                {xunTheme ? time : null}
              </View>
              <ThreadRowPreview
                thread={thread}
                active={active}
                language={language}
                palette={palette}
                xunTheme={xunTheme}
                uiPreferences={uiPreferences}
                mentionLabel={mentionLabel}
                mentionHint={mentionHint}
                announcementLabel={announcementLabel}
                openMention={mentionAction ? openMention : undefined}
                openAnnouncement={
                  announcementAction ? openAnnouncement : undefined
                }
                reserveBadgeSpace={xunTheme && !inlineUnreadBadge && isUnread}
              >
                {inlineUnreadBadge ? unreadBadge : null}
              </ThreadRowPreview>
            </View>
            {xunTheme ? (
              inlineUnreadBadge ? null : (
                unreadBadge
              )
            ) : (
              <View style={s.trailing}>
                {time}
                {unreadBadge}
              </View>
            )}
          </Pressable>
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

export const ThreadSwipeRow = React.memo(
  SwipeRow,
  (previous, next) =>
    sameThreadRow(previous.thread, next.thread) &&
    previous.active === next.active &&
    previous.reduceMotion === next.reduceMotion &&
    previous.managed === next.managed &&
    previous.revealed === next.revealed &&
    previous.busy === next.busy &&
    previous.listScope === next.listScope &&
    previous.listTouches === next.listTouches &&
    previous.swipeOwner === next.swipeOwner &&
    // Gesture Handler uses only this tag for the simultaneous relation.
    previous.touchObserver.handlerTag === next.touchObserver.handlerTag &&
    previous.palette === next.palette &&
    previous.accents === next.accents &&
    previous.language === next.language &&
    previous.renderUserAvatar === next.renderUserAvatar &&
    previous.onReveal === next.onReveal &&
    previous.onMenu === next.onMenu &&
    previous.onAction === next.onAction &&
    previous.uiPreferences === next.uiPreferences,
);
