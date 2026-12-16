import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import {
  threadListNative,
  type NativeThreadListEvent,
  type NativeThreadListRow,
  type NativeThreadListSnapshot,
} from '../../../services/native/threadList';
import { avatarPlateColor, isLightPalette } from '../../../shared/theme';
import { useOptionalTheme } from '../../../shared/theme/ThemeProvider';
import { semanticColors } from '../../../shared/theme/tokens';
import { relativeTimeText } from '../messageUtils';
import type { ThreadListViewProps } from './ThreadListView.tsx';
import type { ThreadRowModel } from './threadRowModel';

type ListCallbacks = Pick<
  ThreadListViewProps,
  'onAtTopChange' | 'onReveal' | 'onAction' | 'onMenu'
>;

// The RN cache key includes the serialized avatar configuration or Agent
// identity. The cell only needs to know when it changes.
function avatarRevision(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 131 + key.charCodeAt(i)) % 1000000007;
  }
  return String(hash);
}

function nativeRow(row: ThreadRowModel): NativeThreadListRow {
  const identity = row.identity;
  return {
    stableId: row.stableId,
    title: row.title,
    accessibilityTitle: row.accessibilityTitle,
    preview: row.preview,
    unread: row.unread,
    manualUnread: row.manualUnread,
    pinned: row.pinned,
    muted: row.muted,
    mention: row.mention,
    announcement: row.announcement,
    avatarKey: avatarRevision(row.avatarKey),
    avatarUrl: row.avatarUrl,
    avatarText: identity?.mark ?? (row.agentId ? '!' : row.avatarText),
    avatarColor:
      identity?.colors.background ?? avatarPlateColor(row.avatarText),
    avatarForeground: identity?.colors.foreground,
    timestamp: relativeTimeText(row.timestamp),
    allowedActions: row.allowedActions,
  };
}

// Each account connection owns its guards. A new snapshot can allow another
// navigation, but a read toggle remains pending across snapshot changes.
export function createThreadActionGuard() {
  const opened = new Set<string>();
  const pendingReads = new Set<string>();
  let openVersion = 0;
  let droppedOpens = 0;

  return {
    get droppedOpens() {
      return droppedOpens;
    },
    acceptOpen(id: string, version: number) {
      if (version !== openVersion) {
        openVersion = version;
        opened.clear();
      }
      if (opened.has(id)) {
        droppedOpens++;
        return false;
      }
      opened.add(id);
      return true;
    },
    async changeReadState(id: string, dispatch: ListCallbacks['onAction']) {
      if (pendingReads.has(id)) return;
      pendingReads.add(id);
      try {
        await dispatch(id, 'unread');
      } finally {
        pendingReads.delete(id);
      }
    },
  };
}

let nextInstance = 0;
type Connection = {
  instanceId: string;
  isCurrentAccount: () => boolean;
  guard: ReturnType<typeof createThreadActionGuard>;
  ready: boolean;
  requestId: number;
  firstHostVersion: number;
  snapshot: NativeThreadListSnapshot | null;
};

function receive(
  connection: Connection,
  callbacks: ListCallbacks,
  event: NativeThreadListEvent,
) {
  const { scope, version, requestId, action, id } = event;
  const { snapshot } = connection;
  // A host only sends scroll and swipe transitions once. A row refresh may
  // overtake those signals, but business actions require the exact snapshot.
  const gesture =
    action === 'atTop' ||
    action === 'awayFromTop' ||
    action === 'swipeOpened' ||
    action === 'swipeClosed';
  if (
    !connection.ready ||
    scope !== connection.instanceId ||
    !connection.isCurrentAccount() ||
    !snapshot ||
    !Number.isSafeInteger(version) ||
    version < connection.firstHostVersion ||
    version > snapshot.version ||
    (!gesture && version !== snapshot.version) ||
    !Number.isSafeInteger(requestId) ||
    requestId <= connection.requestId
  )
    return;
  connection.requestId = requestId;

  if (action === 'atTop' || action === 'awayFromTop') {
    callbacks.onAtTopChange(action === 'atTop');
    return;
  }
  if (action === 'swipeClosed') {
    callbacks.onReveal(null);
    return;
  }
  if (!snapshot.active || snapshot.busy) return;
  const row = snapshot.rows.find(item => item.stableId === id);
  if (!row) return;
  const allowed = row.allowedActions;
  switch (action) {
    case 'swipeOpened':
      if (allowed.includes('more')) callbacks.onReveal(id);
      break;
    case 'openThread':
      if (allowed.includes('open') && connection.guard.acceptOpen(id, version))
        callbacks.onAction(id, 'open');
      break;
    case 'openMention':
      if (allowed.includes('mention')) callbacks.onAction(id, 'mention');
      break;
    case 'openAnnouncement':
      if (allowed.includes('announcement'))
        callbacks.onAction(id, 'announcement');
      break;
    case 'pinThread':
      if (allowed.includes('pin')) callbacks.onAction(id, 'pin');
      break;
    case 'markRead':
    case 'markUnread': {
      const unread = row.unread > 0 || row.manualUnread;
      if (allowed.includes('unread') && unread === (action === 'markRead'))
        return connection.guard.changeReadState(id, callbacks.onAction);
      break;
    }
    case 'moreActions':
      if (!allowed.includes('more')) return;
      callbacks.onMenu(id, () => {
        if (connection.ready && connection.isCurrentAccount())
          threadListNative.focus(scope, id);
      });
      break;
  }
}

