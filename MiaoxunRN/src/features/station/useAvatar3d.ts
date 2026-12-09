import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../shared/query/useMobilePolling';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Avatar3DBootstrapDTO } from '../../models/api';
import { apiClient, MiaoxunApiError } from '../../services/apiClient';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  avatar3dPollingDelayMs,
  shouldPollAvatar3dJob,
} from './avatar3dWorkflow';

export type Avatar3DLoadState = 'loading' | 'ready' | 'unavailable' | 'error';

export function useAvatar3d(token: string, pollingEnabled = true) {
  const [result, setResult] = useState<{
    owner: string;
    bootstrap: Avatar3DBootstrapDTO | null;
    status: Avatar3DLoadState;
    errorMessage?: string;
  } | null>(null);
  const current = result?.owner === token ? result : null;
  const bootstrap = current?.bootstrap ?? null;
  const status = current?.status ?? (token ? 'loading' : 'unavailable');
  const errorMessage = current?.errorMessage ?? '';
  const isCurrentSession = useCurrentScope(token);
  const isCurrentPolling = useCurrentScope(pollingEnabled);
  const generation = useRef(0);

  const load = useCallback(
    async (ownsPoll?: () => boolean, signal?: AbortSignal) => {
      if (!isCurrentSession() || !token || ownsPoll?.() === false) return null;
      const request = ++generation.current;
      const ownsResult = () =>
        isCurrentSession() &&
        ownsPoll?.() !== false &&
        generation.current === request;
      setResult(previous =>
        previous?.owner === token && previous.status === 'ready'
          ? previous
          : { owner: token, bootstrap: null, status: 'loading' },
      );
      try {
        const next = await (signal
          ? apiClient.avatar3dBootstrap(token, signal)
          : apiClient.avatar3dBootstrap(token));
        if (!ownsResult()) return null;
        setResult({ owner: token, bootstrap: next, status: 'ready' });
        return next;
      } catch (error) {
        if (!ownsResult()) return null;
        if (error instanceof MiaoxunApiError && error.status === 404) {
          setResult({ owner: token, bootstrap: null, status: 'unavailable' });
          return null;
        }
        setResult({
          owner: token,
          bootstrap: null,
          status: 'error',
          errorMessage:
            error instanceof Error ? error.message : '3D形象加载失败',
        });
        return null;
      }
    },
    [isCurrentSession, token],
  );
  const refresh = useCallback(() => load(), [load]);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const activeJobId = bootstrap?.activeJob?.id;
  const activeJobStatus = bootstrap?.activeJob?.status;

  const queryScope = useMemo(createMobileQueryScope, [token]);
  useMobilePolling({
    queryKey: ['avatar-3d-bootstrap', queryScope, activeJobId, activeJobStatus],
    enabled: Boolean(
      pollingEnabled &&
        activeJobId &&
        activeJobStatus &&
        shouldPollAvatar3dJob(activeJobStatus),
    ),
    initialDelayMs: activeJobStatus
      ? avatar3dPollingDelayMs(activeJobStatus)
      : 0,
    intervalMs: () =>
      activeJobStatus ? avatar3dPollingDelayMs(activeJobStatus) : false,
    run: async signal => {
      await load(() => !signal.aborted && isCurrentPolling(), signal);
    },
  });

  return { bootstrap, errorMessage, refresh, status };
}
