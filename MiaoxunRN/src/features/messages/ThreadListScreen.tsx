import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  type ManualGesture,
  useManualGesture,
  usePanGesture,
} from 'react-native-gesture-handler';
import Reanimated, {
  cancelAnimation,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import {
  ArrowLeft,
  BellOff,
  ChevronDown,
  Ellipsis,
  Mail,
  MailOpen,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  Search,
} from 'lucide-react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AgentDTO } from '../../models/api';
import { AITaskDTO } from '../../models/aiTask';
import { appErrorText, displayText, textFor } from '../../shared/i18n';
import { isLightPalette, Palette } from '../../shared/theme';
import { workspacePalette } from '../../shared/workspacePalette';
import { isV6Palette } from '../../shared/v6Palette';
import { isXunPalette } from '../../shared/xunPalette';
import {
  ChatThread,
  Language,
  useMiaoxunSession,
} from '../session/useMiaoxunSession';
import { NoticeList } from './NoticeList';
import { MessageTab, UserAvatarRenderer } from './messageTypes';
import { relativeTimeText } from './messageUtils';
import { AgentIconAvatar } from './AgentIconAvatar';
import { useAIAssist } from '../assist/AIAssistProvider';
import { AITaskInbox } from '../ai/AITaskInbox';
import { AgentWorkspace } from '../../models/agentWorkspace';
import { agentReplyPresentation } from './agentReplyPresentation';
import { messageTextPreview } from './messageTextPresentation';
import type { UIPreferences } from '../ui/uiPreferenceTypes';
import { singleTouch } from '../../shared/gestures/singleTouch';
import {
  isDirectedDrag,
  secondFloorGestureMinimum,
  type SecondFloorPullPreview,
} from '../../shared/gestures/secondFloorGesture';
import { useStablePanResponder } from '../../shared/gestures/useStablePanResponder';
import { triggerHaptic } from '../../shared/haptics';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  ConversationActionsSheet,
  conversationActionLabel,
  type ConversationAction,
  type ConversationManagement,
} from './ConversationActionsSheet';
import {
  componentUIPreference,
  gestureUIPreference,
  isUIModuleVisible,
  uiButtonSlot,
  uiFontSize,
  uiRowGap,
} from '../ui/uiPreferences';

const unreadBadgeInlineFontScale = 1.3;
const swipeStartDistance = 16;
const swipeCommitDistance = 48;
const swipeFlingDistance = 30;
const swipeFlingSpeed = 600; // Gesture Handler reports points per second.
const swipeAxisRatio = 1.5;
const swipeVerticalSlop = swipeStartDistance / swipeAxisRatio;
// The physical parameters of the previous RN spring (speed 22, bounciness 0).
const swipeSpring = {
  stiffness: 554.5094117647059,
  damping: 46.640752949002646,
  mass: 1,
};

type SwipePoint = { x: number; y: number };
type ListTouchState = { generation: number; blocked: boolean };
type RowDrag = SwipePoint & {
  handlerTag: number;
  offset: number;
  dx: number;
  dy: number;
  velocityX: number;
};

