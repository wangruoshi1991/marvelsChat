import { useCallback, useLayoutEffect, useRef } from 'react';
import type { ChatThread, ThreadListSource } from '../../session';
import type {
  ConversationAction,
  ConversationManagement,
} from '../ConversationActionsSheet';
import type { ThreadRowModel } from './threadRowModel';

type ThreadAction = 'open' | 'mention' | 'announcement' | ConversationAction;
export type DispatchThreadAction = (
  id: string,
  action: ThreadAction,
) => void | Promise<void>;

type ThreadActions = {
  rows: readonly ThreadRowModel[];
  threadList: ThreadListSource;
  active: boolean;
  isCurrent: () => boolean;
  onReveal: (id: string | null) => void;
  onOpenThread: (thread: ChatThread) => void;
  onOpenUnreadMention?: (thread: ChatThread) => void;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onManage: ConversationManagement;
};

export function useThreadActions({ isCurrent, ...actions }: ThreadActions) {
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });

  // A recycled row may finish a gesture after a sync or account switch.
  return useCallback<DispatchThreadAction>(
    (id, action) => {
      const current = latest.current;
      if (!isCurrent() || !current.active) return;
      const row = current.rows.find(item => item.stableId === id);
      const open =
        action === 'open' || action === 'mention' || action === 'announcement';
      if (!row?.allowedActions.includes(open ? action : 'more')) return;
      const thread = current.threadList
        .getSnapshot()
        .find(item => item.id === id);
      if (!thread) return;
      if (!open) {
        // Sync can change the query between rendering the button and dispatch.
        // A toggle must still mean what the displayed label promised.
        if (action === 'pin' && row.pinned !== thread.pinned) return;
        if (action === 'unread') {
          const displayed = row.unread > 0 || row.manualUnread;
          const currentUnread =
            thread.unreadCount > 0 || thread.manualUnread === true;
          if (displayed !== currentUnread) return;
        }
        return current.onManage(thread, action);
      }
      current.onReveal(null);
      if (action === 'mention') current.onOpenUnreadMention?.(thread);
      else if (action === 'announcement')
        current.onOpenGroupAnnouncement?.(thread);
      else current.onOpenThread(thread);
    },
    [isCurrent],
  );
}