export function useThreadListBridge({
  isCurrentAccount,
  authToken,
  rows,
  active,
  busy,
  language,
  theme,
  reduceMotion,
  rowGap,
  cardRadius,
  onAtTopChange,
  onReveal,
  onAction,
  onMenu,
}: ThreadListViewProps) {
  // The legacy Xun palette stays light even when the user chooses dark mode.
  const appearance =
    useOptionalTheme()?.appearance ??
    (isLightPalette(theme) ? 'light' : 'dark');
  const connection = useMemo<Connection>(
    () => ({
      instanceId: `thread-list-${++nextInstance}`,
      isCurrentAccount,
      guard: createThreadActionGuard(),
      ready: false,
      requestId: -1,
      firstHostVersion: 0,
      snapshot: null,
    }),
    [isCurrentAccount],
  );
  const callbacks = useRef({ onAtTopChange, onReveal, onAction, onMenu });
  useLayoutEffect(() => {
    callbacks.current = { onAtTopChange, onReveal, onAction, onMenu };
  });

  useLayoutEffect(() => {
    callbacks.current.onAtTopChange(true);
    const unsubscribe = threadListNative.subscribe(event =>
      receive(connection, callbacks.current, event),
    );
    return () => {
      connection.ready = false;
      connection.snapshot = null;
      unsubscribe();
      threadListNative.reset(connection.instanceId);
    };
  }, [connection]);

  const summaries = useMemo(() => rows.map(nativeRow), [rows]);
  const hasAvatars = useMemo(
    () => summaries.some(row => row.avatarUrl),
    [summaries],
  );
  useLayoutEffect(() => {
    // Row selector revisions restart on changes to language and permissions.
    // Number every committed native snapshot independently, including busy state.
    connection.snapshot = {
      version: (connection.snapshot?.version ?? 0) + 1,
      authToken: hasAvatars && authToken ? authToken : undefined,
      rows: summaries,
      active,
      busy,
      language,
      theme: { scheme: theme.scheme, ...semanticColors[appearance] },
      reduceMotion,
      rowGap,
      cardRadius,
    };
    if (connection.ready)
      threadListNative.update(connection.instanceId, connection.snapshot);
  }, [
    connection,
    authToken,
    hasAvatars,
    summaries,
    active,
    busy,
    language,
    theme.scheme,
    appearance,
    reduceMotion,
    rowGap,
    cardRadius,
  ]);

  const onReady = useCallback(
    (instanceId: string) => {
      if (
        instanceId !== connection.instanceId ||
        !connection.snapshot ||
        !connection.isCurrentAccount()
      )
        return;
      if (connection.ready) {
        // Fabric may replace the host while the JS component stays mounted.
        // Fence off queued actions and accept the new host's request counter.
        connection.snapshot = {
          ...connection.snapshot,
          version: connection.snapshot.version + 1,
        };
        connection.requestId = -1;
        callbacks.current.onAtTopChange(true);
        callbacks.current.onReveal(null);
      }
      connection.firstHostVersion = connection.snapshot.version;
      connection.ready = true;
      threadListNative.update(instanceId, connection.snapshot);
    },
    [connection],
  );
  return { instanceId: connection.instanceId, onReady };
}
