import { isV6Scheme, isXunScheme } from '../../shared/theme/schemes';
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import {
  GestureDetector,
  GestureStateManager,
  type ManualGesture,
  type NativeGesture,
  useManualGesture,
  useNativeGesture,
  usePanGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Reanimated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
  withTiming,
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
import { appErrorText, textFor } from '../../shared/i18n';
import { isLightPalette, ThemeColors } from '../../shared/theme';
import { workspacePalette } from '../../shared/workspacePalette';
import {
  isDisbandedGroupThread,
  type ChatThread,
  type useMiaoxunSession,
} from '../session';
import type { Language } from '../../models/language';
import { NoticeList } from './NoticeList';
import { MessageTab, UserAvatarRenderer } from './messageTypes';
import { relativeTimeText } from './messageUtils';
import { AgentIconAvatar } from './AgentIconAvatar';
import { useAIAssist } from '../assist';
import { AITaskInbox } from '../ai';
import { AgentWorkspace } from '../../models/agentWorkspace';
import {
  sameThreadRow,
  toThreadRowModel,
  type ThreadRowModel,
} from './thread-list/threadRowModel';
import {
  useThreadActions,
  type DispatchThreadAction,
} from './thread-list/useThreadActions';
import type { UIPreferences } from '../../models/uiPreferences';
import {
  secondFloorGestureMinimum,
  type SecondFloorPullPreview,
} from '../../shared/gestures/secondFloorGesture';
import { useSecondFloorEntranceGesture } from '../second-floor';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  GroupJoinTaskNotices,
  hasGroupJoinTaskNotices,
  type GroupJoinTasks,
} from './GroupJoinTaskNotices';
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
} from '../ui';

const unreadBadgeInlineFontScale = 1.3;
const xunTopBarHeight = 62;
const xunTopBarPaddingTop = 3;
const swipeStartDistance = 8;
// Measure release thresholds from finger-down, independent of activation.
const swipeCommitDistance = 64;
const swipeFlingDistance = 46;
const swipeFlingSpeed = 600; // Gesture Handler reports points per second.
const swipeAxisRatio = 1.5;
const swipeVerticalSlop = 16 / swipeAxisRatio;
const swipeSettleDuration = 220;
const swipeSettleCurveStart = 0.42;
const conversationSwipeActions = ['pin', 'unread', 'more'] as const;
const swipeActionIconSize = 18;
const threadKey = (thread: ThreadRowModel) => thread.stableId;
const threadListContentPosition = { disabled: true };

type SwipePoint = { x: number; y: number };
type ListTouchState = { generation: number; blocked: boolean };
type RowDrag = {
  handlerTag: number;
  offset: number;
  dx: number;
  dy: number;
};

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
  action: (typeof conversationSwipeActions)[number];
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

