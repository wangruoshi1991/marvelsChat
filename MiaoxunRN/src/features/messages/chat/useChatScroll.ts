import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import type { WorkspaceContribution } from '../../../models/agentWorkspace';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import type { ChatThread } from '../../session';
import type { ChatTimelineItem } from '../chatTimeline';
import { useChatFollow } from '../useChatFollow';
import { useChatHistoryAnchor } from '../useChatHistoryAnchor';
import { useContributionFocus } from '../useContributionFocus';
import type { useChatHistory } from './useChatHistory';

type ScrollOptions = {
  token?: string;
  currentUserId: string;
  thread: ChatThread;
  timeline: readonly ChatTimelineItem[];
  historyScope: string;
  searchWindow: ReturnType<typeof useChatHistory>['searchWindow'];
  historyTarget?: { revision: number };
  historyIndex: number;
  onLoadHistory?: Parameters<typeof useChatHistory>[2];
  mentionMessageKey?: string;
  openUnreadMention: boolean;
  isChatInteractionBlocked: boolean;
  isThreadSettingsOpen: boolean;
  workspaceContribution?: WorkspaceContribution;
  contributionAgentId?: string;
  butlerTimelineLoading: boolean;
  contributionHistoryLoaded: boolean;
};

export function useChatScroll({
  token,
  currentUserId,
  thread,
  timeline,
  historyScope,
  searchWindow,
  historyTarget,
  historyIndex,
  onLoadHistory,
  mentionMessageKey,
  openUnreadMention,
  isChatInteractionBlocked,
  isThreadSettingsOpen,
  workspaceContribution,
  contributionAgentId,
  butlerTimelineLoading,
  contributionHistoryLoaded,
}: ScrollOptions) {
  const interactionBlockedRef = useRef(isChatInteractionBlocked);
  interactionBlockedRef.current = isChatInteractionBlocked;
  const listRef = useRef<FlatList<ChatTimelineItem>>(null);
  const listScope = `${historyScope}:${searchWindow?.revision ?? 'live'}`;
  const latestPlacement = useMemo(() => ({ listScope }), [listScope]);
  const [placedLatest, setPlacedLatest] = useState<typeof latestPlacement>();
  const lastTimelineKey = useRef(timeline.at(-1)?.key);
  lastTimelineKey.current = timeline.at(-1)?.key;
  const measuredLatest = useRef<{
    placement: typeof latestPlacement;
    key: string;
    bottom: number;
  } | null>(null);
  const trackInitialLatest =
    contributionAgentId === 'miaoxun-butler' ||
    (!thread.agentId && (thread.kind === 'direct' || thread.kind === 'group'));
  const awaitingInitialContent =
    trackInitialLatest &&
    placedLatest !== latestPlacement &&
    !searchWindow &&
    !historyTarget &&
    !workspaceContribution &&
    !openUnreadMention;
  const hideInitialTimeline = awaitingInitialContent && timeline.length > 0;
  const showButlerTimelineLoading =
    butlerTimelineLoading ||
    (contributionAgentId === 'miaoxun-butler' && hideInitialTimeline);
  const initialTimelineHidden = useRef(hideInitialTimeline);
  initialTimelineHidden.current = hideInitialTimeline;
  const isCurrentLatestPlacement = useCurrentScope(latestPlacement);
  const historyAnchor = useChatHistoryAnchor(listScope, listRef);
  const positionedMention = useRef<string | undefined>(undefined);
  const {
    record: recordHistoryCell,
    showMeasuredCell,
    isRestoring: isRestoringHistoryAnchor,
  } = historyAnchor;
  const focusMeasuredMention = useCallback(() => {
    if (!mentionMessageKey || positionedMention.current === listScope) return;
    if (showMeasuredCell(mentionMessageKey))
      positionedMention.current = listScope;
  }, [listScope, mentionMessageKey, showMeasuredCell]);
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const captureHistoryAnchor = () =>
    historyAnchor.capture(timelineRef.current.map(item => item.key));
  const liveScrollIntent = useRef<string | null>(null);
  const {
    onScroll: onChatScroll,
    onScrollBeginDrag: onChatScrollBeginDrag,
    onScrollEndDrag: onChatScrollEndDrag,
    prepareLayoutChange,
    followLayout,
    measureContent,
    bottomOffset,
    shouldFollow,
    follow,
    pauseFollowing,
  } = useChatFollow(
    `${historyScope}:${workspaceContribution?.step.id || ''}:${
      searchWindow?.revision || ''
    }`,
    Boolean(workspaceContribution || searchWindow),
  );
  const [nearLatest, setNearLatest] = useState(true);
  const userPulledForHistory = useRef(false);
  const { focus: focusContribution, onScrollToIndexFailed } =
    useContributionFocus({
      scope: `${token}:${currentUserId}:${thread.id}:${
        workspaceContribution?.workspace.id || ''
      }:${workspaceContribution?.step.id || ''}:${
        historyTarget?.revision || ''
      }:${searchWindow ? 'search' : 'live'}`,
      index: historyTarget
        ? historyIndex
        : workspaceContribution
        ? timeline.findIndex(
            item =>
              item.kind === 'contribution' &&
              item.contribution.step.id === workspaceContribution.step.id,
          )
        : -1,
      listRef,
      animated: !historyTarget,
      blocked:
        isChatInteractionBlocked ||
        isThreadSettingsOpen ||
        mentionMessageKey !== undefined,
    });

  const bottomScrollFrame = useRef<number | null>(null);
  const initialRevealFrame = useRef<number | null>(null);
  const animateBottomScroll = useRef(false);
  const hasMeasuredLatest = useCallback(() => {
    const cell = measuredLatest.current;
    return (
      cell?.placement === latestPlacement &&
      cell.key === lastTimelineKey.current &&
      bottomOffset(cell.bottom) !== null
    );
  }, [bottomOffset, latestPlacement]);
  const revealInitialTimeline = useCallback(() => {
    if (
      !isCurrentLatestPlacement() ||
      !initialTimelineHidden.current ||
      !hasMeasuredLatest()
    )
      return;
    if (initialRevealFrame.current !== null)
      cancelAnimationFrame(initialRevealFrame.current);
    initialRevealFrame.current = null;
    setPlacedLatest(latestPlacement);
  }, [hasMeasuredLatest, isCurrentLatestPlacement, latestPlacement]);
  useLayoutEffect(
    () => () => {
      if (bottomScrollFrame.current !== null)
        cancelAnimationFrame(bottomScrollFrame.current);
      if (initialRevealFrame.current !== null)
        cancelAnimationFrame(initialRevealFrame.current);
      bottomScrollFrame.current = null;
      initialRevealFrame.current = null;
      animateBottomScroll.current = false;
    },
    [listScope],
  );
  const scrollToBottom = useCallback(
    (animated: boolean) => {
      animateBottomScroll.current ||= animated;
      if (bottomScrollFrame.current !== null) return;
      const frame = requestAnimationFrame(() => {
        if (bottomScrollFrame.current !== frame || !isCurrentLatestPlacement())
          return;
        const shouldAnimate = animateBottomScroll.current;
        bottomScrollFrame.current = null;
        animateBottomScroll.current = false;
        const positioning = initialTimelineHidden.current;
        if (
          isRestoringHistoryAnchor() ||
          (!positioning &&
            (interactionBlockedRef.current ||
              (!shouldFollow() && liveScrollIntent.current !== listScope)))
        ) {
          return;
        }
        const offset = bottomOffset();
        const list = listRef.current;
        if (offset === null || !list) return;
        list.scrollToOffset({
          animated: !positioning && shouldAnimate,
          offset,
        });
        if (!positioning || !hasMeasuredLatest()) return;
        if (offset <= 1) {
          revealInitialTimeline();
        } else {
          // An unchanged offset need not emit onScroll. Allow the native
          // command to apply before revealing at the measured position.
          if (initialRevealFrame.current !== null)
            cancelAnimationFrame(initialRevealFrame.current);
          initialRevealFrame.current = requestAnimationFrame(() => {
            if (!isCurrentLatestPlacement()) return;
            initialRevealFrame.current = requestAnimationFrame(() => {
              initialRevealFrame.current = null;
              if (bottomOffset() === offset) revealInitialTimeline();
            });
          });
        }
      });
      bottomScrollFrame.current = frame;
    },
    [
      bottomOffset,
      hasMeasuredLatest,
      isCurrentLatestPlacement,
      isRestoringHistoryAnchor,
      listScope,
      revealInitialTimeline,
      shouldFollow,
    ],
  );
  const recordVisibleHistoryCell = useCallback<typeof recordHistoryCell>(
    (key, event) => {
      if (!isCurrentLatestPlacement()) return;
      recordHistoryCell(key, event);
      if (key === mentionMessageKey) focusMeasuredMention();
      if (initialTimelineHidden.current && key === lastTimelineKey.current) {
        // FlatList reports a temporary content end while the last cell is
        // outside its virtualized render window.
        const { y, height } = event.nativeEvent.layout;
        measuredLatest.current = {
          placement: latestPlacement,
          key,
          bottom: y + height,
        };
        scrollToBottom(false);
      }
    },
    [
      focusMeasuredMention,
      isCurrentLatestPlacement,
      latestPlacement,
      mentionMessageKey,
      recordHistoryCell,
      scrollToBottom,
    ],
  );

  useEffect(() => {
    focusContribution();
  }, [focusContribution]);

  const previousScroll = useRef({
    scope: '',
    messages: 0,
    lastKey: '',
    waitingForInitialButlerTimeline: false,
  });
  useEffect(() => {
    const scope = listScope;
    const initial = previousScroll.current.scope !== scope;
    const lastKey = timeline.at(-1)?.key || '';
    const newMessages =
      !initial &&
      thread.messages.length > previousScroll.current.messages &&
      (!onLoadHistory || lastKey !== previousScroll.current.lastKey);
    const newTail =
      !initial &&
      lastKey !== previousScroll.current.lastKey &&
      Boolean(lastKey) &&
      (!previousScroll.current.lastKey ||
        timeline.some(item => item.key === previousScroll.current.lastKey));
    const waitingForInitialButlerTimeline = initial
      ? butlerTimelineLoading
      : previousScroll.current.waitingForInitialButlerTimeline;
    const initialButlerTimelineReady =
      waitingForInitialButlerTimeline &&
      !butlerTimelineLoading &&
      Boolean(lastKey);
    previousScroll.current = {
      scope,
      messages: thread.messages.length,
      lastKey,
      waitingForInitialButlerTimeline:
        waitingForInitialButlerTimeline && !initialButlerTimelineReady,
    };
    if (
      butlerTimelineLoading ||
      searchWindow ||
      (workspaceContribution && initial)
    )
      return;
    if (initialButlerTimelineReady && listRef.current && !historyTarget) {
      // Keep following through the first measurement of the populated list.
      liveScrollIntent.current = scope;
      scrollToBottom(false);
      return;
    }
    if (initial && onLoadHistory) liveScrollIntent.current = scope;
    if (!initial && ((!newMessages && !newTail) || !shouldFollow())) return;
    scrollToBottom(false);
    if (
      contributionAgentId === 'miaoxun-butler' ||
      (initial && trackInitialLatest)
    )
      return;
    const afterPaint = setTimeout(() => {
      scrollToBottom(false);
    }, 80);
    return () => clearTimeout(afterPaint);
  }, [
    scrollToBottom,
    butlerTimelineLoading,
    contributionAgentId,
    historyTarget,
    listScope,
    onLoadHistory,
    searchWindow,
    thread.messages.length,
    timeline,
    workspaceContribution,
    contributionHistoryLoaded,
    shouldFollow,
    trackInitialLatest,
  ]);

  const onTimelineScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
    repositionMessageMenu: () => void,
  ) => {
    if (!isCurrentLatestPlacement()) return;
    repositionMessageMenu();
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (initialTimelineHidden.current) {
      const bottom = bottomOffset();
      if (
        bottom !== null &&
        Math.abs(contentOffset.y - bottom) <= 1 &&
        Math.abs(
          contentOffset.y -
            Math.max(0, contentSize.height - layoutMeasurement.height),
        ) <= 1
      ) {
        onChatScroll(event);
        revealInitialTimeline();
      }
      return;
    }
    onChatScroll(event);
    if (!onLoadHistory) return;
    historyAnchor.observe(event);
    if (searchWindow) return;
    setNearLatest(
      contentSize.height - contentOffset.y - layoutMeasurement.height <= 120,
    );
  };
  const onTimelineDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onChatScrollBeginDrag(event);
    if (onLoadHistory) historyAnchor.observe(event);
    historyAnchor.cancel();
    liveScrollIntent.current = null;
    userPulledForHistory.current = true;
  };

  const positionTimeline = (following: boolean) => {
    if (mentionMessageKey) focusMeasuredMention();
    else if (workspaceContribution || historyTarget) focusContribution();
    else if (
      !searchWindow &&
      (following ||
        hideInitialTimeline ||
        liveScrollIntent.current === listScope)
    )
      scrollToBottom(false);
  };
  const onTimelineLayout = (height?: number) => {
    positionTimeline(followLayout(height));
  };
  const onTimelineContentSizeChange = (
    height: number,
    repositionMessageMenu: () => void,
  ) => {
    if (!isCurrentLatestPlacement()) return;
    // Layout of the empty/loading list does not describe
    // the content that is about to be positioned.
    if (!awaitingInitialContent || timeline.length) measureContent(height);
    repositionMessageMenu();
    if (onLoadHistory) historyAnchor.restore();
    positionTimeline(shouldFollow());
  };

  return {
    listRef,
    listScope,
    latestPlacement,
    placedLatest,
    trackInitialLatest,
    awaitingInitialContent,
    hideInitialTimeline,
    showButlerTimelineLoading,
    initialTimelineHidden,
    isCurrentLatestPlacement,
    historyAnchor,
    captureHistoryAnchor,
    liveScrollIntent,
    userPulledForHistory,
    nearLatest,
    setNearLatest,
    prepareLayoutChange,
    follow,
    pauseFollowing,
    scrollToBottom,
    recordVisibleHistoryCell,
    onScrollToIndexFailed,
    onTimelineScroll,
    onTimelineDrag,
    onChatScrollEndDrag,
    onTimelineLayout,
    onTimelineContentSizeChange,
  };
}
