import { hashKey, useQuery, type QueryKey } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { mobileQueryClient } from './mobileQueryClient';
import { isTaskRealtimeQuery } from './taskQueryEvents';
import { useTaskRealtimeAvailable } from './realtimeQueryTransport';

type PollingOptions = {
  queryKey: QueryKey;
  enabled: boolean;
  intervalMs: number | false | (() => number | false);
  initialDelayMs?: number;
  run: (signal: AbortSignal) => void | Promise<void>;
};

/** Use Query's timer for reads whose existing result handling belongs to the caller. */
export function useMobilePolling({
  queryKey,
  enabled,
  intervalMs,
  initialDelayMs = 0,
  run,
}: PollingOptions) {
  const observerId = useId();
  const taskRealtimeAvailable = useTaskRealtimeAvailable();
  // Another observer may use the same resource but needs to apply its own result.
  const key = [...queryKey, 'poller', observerId];
  const hash = hashKey(key);
  const savedKey = useRef({ hash, key });
  if (savedKey.current.hash !== hash) savedKey.current = { hash, key };
  const stableKey = savedKey.current.key;
  const activation = useMemo(
    () => ({ enabled, initialDelayMs, key: stableKey }),
    [enabled, initialDelayMs, stableKey],
  );
  const current = useRef(activation);
  current.current = activation;
  const runRef = useRef(run);
  runRef.current = run;
  const [armed, setArmed] = useState<typeof activation>();

  const { refetch } = useQuery(
    {
      queryKey: stableKey,
      enabled: enabled && (!initialDelayMs || armed === activation),
      queryFn: async ({ signal }) => {
        if (!signal.aborted && current.current === activation && enabled) {
          await runRef.current(signal);
        }
        return true;
      },
      refetchInterval: () => {
        const interval =
          typeof intervalMs === 'function' ? intervalMs() : intervalMs;
        return interval === 3000 &&
          taskRealtimeAvailable &&
          isTaskRealtimeQuery(queryKey)
          ? 30_000
          : interval;
      },
    },
    mobileQueryClient,
  );

  const cancel = useCallback(() => {
    mobileQueryClient.cancelQueries({ queryKey: stableKey, exact: true });
  }, [stableKey]);

  useEffect(() => {
    if (!activation.enabled) return;
    const timeout = activation.initialDelayMs
      ? setTimeout(() => setArmed(activation), activation.initialDelayMs)
      : undefined;
    return () => {
      if (timeout !== undefined) clearTimeout(timeout);
      cancel();
    };
  }, [activation, cancel]);

  const refresh = useCallback(
    async ({ cancelInFlight = false } = {}) => {
      if (!activation.enabled || current.current !== activation) return;
      if (cancelInFlight) {
        await mobileQueryClient.cancelQueries({
          queryKey: stableKey,
          exact: true,
        });
      }
      if (current.current === activation)
        await refetch({ cancelRefetch: false });
    },
    [activation, refetch, stableKey],
  );

  return { refresh, cancel };
}