function SwipeRow({
  active,
  reduceMotion,
  managed,
  revealed,
  busy,
  listScope,
  listTouches,
  swipeOwner,
  touchObserver,
  thread,
  palette,
  language,
  renderUserAvatar,
  onReveal,
  onMenu,
  onAction,
  uiPreferences,
}: {
  active: boolean;
  reduceMotion: boolean;
  managed: boolean;
  revealed: boolean;
  busy: boolean;
  listScope: object;
  listTouches: SharedValue<ListTouchState>;
  swipeOwner: SharedValue<string | null>;
  touchObserver: ManualGesture;
  thread: ThreadRowModel;
  palette: ThemeColors;
  language: Language;
  renderUserAvatar: UserAvatarRenderer;
  onReveal: (id: string | null) => void;
  onMenu: (id: string, restoreFocus: () => void) => void;
  onAction: DispatchThreadAction;
  uiPreferences?: UIPreferences;
}) {
  const row = useRef<View>(null);
  const rowOwner = useCurrentScope(thread.stableId);
  const openMenu = useCallback(() => {
    if (!active || !managed || !rowOwner()) return;
    onMenu(thread.stableId, () => {
      if (row.current && rowOwner())
        AccessibilityInfo.sendAccessibilityEvent(row.current, 'focus');
    });
  }, [active, managed, onMenu, rowOwner, thread.stableId]);
  const pinThread = useCallback(() => {
    if (rowOwner()) onAction(thread.stableId, 'pin');
  }, [onAction, rowOwner, thread.stableId]);
  const toggleUnread = useCallback(() => {
    if (rowOwner()) onAction(thread.stableId, 'unread');
  }, [onAction, rowOwner, thread.stableId]);
  const swipeActions = { pin: pinThread, unread: toggleUnread, more: openMenu };
  const v6Theme = isV6Scheme(palette.scheme);
  const xunTheme = isXunScheme(palette.scheme);
  const badgeText = v6Theme ? '#092f32' : palette.surface;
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
  const combinedPreviewActions = mentionAction && announcementAction;
  const openTarget = useCallback(
    (target: 'open' | 'mention' | 'announcement') => {
      if (!active || !rowOwner()) return;
      if (revealed) onReveal(null);
      else onAction(thread.stableId, target);
    },
    [active, onAction, onReveal, revealed, rowOwner, thread.stableId],
  );
  const openThread = useCallback(() => openTarget('open'), [openTarget]);
  const openMention = useCallback(
    (event?: GestureResponderEvent) => {
      event?.stopPropagation();
      openTarget('mention');
    },
    [openTarget],
  );
  const openAnnouncement = useCallback(
    (event?: GestureResponderEvent) => {
      event?.stopPropagation();
      openTarget('announcement');
    },
    [openTarget],
  );
  const { width, fontScale } = useWindowDimensions();
  const inlineUnreadBadge = xunTheme && fontScale >= unreadBadgeInlineFontScale;
  const actionWidth = Math.min(76, Math.max(58, Math.floor(width * 0.2)));
  const revealWidth = actionWidth * conversationSwipeActions.length;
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
  const previousThreadId = useRef(thread.stableId);
  const revealScope = useMemo(
    () => ({
      listScope,
      gestureEnabled,
      settledOffset,
      threadId: thread.stableId,
    }),
    [gestureEnabled, listScope, settledOffset, thread.stableId],
  );
  const isCurrentReveal = useCurrentScope(revealScope);
  const reportReveal = useCallback(
    (next: boolean) => {
      if (gestureEnabled && isCurrentReveal())
        onReveal(next ? thread.stableId : null);
    },
    [gestureEnabled, isCurrentReveal, onReveal, thread.stableId],
  );
  const snap = useCallback(
    (offset: number, releaseVelocity = 0) => {
      'worklet';
      targetOffset.value = offset;
      const remaining = offset - translateX.value;
      // Start at the finger's speed toward the destination and ease to rest.
      const curveStart =
        remaining * releaseVelocity > 0
          ? Math.min(
              1,
              (releaseVelocity / remaining) *
                (swipeSettleDuration / 1000) *
                swipeSettleCurveStart,
            )
          : 0;
      translateX.value =
        instantSnap || remaining === 0
          ? offset
          : withTiming(offset, {
              duration: swipeSettleDuration,
              easing: Easing.bezier(swipeSettleCurveStart, curveStart, 0.58, 1),
            });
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
  useAnimatedReaction(
    () => swipeOwner.value === thread.stableId,
    ownsSwipe => {
      // React can batch two native completions into one selected row change.
      // The losing row may keep the same props, so clear its preview here.
      if (!ownsSwipe && drag.value === null && targetOffset.value < 0) snap(0);
    },
  );
  // A recycled cell can still have a drag or animation from its previous row.
  useLayoutEffect(() => {
    const recycled = previousThreadId.current !== thread.stableId;
    previousThreadId.current = thread.stableId;
    scheduleOnUI(() => {
      'worklet';
      if (recycled) {
        cancelAnimation(translateX);
        targetOffset.value = settledOffset;
        translateX.value = settledOffset;
      } else if (
        drag.value ||
        targetOffset.value !== settledOffset ||
        instantSnap
      ) {
        snap(settledOffset);
      }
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
    thread.stableId,
    translateX,
  ]);
  const followTouch = (offset: number, dx: number) => {
    'worklet';
    const distance = Math.abs(dx);
    // Start from zero at the recognition threshold, then join the finger's
    // position over the next few points without a jump at activation.
    const travel = Math.min(
      distance,
      Math.max(0, distance - swipeStartDistance) * 1.5,
    );
    translateX.value = Math.max(
      -revealWidth,
      Math.min(0, offset + Math.sign(dx) * travel),
    );
  };
  const rowSwipe = usePanGesture({
    testID: `conversation-swipe-${thread.stableId}`,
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
        activationPoint.value = { x: touch.absoluteX, y: touch.absoluteY };
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: event => {
      'worklet';
      const point = activationPoint.value;
      const start = touchStart.value;
      if (
        !point ||
        !start ||
        touchGeneration.value !== listTouches.value.generation
      )
        return;
      cancelAnimation(translateX);
      const offset = translateX.value;
      const dx = point.x - start.x;
      drag.value = {
        handlerTag: event.handlerTag,
        offset,
        dx,
        dy: point.y - start.y,
      };
      followTouch(offset, dx);
    },
    onUpdate: event => {
      'worklet';
      const current = drag.value;
      const start = touchStart.value;
      if (
        !current ||
        !start ||
        event.numberOfPointers !== 1 ||
        touchGeneration.value !== listTouches.value.generation
      )
        return;
      const dx = event.absoluteX - start.x;
      const dy = event.absoluteY - start.y;
      drag.value = { ...current, dx, dy };
      followTouch(current.offset, dx);
    },
    onDeactivate: event => {
      'worklet';
      const current = drag.value;
      if (!current) return;
      const distance = revealed ? current.dx : -current.dx;
      const speed = revealed ? event.velocityX : -event.velocityX;
      const commit =
        !event.canceled &&
        touchGeneration.value === listTouches.value.generation &&
        distance >= Math.abs(current.dy) * swipeAxisRatio &&
        (distance >= swipeCommitDistance ||
          (distance >= swipeFlingDistance && speed >= swipeFlingSpeed));
      // Begin the committed motion before JS updates the selected row.
      // The layout effect still reconciles recycled or covered rows.
      if (commit) swipeOwner.value = revealed ? null : thread.stableId;
      snap(
        commit ? (revealed ? 0 : -revealWidth) : settledOffset,
        event.canceled ? 0 : event.velocityX,
      );
      if (commit) scheduleOnRN(reportReveal, !revealed);
    },
    onFinalize: clearSwipe,
  });
  const rowSwipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const visibleActionWidth = useDerivedValue(() =>
    Math.max(
      0,
      Math.min(
        actionWidth,
        -translateX.value / conversationSwipeActions.length,
      ),
    ),
  );
  const isUnread = thread.unread > 0 || thread.manualUnread === true;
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
      {relativeTimeText(thread.timestamp)}
    </Text>
  );
  const unreadBadge = isUnread ? (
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
            ? '#ff484f'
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
  ) : null;
  // Reset native Pressability responders when the recycler assigns a new thread.
  // A press started on the old thread must never run the new thread's callback.
  return (
    <View style={[s.swipeViewport, managed && { borderRadius: rowRadius }]}>
      {managed ? (
        <View
          key={thread.stableId}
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
                : conversationActionLabel(
                    { ...thread, unreadCount: thread.unread },
                    action,
                    language,
                  );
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
              <View
                testID={`conversation-preview-${thread.stableId}`}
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
                    testID={`conversation-mention-${thread.stableId}`}
                    disabled={!active}
                    onPress={openMention}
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
                    testID={`conversation-announcement-${thread.stableId}`}
                    onPress={openAnnouncement}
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
                      testID={`conversation-mention-${thread.stableId}`}
                      style={[s.mention, { color: palette.text }]}
                    >
                      {mentionLabel}
                      {' · '}
                    </Text>
                  ) : null}
                  {thread.preview}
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

const ThreadSwipeRow = React.memo(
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
    previous.language === next.language &&
    previous.renderUserAvatar === next.renderUserAvatar &&
    previous.onReveal === next.onReveal &&
    previous.onMenu === next.onMenu &&
    previous.onAction === next.onAction &&
    previous.uiPreferences === next.uiPreferences,
);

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
  secondFloorProgress,
  secondFloorViewport,
  onSecondFloorPreviewChange,
  onOpenTask,
  onOpenWorkspace,
  onOpenAgentParticipant,
  groupJoinTasks,
  uiPreferences,
}: {
  token?: string;
  active?: boolean;
  palette: ThemeColors;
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
  onOpenMessageActions: (
    anchorTop?: number,
    pullHintVisible?: boolean,
    restoreFocus?: () => void,
  ) => void;
  messageActionsOpen?: boolean;
  onOpenSearch: () => void;
  onSelectMessageTab: (tab: MessageTab) => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onAcceptFriendRequest: (id: string) => Promise<void>;
  onRejectFriendRequest: (id: string) => Promise<void>;
  onOpenSecondFloor?: () => void;
  secondFloorProgress?: SharedValue<number>;
  secondFloorViewport?: { width: number; height: number };
  onSecondFloorPreviewChange?: (preview: SecondFloorPullPreview | null) => void;
  onOpenTask?: (task: AITaskDTO) => void;
  onOpenWorkspace?: (workspace: AgentWorkspace) => void;
  onOpenAgentParticipant?: (
    workspace: AgentWorkspace,
    step: AgentWorkspace['steps'][number],
  ) => void;
  groupJoinTasks?: GroupJoinTasks;
  uiPreferences?: UIPreferences;
}) {
  const assist = useAIAssist();
  const v6Theme = isV6Scheme(palette.scheme);
  const xunTheme = isXunScheme(palette.scheme);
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
  const swipeOwner = useSharedValue<string | null>(null);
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
  const menuFocus = useRef<(() => void) | null>(null);
  const running = useRef<object | null>(null);
  const scope = useMemo(
    () => ({ token, active, selectedMessageTab }),
    [token, active, selectedMessageTab],
  );
  const isCurrent = useCurrentScope(scope);
  const visibleThreads = useMemo(
    () =>
      threads.filter(
        thread =>
          thread.agentId !== 'media-retrieval' &&
          !thread.hidden &&
          !isDisbandedGroupThread(thread),
      ),
    [threads],
  );
  const managementEnabled = Boolean(onManageConversation);
  const mentionEnabled = Boolean(onOpenUnreadMention);
  const announcementEnabled = Boolean(onOpenGroupAnnouncement);
  const rows = useMemo(() => {
    const identities = new Map(
      agents.map(agent => [agent.key, agent.identity]),
    );
    const capabilities = {
      manage: managementEnabled,
      mention: mentionEnabled,
      announcement: announcementEnabled,
    };
    return visibleThreads.map(thread =>
      toThreadRowModel(
        thread,
        language,
        thread.agentId ? identities.get(thread.agentId) : null,
        capabilities,
      ),
    );
  }, [
    agents,
    announcementEnabled,
    language,
    managementEnabled,
    mentionEnabled,
    visibleThreads,
  ]);
  const getThread = useCallback(
    (id: string) => visibleThreads.find(thread => thread.id === id),
    [visibleThreads],
  );
  const menuThread =
    menuId &&
    rows.find(item => item.stableId === menuId)?.allowedActions.includes('more')
      ? getThread(menuId)
      : undefined;
  const closeMenu = () => {
    if (running.current) return;
    setActionError('');
    if (confirmation) setConfirmation(undefined);
    else setMenuId(undefined);
  };
  const openMenu = useCallback(
    (id: string, restoreFocus: () => void) => {
      if (!active || !isCurrent() || running.current) return;
      menuFocus.current = () => {
        if (isCurrent()) restoreFocus();
      };
      setRevealedThread(null);
      setConfirmation(undefined);
      setActionError('');
      setMenuId(id);
    },
    [active, isCurrent],
  );
  const runAction = useCallback(
    async (thread: ChatThread, action: ConversationAction) => {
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
    },
    [active, isCurrent, language, onManageConversation],
  );
  useEffect(() => {
    setRevealedThread(null);
    setMenuId(undefined);
    setConfirmation(undefined);
    setBusyThread(undefined);
    setActionError('');
    running.current = null;
    menuFocus.current = null;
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
  const newButton = useRef<View>(null);
  const scrollOffset = useSharedValue(0);
  const recyclerOffset = useSharedValue(0);
  const localProgress = useSharedValue(0);
  const progress = secondFloorProgress ?? localProgress;
  const scrollGesture = useNativeGesture();
  const onListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      recyclerOffset.value = event.nativeEvent.contentOffset.y;
    },
    [recyclerOffset],
  );
  const renderScroll = useCallback(
    (props: ScrollViewProps) => (
      <ThreadListScrollView
        {...props}
        gesture={scrollGesture}
        scrollOffset={scrollOffset}
        recyclerOffset={recyclerOffset}
      />
    ),
    [recyclerOffset, scrollGesture, scrollOffset],
  );
  const { pan, shifted, cue, pullStatus, openFromControl } =
    useSecondFloorEntranceGesture({
      active,
      enabled: entranceEnabled,
      scope,
      direction: entranceDirection,
      distance: entranceDistance,
      duration: pullGesture.animationMs,
      extent: Math.max(
        1,
        horizontalPull
          ? secondFloorViewport?.width || width
          : secondFloorViewport?.height || height,
      ),
      reduceMotion,
      progress,
      scrollOffset,
      recyclerOffset,
      scrollGesture,
      touchObserver,
      onOpen: onOpenSecondFloor,
      onPreview: onSecondFloorPreviewChange,
    });
  const pageGesture = useSimultaneousGestures(touchObserver, pan);
  const unread = visibleThreads.reduce(
    (total, thread) => total + thread.unreadCount,
    0,
  );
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
  const busy = Boolean(busyThread);
  const dispatch = useThreadActions({
    rows,
    getThread,
    active,
    isCurrent,
    onReveal: setRevealedThread,
    onOpenThread,
    onOpenUnreadMention,
    onOpenGroupAnnouncement,
    onManage: runAction,
  });
  const renderThread = useCallback<ListRenderItem<ThreadRowModel>>(
    ({ item }) => (
      <ThreadSwipeRow
        active={active}
        reduceMotion={reduceMotion}
        managed={item.allowedActions.includes('more')}
        revealed={revealedThread === item.stableId}
        busy={busy}
        listScope={scope}
        listTouches={listTouches}
        swipeOwner={swipeOwner}
        touchObserver={touchObserver}
        thread={item}
        palette={colors}
        language={language}
        renderUserAvatar={renderUserAvatar}
        onReveal={setRevealedThread}
        onMenu={openMenu}
        onAction={dispatch}
        uiPreferences={uiPreferences}
      />
    ),
    [
      active,
      busy,
      colors,
      dispatch,
      language,
      listTouches,
      openMenu,
      reduceMotion,
      renderUserAvatar,
      revealedThread,
      scope,
      swipeOwner,
      touchObserver,
      uiPreferences,
    ],
  );
  const renderSeparator = useCallback(
    () => <View style={{ height: messageRowGap }} />,
    [messageRowGap],
  );
  const noticeMode = selectedMessageTab === 'notice';
  const content = (
    <View
      testID="messages-pull-surface"
      style={[s.screen, { backgroundColor: pageBackground }]}
    >
      <Reanimated.View
        testID="messages-pull-translation"
        style={[s.screen, { backgroundColor: pageBackground }, shifted]}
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
                    {count > 0 ? (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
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
                          {count > 99 ? '99+' : count}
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
                    onOpenMessageActions(
                      y + buttonHeight - 6,
                      false,
                      restoreFocus,
                    );
                });
              }}
              style={[
                s.iconButton,
                centeredXunTopAction && s.xunTopAction,
                centeredXunTopAction && {
                  top:
                    (xunTopBarHeight + xunTopBarPaddingTop - newActionHeight) /
                    2,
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
          <FlashList
            // Visibility changes retain the native list and its scroll offset;
            // rows cancel their own gestures while this surface is inactive.
            key={`chat-list:${selectedMessageTab}`}
            renderScrollComponent={renderScroll}
            onScroll={onListScroll}
            onScrollBeginDrag={() => setRevealedThread(null)}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            data={rows}
            keyExtractor={threadKey}
            maintainVisibleContentPosition={threadListContentPosition}
            contentContainerStyle={xunTheme ? s.xunList : s.list}
            ItemSeparatorComponent={messageRowGap ? renderSeparator : undefined}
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
            renderItem={renderThread}
          />
        ) : selectedMessageTab === 'tasks' && taskInboxVisible ? (
          <AITaskInbox
            token={token}
            active={active}
            palette={colors}
            language={language}
            agents={agents}
            onRefreshTaskNotices={groupJoinTasks?.onRefresh}
            tasksHeader={
              hasGroupJoinTaskNotices(groupJoinTasks) ? (
                <GroupJoinTaskNotices
                  palette={colors}
                  language={language}
                  fontSize={uiFontSize(uiPreferences, 14)}
                  tasks={groupJoinTasks}
                />
              ) : undefined
            }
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
          <Reanimated.View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              s.pullCue,
              horizontalPull && s.pullCueLeft,
              { backgroundColor: colors.surface },
              cue,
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
          </Reanimated.View>
        ) : null}
      </Reanimated.View>
      {active && menuThread ? (
        <ConversationActionsSheet
          thread={menuThread}
          confirmation={confirmation}
          busy={busyThread === menuThread.id}
          error={actionError}
          language={language}
          palette={colors}
          reduceMotion={reduceMotion}
          onClose={closeMenu}
          onDismiss={menuFocus.current ?? undefined}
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
  return <GestureDetector gesture={pageGesture}>{content}</GestureDetector>;
}
const ThreadListScrollView = React.forwardRef<
  ScrollView,
  ScrollViewProps & {
    gesture: NativeGesture;
    scrollOffset: SharedValue<number>;
    recyclerOffset: SharedValue<number>;
  }
>(function ThreadListNativeScrollView(
  { gesture, scrollOffset, recyclerOffset, ...props },
  ref,
) {
  const nativeScroll = useAnimatedRef<ScrollView>();
  // FlashList consumes native scroll events for its recycler. Observe the same
  // view directly so the second-floor pan reads the offset on the UI thread.
  useScrollOffset(nativeScroll, scrollOffset);
  useImperativeHandle(ref, () => nativeScroll.current!, [nativeScroll]);
  useLayoutEffect(() => {
    scrollOffset.value = 0;
    recyclerOffset.value = 0;
  }, [recyclerOffset, scrollOffset]);
  return (
    <GestureDetector gesture={gesture}>
      <ScrollView
        {...props}
        ref={nativeScroll}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
      />
    </GestureDetector>
  );
});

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
  xunTopBar: {
    height: xunTopBarHeight,
    paddingTop: xunTopBarPaddingTop,
    paddingBottom: 0,
  },
  xunTopAction: {
    position: 'absolute',
    right: 17,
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
  list: { paddingHorizontal: 4, paddingBottom: 90 },
  xunList: { paddingHorizontal: 0, paddingBottom: 90 },
  swipeViewport: { overflow: 'hidden' },
  swipeActions: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  swipeActionSlot: { flex: 1 },
  swipeAction: {
    flex: 1,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  swipeActionContent: { alignItems: 'center', gap: 4, alignSelf: 'stretch' },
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
