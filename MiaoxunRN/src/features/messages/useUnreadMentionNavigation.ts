import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  groupUnreadMentionApi,
  type GroupUnreadMentionState,
} from '../../services/api/groupUnreadMentionApi';
import { useCurrentScope } from '../../shared/useCurrentScope';

type Target = NonNullable<GroupUnreadMentionState['target']>;

type Status =
  | { kind: 'locating' | 'empty' | 'location-error' }
  | {
      kind: 'positioning' | 'reading' | 'read-error' | 'ready';
      target: Target;
    };

export function useUnreadMentionNavigation({
  historyScope,
  historyRevision,
  threadId,
  token,
  canLocate,
  isActive,
  canReadNow,
  targetIsVisible,
  isUnavailable,
  openTarget,
  markRead,
}: {
  historyScope: string;
  historyRevision: number;
  threadId: string;
  token?: string;
  canLocate: boolean;
  isActive: boolean;
  canReadNow?: () => boolean;
  targetIsVisible: (id: string) => boolean;
  isUnavailable: (id: string) => boolean;
  openTarget: (id: string, isAvailable: () => boolean) => Promise<boolean>;
  markRead?: (readThrough: number) => Promise<void>;
}) {
  const scope = useMemo(() => ({ historyScope, token }), [historyScope, token]);
  const isCurrent = useCurrentScope(scope);
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active',
  );
  useEffect(() => {
    if (!token) return;
    setForeground(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state === 'active');
    });
    return () => subscription.remove();
  }, [token]);
  const [snapshot, setSnapshot] = useState<{ scope: object; status: Status }>();
  const status = snapshot?.scope === scope ? snapshot.status : undefined;
  const pending = useRef<object | null>(null);
  const latest = useRef({ isUnavailable, openTarget, markRead });
  latest.current = { isUnavailable, openTarget, markRead };
  const update = useCallback(
    (next: Status) => {
      setSnapshot({ scope, status: next });
    },
    [scope],
  );

  const locate = useCallback(async () => {
    if (!token || !isCurrent() || pending.current === scope) return;
    if (!canLocate) {
      update({ kind: 'location-error' });
      return;
    }
    pending.current = scope;
    update({ kind: 'locating' });
    try {
      const result = await groupUnreadMentionApi.first(threadId, token);
      if (!isCurrent()) return;
      if (result.historyRevision !== historyRevision) {
        update({ kind: 'location-error' });
        return;
      }
      const { target } = result;
      if (!target) {
        update({ kind: 'empty' });
        return;
      }
      const isAvailable = () =>
        isCurrent() && !latest.current.isUnavailable(target.messageId);
      if (
        !isAvailable() ||
        !(await latest.current.openTarget(target.messageId, isAvailable))
      ) {
        if (isCurrent()) update({ kind: 'location-error' });
        return;
      }
      if (isCurrent()) update({ kind: 'positioning', target });
    } catch {
      if (isCurrent()) update({ kind: 'location-error' });
    } finally {
      if (pending.current === scope) pending.current = null;
    }
  }, [canLocate, historyRevision, isCurrent, scope, threadId, token, update]);

  useEffect(() => {
    locate();
  }, [locate]);

  const target = status && 'target' in status ? status.target : undefined;
  const visible = Boolean(target && targetIsVisible(target.messageId));
  const unavailable = Boolean(target && isUnavailable(target.messageId));
  const confirmRead = useCallback(async () => {
    const persist = latest.current.markRead;
    if (
      !token ||
      !isActive ||
      (canReadNow && !canReadNow()) ||
      !foreground ||
      AppState.currentState !== 'active' ||
      !target ||
      !visible ||
      unavailable ||
      !persist ||
      !isCurrent() ||
      pending.current === scope
    )
      return;
    pending.current = scope;
    update({ kind: 'reading', target });
    try {
      await persist(target.unreadSequence);
      if (isCurrent() && !latest.current.isUnavailable(target.messageId))
        update({ kind: 'ready', target });
    } catch {
      if (isCurrent() && !latest.current.isUnavailable(target.messageId))
        update({ kind: 'read-error', target });
    } finally {
      if (pending.current === scope) pending.current = null;
    }
  }, [
    canReadNow,
    foreground,
    isActive,
    isCurrent,
    scope,
    target,
    token,
    unavailable,
    update,
    visible,
  ]);

  useEffect(() => {
    if (status?.kind === 'positioning' && visible) confirmRead();
  }, [confirmRead, status, visible]);

  useEffect(() => {
    if (!foreground || !isActive || status?.kind !== 'positioning' || visible)
      return;
    const timer = setTimeout(() => {
      if (isCurrent()) update({ kind: 'location-error' });
    }, 8000);
    return () => clearTimeout(timer);
  }, [foreground, isActive, isCurrent, status, update, visible]);

  useEffect(() => {
    if (target && unavailable) update({ kind: 'location-error' });
  }, [target, unavailable, update]);

  return {
    status: status?.kind,
    canRetryRead: visible,
    locate,
    confirmRead,
  };
}
