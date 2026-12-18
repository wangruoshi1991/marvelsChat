import { useCallback, useRef } from 'react';
import {
  AccessibilityInfo,
  type GestureResponderEvent,
  type View,
} from 'react-native';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import type { ThreadListViewProps } from './ThreadListView';
import type { ThreadRowSwipeProps } from './useThreadRowSwipe';

export type ThreadRowPressProps = Pick<
  ThreadListViewProps,
  'onMenu' | 'onAction'
>;

export function useThreadRowPress({
  active,
  managed,
  revealed,
  thread,
  onReveal,
  onMenu,
  onAction,
}: ThreadRowSwipeProps & ThreadRowPressProps) {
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

  return {
    row,
    openMenu,
    swipeActions,
    openThread,
    openMention,
    openAnnouncement,
  };
}
