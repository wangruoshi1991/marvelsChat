import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { appErrorText } from '../../../shared/i18n';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import type { ChatThread } from '../../session';
import type { ConversationAction } from '../ConversationActionsSheet';
import type { ThreadListScreenProps } from './threadListTypes';
import { useThreadListRows } from './useThreadListRows';
import { useThreadActions } from './useThreadActions';

export function useThreadListState({
  token = '',
  active = true,
  selectedMessageTab,
  threadList,
  agents,
  language,
  onManageConversation,
  onOpenThread,
  onOpenUnreadMention,
  onOpenGroupAnnouncement,
}: ThreadListScreenProps) {
  const [revealedThread, setRevealedThread] = useState<string | null>(null);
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
  // Keep the list mounted across navigation, but retire it on account changes.
  const account = useMemo(() => ({ threadList, token }), [threadList, token]);
  const isCurrentAccount = useCurrentScope(account);
  const { revision, rows, unread } = useThreadListRows(
    threadList,
    agents,
    language,
    {
      manage: Boolean(onManageConversation),
      mention: Boolean(onOpenUnreadMention),
      announcement: Boolean(onOpenGroupAnnouncement),
    },
  );
  const menuThread = menuId
    ? rows.find(
        item =>
          item.stableId === menuId && item.allowedActions.includes('more'),
      )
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
  const revealedThreadVisible = rows.some(
    thread => thread.stableId === revealedThread,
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

  const busy = Boolean(busyThread);
  const dispatch = useThreadActions({
    rows,
    threadList,
    active,
    isCurrent,
    onReveal: setRevealedThread,
    onOpenThread,
    onOpenUnreadMention,
    onOpenGroupAnnouncement,
    onManage: runAction,
  });

  return {
    active,
    token,
    scope,
    isCurrentAccount,
    revision,
    rows,
    unread,
    busy,
    revealedThread,
    setRevealedThread,
    openMenu,
    dispatch,
    sheet: menuThread
      ? {
          thread: menuThread,
          confirmation,
          busy: busyThread === menuThread.stableId,
          error: actionError,
          onClose: closeMenu,
          onDismiss: menuFocus.current ?? undefined,
          onAction: (action: ConversationAction) => {
            if (action === 'hide' || action === 'clear') {
              setActionError('');
              setConfirmation(action);
            } else dispatch(menuThread.stableId, action);
          },
          onConfirm: () => {
            if (confirmation) dispatch(menuThread.stableId, confirmation);
          },
        }
      : null,
  };
}

export type ThreadListState = ReturnType<typeof useThreadListState>;
