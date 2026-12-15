import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useCurrentScope } from '../../../shared/useCurrentScope';

export type ReceiptScope = Readonly<{
  isSuspended: () => boolean;
  subscribe: (notify: () => void) => () => void;
  suspend: () => void;
  resume: () => void;
}>;

export function createReceiptScope(): ReceiptScope {
  let depth = 0;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  return {
    isSuspended: () => depth > 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    suspend() {
      depth += 1;
      if (depth === 1) notify();
    },
    resume() {
      if (depth === 0) return;
      depth -= 1;
      if (depth === 0) notify();
    },
  };
}

export function suspendReceipts(scope: ReceiptScope) {
  scope.suspend();
}

export function resumeReceipts(scope: ReceiptScope) {
  scope.resume();
}

export function useReceiptVisibility({
  scope,
  token,
  currentUserId,
  threadId,
  routeFocused,
  interactive,
  positioned,
}: {
  scope: ReceiptScope;
  token?: string | null;
  currentUserId?: string | null;
  threadId: string;
  routeFocused: boolean;
  interactive: boolean;
  positioned: boolean;
}) {
  const suspended = useSyncExternalStore(scope.subscribe, scope.isSuspended);
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active',
  );
  const foregroundNow = useRef(foreground);
  useEffect(() => {
    const update = (state: AppStateStatus) => {
      foregroundNow.current = state === 'active';
      setForeground(foregroundNow.current);
    };
    const listener = AppState.addEventListener('change', update);
    update(AppState.currentState);
    return () => listener.remove();
  }, []);

  const canRead = Boolean(
    foreground &&
      !suspended &&
      routeFocused &&
      interactive &&
      positioned &&
      token?.trim() &&
      currentUserId?.trim() &&
      threadId.trim(),
  );
  const owner = useMemo(
    () => ({ scope, token, currentUserId, threadId, canRead }),
    [scope, token, currentUserId, threadId, canRead],
  );
  const isCurrent = useCurrentScope(owner);
  // A native visibility event or an overlay may arrive before React commits.
  const canReadNow = useCallback(
    () =>
      canRead &&
      isCurrent() &&
      foregroundNow.current &&
      AppState.currentState === 'active' &&
      !scope.isSuspended(),
    [canRead, isCurrent, scope],
  );
  return { foreground, canRead, canReadNow };
}
