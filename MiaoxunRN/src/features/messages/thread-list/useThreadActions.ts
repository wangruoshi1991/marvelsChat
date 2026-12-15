import { useCallback, useLayoutEffect, useRef } from 'react';
import type { ChatThread } from '../../session';
import type { ThreadRowModel } from './threadRowModel';

type ThreadAction = Exclude<ThreadRowModel['allowedActions'][number], 'more'>;
export type DispatchThreadAction = (id: string, action: ThreadAction) => void;

type ThreadActions = {
  rows: readonly ThreadRowModel[];
  getThread: (id: string) => ChatThread | undefined;
  active: boolean;
  isCurrent: () => boolean;
  onReveal: (id: string | null) => void;
  onOpenThread: (thread: ChatThread) => void;
  onOpenUnreadMention?: (thread: ChatThread) => void;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onManage: (thread: ChatThread, action: 'pin' | 'unread') => void;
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
      if (!row?.allowedActions.includes(action)) return;
      const thread = current.getThread(id);
      if (!thread) return;
      if (action === 'pin' || action === 'unread') {
        current.onManage(thread, action);
        return;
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