function ThreadSwipeRow({
  active,
  managed,
  revealed,
  busy,
  listScope,
  listTouches,
  touchObserver,
  thread,
  palette,
  language,
  agents,
  renderUserAvatar,
  onOpenThread,
  onOpenUnreadMention,
  onOpenGroupAnnouncement,
  onReveal,
  onMenu,
  onAction,
  uiPreferences,
}: {
  active: boolean;
  managed: boolean;
  revealed: boolean;
  busy: boolean;
  listScope: object;
  listTouches: SharedValue<ListTouchState>;
  touchObserver: ManualGesture;
  thread: ChatThread;
  palette: Palette;
  language: Language;
  agents: AgentDTO[];
  renderUserAvatar: UserAvatarRenderer;
  onOpenThread: (thread: ChatThread) => void;
  onOpenUnreadMention?: (thread: ChatThread) => void;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onReveal: (id: string | null) => void;
  onMenu: (id: string) => void;
  onAction: (thread: ChatThread, action: ConversationAction) => void;
  uiPreferences?: UIPreferences;
}) {
  const v6Theme = isV6Palette(palette);
  const xunTheme = isXunPalette(palette);
  const badgeText = v6Theme ? '#092f32' : palette.surface;
  const agent = agents.find(item => item.key === thread.agentId);
  const latestMessage = thread.messages[thread.messages.length - 1];
  const previewMessage =
    latestMessage &&
    !latestMessage.deletedAt &&
    !latestMessage.recalledAt &&
    latestMessage.content === thread.lastContent
      ? latestMessage
      : null;
  const presentedContent = previewMessage
    ? agentReplyPresentation(previewMessage, thread.agentId, language)
    : thread.lastContent;
  const preview =
    previewMessage?.senderType === 'agent'
      ? messageTextPreview(presentedContent)
      : presentedContent;
  const mentionedMe =
    thread.kind === 'group' && (thread.unreadMentionCount ?? 0) > 0;
  const mentionLabel = textFor(language, '有人 @ 我', 'Mentioned you');
  const mentionAction =
    mentionedMe &&
    Boolean(thread.groupId && !thread.agentId && onOpenUnreadMention);
  const mentionHint = textFor(
    language,
    '定位最早一条未读提及',
    'Find the first unread mention',
  );
  const openMention = () => {
    if (!active || !mentionAction) return;
    if (revealed) onReveal(null);
    else onOpenUnreadMention?.(thread);
  };
  const announcementAction = Boolean(
    onOpenGroupAnnouncement &&
      thread.kind === 'group' &&
      thread.groupId &&
      thread.groupMembershipStatus === 'active' &&
      thread.groupAnnouncementUnread,
  );
  const announcementLabel = textFor(language, '群公告更新', 'New announcement');
  const combinedPreviewActions = mentionAction && announcementAction;
  const openAnnouncement = () => {
    if (!active || !announcementAction) return;
    if (revealed) onReveal(null);
    else onOpenGroupAnnouncement?.(thread);
  };
  const { width, fontScale } = useWindowDimensions();
  const inlineUnreadBadge = xunTheme && fontScale >= unreadBadgeInlineFontScale;
  const reduceMotion = useReduceMotion();
  const actionWidth = Math.min(76, Math.max(58, Math.floor(width * 0.2)));
  const revealWidth = actionWidth * 3;
  const rowRadius = uiPreferences?.surfaces.messages.cardRadius ?? 7;
  const settledOffset = active && managed && revealed ? -revealWidth : 0;
  const gestureEnabled = active && managed && !busy;
  const instantSnap = reduceMotion || !active;
  const translateX = useSharedValue(settledOffset);
  const targetOffset = useSharedValue(settledOffset);
  const touchStart = useSharedValue<SwipePoint | null>(null);
  const touchGeneration = useSharedValue(0);
  const activationPoint = useSharedValue<SwipePoint | null>(null);
  const drag = useSharedValue<RowDrag | null>(null);
  const revealScope = useMemo(
    () => ({ listScope, gestureEnabled, settledOffset, threadId: thread.id }),
    [gestureEnabled, listScope, settledOffset, thread.id],
  );
  const isCurrentReveal = useCurrentScope(revealScope);
  const reportReveal = useCallback(
    (next: boolean) => {
      if (gestureEnabled && isCurrentReveal())
        onReveal(next ? thread.id : null);
    },
    [gestureEnabled, isCurrentReveal, onReveal, thread.id],
  );
  const snap = useCallback(
    (offset: number) => {
      'worklet';
      targetOffset.value = offset;
      translateX.value = instantSnap ? offset : withSpring(offset, swipeSpring);
    },
    [instantSnap, targetOffset, translateX],
  );
  const clearSwipe = useCallback(() => {
    'worklet';
    touchStart.value = null;
    activationPoint.value = null;
    drag.value = null;
  }, [activationPoint, drag, touchStart]);
  useAnimatedReaction(
    () => listTouches.value.generation,
    generation => {
      const current = drag.value;
      if (!current || touchGeneration.value === generation) return;
      snap(settledOffset);
      clearSwipe();
      GestureStateManager.fail(current.handlerTag);
    },
  );
  // Keep the local animation in sync when another row opens, a route changes,
  // or the list closes the actions on scroll.
  useLayoutEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      if (drag.value || targetOffset.value !== settledOffset || instantSnap)
        snap(settledOffset);
      clearSwipe();
    });
  }, [
    clearSwipe,
    drag,
    instantSnap,
    revealScope,
    settledOffset,
    snap,
    targetOffset,
  ]);
  const rowSwipe = usePanGesture({
    testID: `conversation-swipe-${thread.id}`,
    enabled: gestureEnabled,
    activeOffsetX: revealed ? swipeStartDistance : -swipeStartDistance,
    failOffsetY: [-swipeVerticalSlop, swipeVerticalSlop],
    manualActivation: true,
    maxPointers: 1,
    simultaneousWith: touchObserver,
    onBegin: event => {
      'worklet';
      touchGeneration.value = listTouches.value.generation;
      touchStart.value = { x: event.absoluteX, y: event.absoluteY };
    },
    onTouchesDown: event => {
      'worklet';
      if (event.numberOfTouches === 1) return;
      if (drag.value) snap(settledOffset);
      clearSwipe();
      GestureStateManager.fail(event.handlerTag);
    },
    onTouchesMove: event => {
      'worklet';
      const start = touchStart.value;
      const touch = event.allTouches[0];
      if (!start || !touch || event.numberOfTouches !== 1) return;
      if (activationPoint.value) return;
      if (
        listTouches.value.blocked ||
        touchGeneration.value !== listTouches.value.generation
      ) {
        clearSwipe();
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const dx = touch.absoluteX - start.x;
      const dy = touch.absoluteY - start.y;
      const distance = revealed ? dx : -dx;
      if (
        distance >= swipeStartDistance &&
        distance >= Math.abs(dy) * swipeAxisRatio
      ) {
        // RN resets its drag distance when the responder is granted.
        activationPoint.value = { x: touch.absoluteX, y: touch.absoluteY };
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: event => {
      'worklet';
      const point = activationPoint.value;
      if (!point || touchGeneration.value !== listTouches.value.generation)
        return;
      cancelAnimation(translateX);
      drag.value = {
        ...point,
        handlerTag: event.handlerTag,
        offset: translateX.value,
        dx: 0,
        dy: 0,
        velocityX: 0,
      };
    },
    onUpdate: event => {
      'worklet';
      const current = drag.value;
      if (
        !current ||
        event.numberOfPointers !== 1 ||
        touchGeneration.value !== listTouches.value.generation
      )
        return;
      const dx = event.absoluteX - current.x;
      const dy = event.absoluteY - current.y;
      drag.value = { ...current, dx, dy, velocityX: event.velocityX };
      translateX.value = Math.max(
        -revealWidth,
        Math.min(0, current.offset + dx),
      );
    },
    onDeactivate: event => {
      'worklet';
      const current = drag.value;
      if (!current) return;
      const distance = revealed ? current.dx : -current.dx;
      const speed = revealed ? current.velocityX : -current.velocityX;
      const commit =
        !event.canceled &&
        touchGeneration.value === listTouches.value.generation &&
        distance >= Math.abs(current.dy) * swipeAxisRatio &&
        (distance >= swipeCommitDistance ||
          (distance >= swipeFlingDistance && speed >= swipeFlingSpeed));
      // The list owns which row is open. Fall back to its current target
      // until it accepts the result, since another row may win the update.
      snap(settledOffset);
      if (commit) scheduleOnRN(reportReveal, !revealed);
    },
    onFinalize: clearSwipe,
  });
  const rowSwipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const isUnread = thread.unreadCount > 0 || thread.manualUnread === true;
  const previewLabel =
    displayText(language, preview) ||
    textFor(language, '暂无消息', 'No messages yet');
  const previewStyle = [
    s.preview,
    xunTheme && s.xunPreview,
    {
      color: palette.secondaryText,
      fontSize: uiFontSize(uiPreferences, 12),
    },
  ];
  const time = (
    <Text
      numberOfLines={1}
      style={[
        s.time,
        xunTheme && s.xunTime,
        xunTheme ? s.xunTimeColor : { color: palette.secondaryText },
      ]}
    >
      {relativeTimeText(thread.lastMessageAt)}
    </Text>
  );
  const unreadBadge = isUnread ? (
    <View
      testID={`conversation-unread-indicator-${thread.id}`}
      style={[
        s.badge,
        xunTheme && !inlineUnreadBadge && s.xunUnread,
        !thread.unreadCount && s.manualUnread,
        {
          backgroundColor: thread.muted
            ? palette.secondaryText
            : v6Theme
            ? palette.mint
            : xunTheme
            ? '#ff484f'
            : palette.text,
        },
      ]}
    >
      {thread.unreadCount > 0 ? (
        <Text
          style={[
            s.badgeText,
            xunTheme && s.xunUnreadText,
            { color: badgeText },
          ]}
        >
          {thread.unreadCount > 99 ? '99+' : thread.unreadCount}
        </Text>
      ) : null}
    </View>
  ) : null;
  return (
    <View style={[s.swipeViewport, managed && { borderRadius: rowRadius }]}>
      {managed ? (
        <View
          testID={`conversation-swipe-actions-${thread.id}`}
          pointerEvents={revealed ? 'auto' : 'none'}
          accessibilityElementsHidden={!revealed}
          importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
          style={[
            s.swipeActions,
            { width: revealWidth, backgroundColor: palette.soft },
          ]}
        >
          {(['pin', 'unread', 'more'] as const).map(action => {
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
              <Pressable
                key={action}
                accessible={revealed}
                accessibilityRole={revealed ? 'button' : undefined}
                accessibilityLabel={revealed ? label : undefined}
                accessibilityState={{ disabled: busy || !revealed }}
                disabled={busy || !revealed}
                testID={
                  revealed ? `conversation-${action}-${thread.id}` : undefined
                }
                style={[s.swipeAction, { borderColor: palette.border }]}
                onPress={() => {
                  if (action === 'more') onMenu(thread.id);
                  else onAction(thread, action);
                }}
              >
                <Icon size={18} color={palette.text} />
                <Text style={[s.swipeLabel, { color: palette.text }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <GestureDetector gesture={rowSwipe}>
        <Reanimated.View
          testID={`conversation-gesture-${thread.id}`}
          style={rowSwipeStyle}
        >
          <Pressable
            testID={`conversation-row-${thread.id}`}
            accessibilityRole="button"
            accessibilityLabel={displayText(language, thread.title)}
            accessibilityValue={{
              text: [
                thread.pinned && textFor(language, '已置顶', 'Pinned'),
                thread.unreadCount > 0
                  ? textFor(
                      language,
                      `${thread.unreadCount} 条未读`,
                      `${thread.unreadCount} unread`,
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
                onMenu(thread.id);
              if (event.nativeEvent.actionName === 'unread-mention')
                openMention();
              if (event.nativeEvent.actionName === 'group-announcement')
                openAnnouncement();
            }}
            disabled={!active}
            onLongPress={managed ? () => onMenu(thread.id) : undefined}
            onPress={() => {
              if (!active) return;
              if (revealed) onReveal(null);
              else onOpenThread(thread);
            }}
            style={({ pressed }) => [
              s.thread,
              v6Theme && s.v6Thread,
              xunTheme && s.xunThread,
              xunTheme && thread.pinned && s.xunPinned,
              {
                backgroundColor: pressed
                  ? palette.soft
                  : v6Theme
                  ? managed
                    ? palette.background
                    : 'transparent'
                  : xunTheme
                  ? thread.pinned
                    ? '#e7ebf2'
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
                      agent?.identity || {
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
            <View style={[s.threadMain, xunTheme && s.xunThreadMain]}>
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
                  {displayText(language, thread.title)}
                </Text>
                {thread.muted ? (
                  <BellOff
                    testID={`conversation-muted-${thread.id}`}
                    size={13}
                    color={palette.secondaryText}
                  />
                ) : null}
                {xunTheme ? time : null}
              </View>
              <View
                testID={`conversation-preview-${thread.id}`}
                style={[
                  s.previewLine,
                  combinedPreviewActions && s.combinedPreviewLine,
                  xunTheme &&
                    (mentionAction || announcementAction) &&
                    s.previewWithActions,
                  xunTheme &&
                    !inlineUnreadBadge &&
                    isUnread &&
                    s.xunUnreadPreview,
                ]}
              >
                {mentionAction ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={mentionLabel}
                    accessibilityHint={mentionHint}
                    testID={`conversation-mention-${thread.id}`}
                    disabled={!active}
                    onPress={event => {
                      event.stopPropagation();
                      openMention();
                    }}
                    style={({ pressed }) => [
                      s.previewAction,
                      combinedPreviewActions && s.combinedPreviewAction,
                      pressed && s.pressedPreviewAction,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        s.mention,
                        {
                          color: palette.text,
                          fontSize: uiFontSize(uiPreferences, 12),
                        },
                      ]}
                    >
                      {mentionLabel}
                    </Text>
                  </Pressable>
                ) : null}
                {announcementAction ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={announcementLabel}
                    disabled={!active}
                    testID={`conversation-announcement-${thread.id}`}
                    onPress={event => {
                      event.stopPropagation();
                      openAnnouncement();
                    }}
                    style={({ pressed }) => [
                      s.previewAction,
                      combinedPreviewActions && s.combinedPreviewAction,
                      s.announcementAction,
                      pressed && s.pressedPreviewAction,
                    ]}
                  >
                    <Megaphone
                      accessible={false}
                      size={13}
                      color={palette.text}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        s.mention,
                        s.announcementLabel,
                        {
                          color: palette.text,
                          fontSize: uiFontSize(uiPreferences, 12),
                        },
                      ]}
                    >
                      {textFor(language, '群公告更新', 'Announcement')}
                    </Text>
                  </Pressable>
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    previewStyle,
                    s.previewSummary,
                    combinedPreviewActions && s.combinedPreviewSummary,
                  ]}
                >
                  {mentionedMe && !mentionAction ? (
                    <Text
                      testID={`conversation-mention-${thread.id}`}
                      style={[s.mention, { color: palette.text }]}
                    >
                      {mentionLabel}
                      {' · '}
                    </Text>
                  ) : null}
                  {previewLabel}
                </Text>
                {inlineUnreadBadge ? unreadBadge : null}
              </View>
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

export function ThreadListScreen({
  token = '',
  active = true,
  palette,
  language,
  threads,
  agents,
  notices,
  chatSyncFailed,
  onRetryChatSync,
  selectedMessageTab,
  renderUserAvatar,
  onOpenThread,
  onOpenUnreadMention,
  onOpenGroupAnnouncement,
  onManageConversation,
  onOpenMessageActions,
  messageActionsOpen = false,
  onOpenSearch,
  onSelectMessageTab,
  onMarkNotificationRead,
  onAcceptFriendRequest,
  onRejectFriendRequest,
  onOpenSecondFloor,
  secondFloorPullOffset,
  secondFloorViewport,
  onSecondFloorPreviewChange,
  onOpenTask,
  onOpenWorkspace,
  onOpenAgentParticipant,
  uiPreferences,
}: {
  token?: string;
  active?: boolean;
  palette: Palette;
  language: Language;
  threads: ChatThread[];
  agents: AgentDTO[];
  notices: ReturnType<typeof useMiaoxunSession>['notices'];
  chatSyncFailed?: boolean;
  onRetryChatSync?: () => Promise<void>;
  unreadNoticeCount: number;
  selectedMessageTab: MessageTab;
  renderUserAvatar: UserAvatarRenderer;
  onOpenThread: (thread: ChatThread) => void;
  onOpenUnreadMention?: (thread: ChatThread) => void;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onManageConversation?: ConversationManagement;
  onOpenMessageActions: (anchorTop?: number, pullHintVisible?: boolean) => void;
  messageActionsOpen?: boolean;
  onOpenSearch: () => void;
  onSelectMessageTab: (tab: MessageTab) => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onAcceptFriendRequest: (id: string) => Promise<void>;
  onRejectFriendRequest: (id: string) => Promise<void>;
  onOpenSecondFloor?: () => void;
  secondFloorPullOffset?: Animated.Value;
  secondFloorViewport?: { width: number; height: number };
  onSecondFloorPreviewChange?: (preview: SecondFloorPullPreview | null) => void;
  onOpenTask?: (task: AITaskDTO) => void;
  onOpenWorkspace?: (workspace: AgentWorkspace) => void;
  onOpenAgentParticipant?: (
    workspace: AgentWorkspace,
    step: AgentWorkspace['steps'][number],
  ) => void;
  uiPreferences?: UIPreferences;
}) {
  const assist = useAIAssist();
  const v6Theme = isV6Palette(palette);
  const xunTheme = isXunPalette(palette);
  const colors = useMemo(
    () => (v6Theme || xunTheme ? palette : workspacePalette(palette)),
    [palette, v6Theme, xunTheme],
  );
  // Light mode paints the page gradient behind the tabs, so the list must not
  // cover it with a flat fill; dark mode keeps its own background.
  const lightTheme = isLightPalette(palette) || xunTheme;
  const pageBackground = xunTheme
    ? colors.background
    : lightTheme
    ? 'transparent'
    : colors.background;
  const badgeBackground = v6Theme
    ? colors.mint
    : xunTheme
    ? '#00c7cb'
    : colors.text;
  const badgeText = v6Theme ? '#092f32' : xunTheme ? '#151720' : colors.surface;
  const tabsBackground = v6Theme || xunTheme ? 'transparent' : colors.soft;
  const tabsBorder = v6Theme || xunTheme ? 'transparent' : colors.border;
  const selectedTabBackground = v6Theme
    ? '#3a4257'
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
  const { height, width, fontScale } = useWindowDimensions();
  const inlineUnreadBadge = xunTheme && fontScale >= unreadBadgeInlineFontScale;
  const reduceMotion = useReduceMotion();
  const [revealedThread, setRevealedThread] = useState<string | null>(null);
  const listTouches = useSharedValue<ListTouchState>({
    generation: 0,
    blocked: false,
  });
  // A row's native recognizer can only see fingers that land on that row.
  // Observe the surface without taking the gesture away from its children.
  const touchObserver = useManualGesture({
    testID: 'conversation-list-touches',
    enabled: active && selectedMessageTab === 'chat',
    cancelsJSResponder: false,
    cancelsTouchesInView: false,
    shouldCancelWhenOutside: false,
    onTouchesDown: event => {
      'worklet';
      if (event.numberOfTouches > 1 && !listTouches.value.blocked) {
        listTouches.value = {
          generation: listTouches.value.generation + 1,
          blocked: true,
        };
      }
    },
    onTouchesUp: event => {
      'worklet';
      if (event.numberOfTouches !== 0) return;
      if (listTouches.value.blocked)
        listTouches.value = { ...listTouches.value, blocked: false };
      GestureStateManager.fail(event.handlerTag);
    },
    onTouchesCancel: () => {
      'worklet';
      listTouches.value = {
        generation: listTouches.value.generation + 1,
        blocked: false,
      };
    },
    onFinalize: () => {
      'worklet';
      if (listTouches.value.blocked)
        listTouches.value = { ...listTouches.value, blocked: false };
    },
  });
  const [menuId, setMenuId] = useState<string>();
  const [confirmation, setConfirmation] = useState<'hide' | 'clear'>();
  const [actionError, setActionError] = useState('');
  const [busyThread, setBusyThread] = useState<string>();
  const running = useRef<object | null>(null);
  const scope = useMemo(
    () => ({ token, active, selectedMessageTab }),
    [token, active, selectedMessageTab],
  );
  const isCurrent = useCurrentScope(scope);
  const visibleThreads = threads.filter(
    thread => thread.agentId !== 'media-retrieval' && !thread.hidden,
  );
  const menuThread = visibleThreads.find(thread => thread.id === menuId);
  const canManage = (thread: ChatThread) =>
    Boolean(
      onManageConversation &&
        !thread.agentId &&
        ((thread.kind === 'direct' && thread.peerUserId) ||
          (thread.kind === 'group' && thread.groupId)),
    );
  const closeMenu = () => {
    if (running.current) return;
    setActionError('');
    if (confirmation) setConfirmation(undefined);
    else setMenuId(undefined);
  };
  const openMenu = (id: string) => {
    if (!active || !isCurrent() || running.current) return;
    setRevealedThread(null);
    setConfirmation(undefined);
    setActionError('');
    setMenuId(id);
  };
  const runAction = async (thread: ChatThread, action: ConversationAction) => {
    if (!onManageConversation || !active || !isCurrent() || running.current)
      return;
    const request = {};
    running.current = request;
    setRevealedThread(null);
    setBusyThread(thread.id);
    setActionError('');
    try {
      await onManageConversation(thread, action);
      if (!isCurrent()) return;
      setMenuId(undefined);
      setConfirmation(undefined);
    } catch (error) {
      if (!isCurrent()) return;
      setMenuId(thread.id);
      setActionError(
        appErrorText(
          language,
          error,
          '会话操作失败，请重试。',
          'Could not update this conversation. Try again.',
        ),
      );
    } finally {
      if (running.current === request) {
        running.current = null;
        if (isCurrent()) setBusyThread(undefined);
      }
    }
  };
  useEffect(() => {
    setRevealedThread(null);
    setMenuId(undefined);
    setConfirmation(undefined);
    setBusyThread(undefined);
    setActionError('');
    running.current = null;
  }, [scope]);
  const revealedThreadVisible = visibleThreads.some(
    thread => thread.id === revealedThread,
  );
  useEffect(() => {
    if (menuId && !menuThread) {
      setMenuId(undefined);
      setConfirmation(undefined);
    }
    if (revealedThread && !revealedThreadVisible) setRevealedThread(null);
  }, [menuId, menuThread, revealedThread, revealedThreadVisible]);
  useEffect(() => {
    if (Platform.OS !== 'android' || !active || !revealedThread) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setRevealedThread(null);
        return true;
      },
    );
    return () => subscription.remove();
  }, [active, revealedThread]);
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
  const messageRowGap = uiRowGap(uiPreferences, 'messages', xunTheme ? 0 : 3);
  const newActionSlot = uiButtonSlot(
    uiPreferences,
    'messages',
    'newAction',
    'xun.threadList.newThread',
  );
  const pullGesture = gestureUIPreference(
    uiPreferences,
    'messages.pullToSecondFloor',
  );
  const entranceDirection =
    pullGesture.direction === 'down' || pullGesture.direction === 'right'
      ? pullGesture.direction
      : null;
  const supportedEntranceGesture = pullGesture.enabled && entranceDirection;
  const horizontalPull = entranceDirection === 'right';
  const entranceDistance = Math.max(
    secondFloorGestureMinimum.enter,
    pullGesture.distance,
  );
  const entranceEnabled =
    Boolean(supportedEntranceGesture) &&
    active &&
    Boolean(onOpenSecondFloor) &&
    !messageActionsOpen &&
    !assist.isActive &&
    !menuThread &&
    !revealedThread &&
    selectedMessageTab === 'chat';
  const [pullStatus, setPullStatus] = useState<'pulling' | 'ready' | null>(
    null,
  );
  const newButton = useRef<View>(null);
  const scrollOffset = useRef(0);
  const atListTop = () => scrollOffset.current <= 3;
  const pullOrigin = useRef<ReturnType<typeof singleTouch>>(null);
  const opening = useRef(false);
  const entranceTransition = useRef<object | null>(null);
  const localPullOffset = useRef(new Animated.Value(0)).current;
  const pullOffset = secondFloorPullOffset ?? localPullOffset;
  const pullDrag = useRef<{ base: number | null; movement: number } | null>(
    null,
  );
  const entranceActive = useRef(entranceEnabled);
  entranceActive.current = entranceEnabled;
  const resetPullState = useCallback(() => {
    opening.current = false;
    entranceTransition.current = null;
    pullDrag.current = null;
    pullOrigin.current = null;
    pullOffset.stopAnimation();
    pullOffset.setValue(0);
    onSecondFloorPreviewChange?.(null);
  }, [onSecondFloorPreviewChange, pullOffset]);
  const cancelPull = () => {
    pullDrag.current = null;
    pullOrigin.current = null;
    setPullStatus(null);
    if (reduceMotion) {
      resetPullState();
      return;
    }
    const transition = {};
    entranceTransition.current = transition;
    Animated.spring(pullOffset, {
      toValue: 0,
      useNativeDriver: true,
      speed: 22,
      bounciness: 0,
    }).start(({ finished }) => {
      if (finished && entranceTransition.current === transition) {
        entranceTransition.current = null;
        onSecondFloorPreviewChange?.(null);
      }
    });
  };
  const movePull = (touch: NonNullable<typeof pullDrag.current>) => {
    if (touch.base === null) return;
    pullOffset.setValue(
      Math.max(0, Math.min(150, touch.base + touch.movement * 0.5)),
    );
  };
  const openFromControl = () => {
    if (!active || opening.current) return;
    setPullStatus(null);
    resetPullState();
    onOpenSecondFloor?.();
  };
  const pullResponder = useStablePanResponder(
    {
      onStartShouldSetPanResponderCapture: event => {
        pullOrigin.current = atListTop() ? singleTouch(event) : null;
        return false;
      },
      onMoveShouldSetPanResponderCapture: event => {
        const origin = pullOrigin.current;
        const point = singleTouch(event);
        if (
          !entranceDirection ||
          opening.current ||
          !origin ||
          !point ||
          point.identifier !== origin.identifier ||
          !atListTop()
        )
          return false;
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        if (Math.hypot(dx, dy) < 12) return false;
        const directed = isDirectedDrag(entranceDirection, dx, dy, 10);
        // A touch that began scrolling or swiping a row cannot open the floor,
        // even if it later changes direction at the top of the list.
        if (!directed) pullOrigin.current = null;
        return directed;
      },
      onPanResponderGrant: event => {
        const origin = pullOrigin.current;
        const point = singleTouch(event);
        if (!entranceDirection || !origin || !point) return;
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        const touch = {
          base: null as number | null,
          movement: horizontalPull ? dx : dy,
        };
        entranceTransition.current = null;
        pullDrag.current = touch;
        onSecondFloorPreviewChange?.({
          direction: entranceDirection,
          distance: entranceDistance,
          reduceMotion,
        });
        setPullStatus(
          isDirectedDrag(entranceDirection, dx, dy, entranceDistance)
            ? 'ready'
            : 'pulling',
        );
        pullOffset.stopAnimation(value => {
          if (!entranceActive.current || pullDrag.current !== touch) return;
          touch.base = value;
          movePull(touch);
        });
      },
      onPanResponderMove: event => {
        const origin = pullOrigin.current;
        const point = singleTouch(event);
        const touch = pullDrag.current;
        if (!entranceDirection || !touch || !origin) return;
        if (!point || point.identifier !== origin.identifier || !atListTop()) {
          cancelPull();
          return;
        }
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        const along = horizontalPull ? dx : dy;
        const across = horizontalPull ? dy : dx;
        if (
          Math.abs(across) >= 12 &&
          Math.abs(along) <= Math.abs(across) * 1.4
        ) {
          cancelPull();
          return;
        }
        touch.movement = along;
        movePull(touch);
        setPullStatus(
          isDirectedDrag(entranceDirection, dx, dy, entranceDistance)
            ? 'ready'
            : 'pulling',
        );
      },
      onPanResponderRelease: event => {
        const origin = pullOrigin.current;
        const point = singleTouch(event, true);
        const touch = pullDrag.current;
        if (!touch || !entranceDirection || opening.current) return;
        pullDrag.current = null;
        pullOrigin.current = null;
        setPullStatus(null);
        if (
          !origin ||
          !point ||
          point.identifier !== origin.identifier ||
          !atListTop()
        ) {
          cancelPull();
          return;
        }
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        if (!isDirectedDrag(entranceDirection, dx, dy, entranceDistance)) {
          cancelPull();
          return;
        }
        triggerHaptic('hover');
        if (reduceMotion) {
          openFromControl();
          return;
        }
        opening.current = true;
        touch.movement = horizontalPull ? dx : dy;
        movePull(touch);
        const transition = {};
        entranceTransition.current = transition;
        Animated.timing(pullOffset, {
          toValue: horizontalPull
            ? secondFloorViewport?.width || width
            : secondFloorViewport?.height || height,
          duration: pullGesture.animationMs,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (
            entranceTransition.current !== transition ||
            !entranceActive.current
          )
            return;
          entranceTransition.current = null;
          opening.current = false;
          if (finished) onOpenSecondFloor?.();
          else cancelPull();
        });
      },
      onPanResponderTerminate: cancelPull,
    },
    entranceEnabled,
  );
  useLayoutEffect(() => {
    setPullStatus(null);
    resetPullState();
    return resetPullState;
  }, [entranceEnabled, resetPullState]);
  React.useEffect(() => {
    scrollOffset.current = 0;
  }, [selectedMessageTab]);
  const unread = visibleThreads.reduce(
    (total, thread) => total + thread.unreadCount,
    0,
  );
  const noticeMode = selectedMessageTab === 'notice';
  const content = (
    <View
      {...pullResponder.panHandlers}
      testID="messages-pull-surface"
      style={[s.screen, { backgroundColor: pageBackground }]}
    >
      <Animated.View
        style={[
          s.screen,
          {
            backgroundColor: pageBackground,
            transform: [
              { translateX: horizontalPull && !reduceMotion ? pullOffset : 0 },
              { translateY: horizontalPull || reduceMotion ? 0 : pullOffset },
            ],
          },
        ]}
      >
        <View
          style={[
            s.topBar,
            xunTheme && s.xunTopBar,
            { gap: Math.max(4, messageRowGap) },
          ]}
        >
          {!noticeMode &&
          (!supportedEntranceGesture ||
            newActionPreference.visible === false) &&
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
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityValue={
                      tab === 'chat' && unread > 0
                        ? {
                            text: textFor(
                              language,
                              `${unread} 条未读`,
                              `${unread} unread`,
                            ),
                          }
                        : undefined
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
                          (selected
                            ? s.xunSwitchText
                            : s.xunSwitchInactiveText),
                        {
                          color: selected ? colors.text : colors.secondaryText,
                          fontSize: uiFontSize(
                            uiPreferences,
                            xunTheme ? 16 : 14,
                          ),
                        },
                      ]}
                    >
                      {textFor(
                        language,
                        tab === 'chat' ? '对话' : '任务',
                        tab === 'chat' ? 'Chats' : 'Tasks',
                      )}
                    </Text>
                    {tab === 'chat' && unread > 0 ? (
                      <View
                        style={[
                          s.badge,
                          xunTheme && !inlineUnreadBadge && s.xunTabBadge,
                          {
                            backgroundColor: xunTheme
                              ? selected
                                ? '#00c7cb'
                                : '#cddfe4'
                              : badgeBackground,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.badgeText,
                            xunTheme && s.xunTabBadgeText,
                            { color: badgeText },
                          ]}
                        >
                          {unread > 99 ? '99+' : unread}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {noticeMode ? (
            <View style={s.topBarSpacer} />
          ) : newActionPreference.visible !== false ? (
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
                if (!newButton.current) {
                  onOpenMessageActions(undefined, false);
                  return;
                }
                newButton.current.measureInWindow(
                  (_x, y, _width, buttonHeight) =>
                    onOpenMessageActions(y + buttonHeight - 6, false),
                );
              }}
              style={[
                s.iconButton,
                xunTheme &&
                  !inlineUnreadBadge &&
                  (newActionSlot === undefined ||
                    newActionSlot === 'topRight') &&
                  s.xunTopAction,
                (inlineUnreadBadge || newActionSlot === 'headerRight') &&
                  s.headerRightAction,
                newActionSlot === 'topRight' && s.topRightAction,
                topActionThemeStyle,
                s.minimumTouchTarget,
                {
                  width: Math.max(
                    newActionPreference.label ? 64 : 44,
                    44 * newActionScale,
                  ),
                  height: Math.max(44, 44 * newActionScale),
                  borderRadius:
                    uiPreferences?.surfaces.messages.buttonRadius ?? 7,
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
          ) : null}
        </View>
        {!noticeMode &&
        (!xunTheme || selectedMessageTab === 'chat') &&
        isUIModuleVisible(uiPreferences, 'messages', 'composer') ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={textFor(
              language,
              '搜索对话、任务或Agent',
              'Search conversations, tasks, or agents',
            )}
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
              <Svg height={20} viewBox="0 0 24 24" width={20}>
                <Circle
                  cx={10}
                  cy={10}
                  fill="none"
                  r={6}
                  stroke="#a5b7bd"
                  strokeWidth={1.9}
                />
                <Path
                  d="m15 15 5 5"
                  fill="none"
                  stroke="#a5b7bd"
                  strokeLinecap="round"
                  strokeWidth={1.9}
                />
              </Svg>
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
              {textFor(
                language,
                '搜索对话、任务或Agent',
                'Search conversations, tasks, or agents',
              )}
            </Text>
          </Pressable>
        ) : null}
        {active &&
        selectedMessageTab === 'chat' &&
        chatSyncFailed &&
        onRetryChatSync ? (
          <Pressable
            testID="chat-sync-retry"
            accessibilityRole="button"
            onPress={() => onRetryChatSync()}
            style={s.chatSyncRetry}
          >
            <Text style={[s.preview, { color: colors.secondaryText }]}>
              {textFor(
                language,
                '聊天同步未完成，点按重试',
                'Chat sync incomplete. Tap to retry.',
              )}
            </Text>
          </Pressable>
        ) : null}
        {selectedMessageTab === 'chat' &&
        isUIModuleVisible(uiPreferences, 'messages', 'threadList') ? (
          <FlatList
            // Visibility changes retain the native list and its scroll offset;
            // rows cancel their own gestures while this surface is inactive.
            key={`chat-list:${selectedMessageTab}`}
            onScroll={event => {
              scrollOffset.current = event.nativeEvent.contentOffset.y;
            }}
            onScrollBeginDrag={() => setRevealedThread(null)}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            data={visibleThreads}
            keyExtractor={item => item.id}
            contentContainerStyle={[
              s.list,
              xunTheme && s.xunList,
              { gap: messageRowGap },
            ]}
            style={s.screen}
            ListEmptyComponent={
              <View style={s.empty}>
                <Text style={{ color: colors.secondaryText }}>
                  {textFor(language, '还没有对话', 'No conversations yet')}
                </Text>
                <Text style={[s.preview, { color: colors.secondaryText }]}>
                  {textFor(
                    language,
                    '点击右上角 + 新建对话，或前往我页添加 Agent。',
                    'Tap + to start a conversation, or add an agent in Me.',
                  )}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <ThreadSwipeRow
                active={active}
                managed={canManage(item)}
                revealed={revealedThread === item.id}
                busy={Boolean(busyThread)}
                listScope={scope}
                listTouches={listTouches}
                touchObserver={touchObserver}
                thread={item}
                palette={colors}
                language={language}
                agents={agents}
                renderUserAvatar={renderUserAvatar}
                onOpenThread={target => {
                  setRevealedThread(null);
                  onOpenThread(target);
                }}
                onOpenUnreadMention={
                  onOpenUnreadMention
                    ? target => {
                        setRevealedThread(null);
                        onOpenUnreadMention(target);
                      }
                    : undefined
                }
                onOpenGroupAnnouncement={
                  onOpenGroupAnnouncement
                    ? target => {
                        setRevealedThread(null);
                        onOpenGroupAnnouncement(target);
                      }
                    : undefined
                }
                onReveal={setRevealedThread}
                onMenu={openMenu}
                onAction={runAction}
                uiPreferences={uiPreferences}
              />
            )}
          />
        ) : selectedMessageTab === 'tasks' &&
          isUIModuleVisible(uiPreferences, 'messages', 'taskInbox') ? (
          <AITaskInbox
            token={token}
            active={active}
            palette={colors}
            language={language}
            agents={agents}
            onOpenTask={task => onOpenTask?.(task)}
            onOpenWorkspace={onOpenWorkspace}
            onOpenAgentParticipant={onOpenAgentParticipant}
          />
        ) : noticeMode ? (
          <NoticeList
            palette={colors}
            language={language}
            notices={notices}
            onMarkNotificationRead={onMarkNotificationRead}
            onAcceptFriendRequest={onAcceptFriendRequest}
            onRejectFriendRequest={onRejectFriendRequest}
          />
        ) : (
          <View testID="messages-module-hidden" style={s.empty}>
            <Text style={{ color: colors.secondaryText }}>
              {textFor(
                language,
                '此模块已隐藏，可在设置中恢复默认界面。',
                'This section is hidden. Restore the default interface in Settings.',
              )}
            </Text>
          </View>
        )}
        {pullStatus ? (
          <Animated.View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              s.pullCue,
              horizontalPull && s.pullCueLeft,
              {
                backgroundColor: colors.surface,
                opacity: pullOffset.interpolate({
                  inputRange: [0, 10, 26],
                  outputRange: [0, 0.5, 1],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          >
            <ChevronDown
              color={
                pullStatus === 'ready' ? colors.text : colors.secondaryText
              }
              size={14}
              style={horizontalPull ? s.pullCueArrowRight : undefined}
            />
            {!horizontalPull ? (
              <Text
                maxFontSizeMultiplier={1.2}
                style={[s.pullCueLabel, { color: colors.text }]}
              >
                {pullStatus === 'ready'
                  ? textFor(
                      language,
                      '松开进入二楼',
                      'Release to open second floor',
                    )
                  : textFor(
                      language,
                      '下拉进入二楼',
                      'Pull to open second floor',
                    )}
              </Text>
            ) : null}
          </Animated.View>
        ) : null}
      </Animated.View>
      {active && menuThread && canManage(menuThread) ? (
        <ConversationActionsSheet
          thread={menuThread}
          confirmation={confirmation}
          busy={busyThread === menuThread.id}
          error={actionError}
          language={language}
          palette={colors}
          onClose={closeMenu}
          onAction={action => {
            if (action === 'hide' || action === 'clear') {
              setActionError('');
              setConfirmation(action);
            } else runAction(menuThread, action);
          }}
          onConfirm={() => {
            if (confirmation) runAction(menuThread, confirmation);
          }}
        />
      ) : null}
    </View>
  );
  return <GestureDetector gesture={touchObserver}>{content}</GestureDetector>;
}
const s = StyleSheet.create({
  chatSyncRetry: {
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  mention: { fontWeight: '700' },
  previewLine: { flexDirection: 'row', alignItems: 'center', columnGap: 8 },
  combinedPreviewLine: { flexWrap: 'wrap' },
  previewWithActions: { marginTop: -8, marginBottom: -8 },
  previewAction: {
    minHeight: 44,
    minWidth: 44,
    maxWidth: '43%',
    justifyContent: 'center',
  },
  combinedPreviewAction: { maxWidth: '100%' },
  pressedPreviewAction: { opacity: 0.65 },
  announcementAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  announcementLabel: { flexShrink: 1 },
  previewSummary: { flex: 1, minWidth: 0 },
  combinedPreviewSummary: { flexBasis: '26%' },
  screen: { flex: 1 },
  pullCue: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 14,
  },
  pullCueLeft: { top: 40, left: 12 },
  pullCueArrowRight: { transform: [{ rotate: '-90deg' }] },
  pullCueLabel: {
    includeFontPadding: false,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 14,
    paddingBottom: 10,
  },
  topBarSpacer: { width: 40, height: 40 },
  xunTopBar: { height: 62, paddingTop: 3, paddingBottom: 0 },
  xunTopAction: {
    position: 'absolute',
    top: 16,
    right: 25,
    width: 25,
    height: 25,
    borderWidth: 0,
  },
  topRightAction: {
    alignSelf: 'flex-end',
  },
  headerRightAction: {
    marginLeft: 'auto',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newActionIcon: { fontSize: 17 },
  minimumTouchTarget: { minWidth: 44, minHeight: 44 },
  newActionLabel: { maxWidth: '100%' },
  secondFloorFallback: {
    minWidth: 44,
    minHeight: 44,
    width: 'auto',
    paddingHorizontal: 8,
    maxWidth: 120,
  },
  switch: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
    borderWidth: 1,
    borderRadius: 7,
    padding: 3,
  },
  xunSwitch: {
    borderWidth: 0,
    padding: 0,
    gap: 23,
    justifyContent: 'center',
  },
  xunInlineBadgeSwitch: { gap: 10 },
  switchButton: {
    flex: 1,
    minHeight: 34,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  xunSwitchButton: {
    flex: 0,
    minHeight: 34,
    borderRadius: 0,
    paddingHorizontal: 2,
  },
  switchText: { fontSize: 14, fontWeight: '600' },
  // The native rendering needs one point over V15's browser value to retain
  // the same visual size on device; the selected tab keeps the stronger tier.
  // V20 `.x3-tab`: 16px regular, with a modest 650 active weight. Native
  // only exposes the standard 600 tier, which keeps the same visual density.
  xunSwitchText: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  xunSwitchInactiveText: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  searchBar: {
    minHeight: 44,
    marginHorizontal: 14,
    marginTop: 9,
    marginBottom: 11,
    paddingHorizontal: 17,
    borderWidth: 1,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  searchPlaceholder: { fontSize: 13 },
  noticeTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
  },
  list: { paddingHorizontal: 4, paddingBottom: 90, gap: 3 },
  xunList: { paddingHorizontal: 0, paddingBottom: 90, gap: 0 },
  swipeViewport: { overflow: 'hidden' },
  swipeActions: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  swipeAction: {
    flex: 1,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  swipeLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  thread: {
    minHeight: 76,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderRadius: 7,
  },
  v6Thread: {
    borderWidth: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 0,
  },
  xunThread: {
    alignItems: 'flex-start',
    borderWidth: 0,
    borderRadius: 0,
    minHeight: 79,
    paddingTop: 17,
    paddingBottom: 0,
    gap: 16,
  },
  xunPinned: { backgroundColor: '#e7ebf2' },
  xunThreadMain: {
    gap: 0,
    borderBottomColor: '#d4dde5',
    borderBottomWidth: 1,
    paddingBottom: 17,
  },
  xunThreadTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  xunThreadTitle: {
    flex: 1,
    lineHeight: 19.5,
    marginBottom: 8,
  },
  xunPreview: { lineHeight: 16.8, paddingRight: 5 },
  xunUnreadPreview: { paddingRight: 27 },
  agentAvatar: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scaledAvatar: { transform: [{ scale: 44 / 54 }] },
  threadMain: { flex: 1, minWidth: 0, gap: 6 },
  threadTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  threadTitle: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  preview: { fontSize: 12, lineHeight: 18 },
  trailing: {
    minWidth: 30,
    alignItems: 'flex-end',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
    gap: 4,
  },
  time: { fontSize: 10 },
  xunTime: { flexShrink: 0, fontSize: 12 },
  xunTimeColor: { color: '#727272' },
  badge: {
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, fontWeight: '700' },
  manualUnread: {
    minHeight: 8,
    minWidth: 8,
    height: 8,
    width: 8,
    paddingHorizontal: 0,
  },
  xunUnread: {
    position: 'absolute',
    right: 14,
    top: 44,
    minWidth: 24,
    minHeight: 17,
    height: 17,
    borderRadius: 12,
  },
  xunUnreadText: { fontSize: 11, fontWeight: '400' },
  xunTabBadge: {
    position: 'absolute',
    right: -16,
    top: -1,
    minWidth: 25,
    height: 17,
    minHeight: 17,
    paddingHorizontal: 5,
    borderRadius: 15,
  },
  xunTabBadgeText: { fontSize: 12, fontWeight: '600' },
  noticeRow: {
    minHeight: 46,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 7,
    borderWidth: 1,
  },
  noticeLabel: { flex: 1, fontSize: 12 },
  empty: { alignItems: 'center', padding: 28, paddingTop: 60, gap: 8 },
});
