import { useCallback, useLayoutEffect, useRef } from 'react';
import { AppState } from 'react-native';

const typingIdleMs = 3500;
const typingRefreshMs = 2500;

export function useChatTyping(
  scope: string,
  report: ((active: boolean) => void) | undefined,
) {
  const active = useRef<
    | {
        report: (value: boolean) => void;
        lastSent: number;
      }
    | undefined
  >(undefined);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const stopTyping = useCallback(() => {
    clearTimeout(idleTimer.current);
    idleTimer.current = undefined;
    const current = active.current;
    active.current = undefined;
    current?.report(false);
  }, []);

  const enabled = Boolean(report);
  useLayoutEffect(() => {
    if (!enabled) return undefined;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') stopTyping();
    });
    return () => {
      subscription.remove();
      stopTyping();
    };
  }, [enabled, scope, stopTyping]);

  const editTyping = (hasText: boolean) => {
    if (
      !report ||
      (AppState.currentState && AppState.currentState !== 'active')
    )
      return;
    if (!hasText) {
      stopTyping();
      return;
    }

    const now = Date.now();
    if (!active.current || now - active.current.lastSent >= typingRefreshMs) {
      active.current = { report, lastSent: now };
      report(true);
    }
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, typingIdleMs);
  };

  return { editTyping, stopTyping };
}
