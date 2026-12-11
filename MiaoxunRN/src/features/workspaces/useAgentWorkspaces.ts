import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AgentWorkspace } from '../../models/agentWorkspace';
import { agentWorkspaceApi } from '../../services/api/agentWorkspaceApi';
import { MiaoxunApiError } from '../../services/api/http';
import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../shared/query/useMobilePolling';

export function useAgentWorkspaces({
  token,
  active,
}: {
  token: string;
  active: boolean;
}) {
  const [state, setState] = useState<{
    token: string;
    workspaces: AgentWorkspace[];
    error: string;
    loaded: boolean;
  }>({ token, workspaces: [], error: '', loaded: false });
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'inactive' &&
      AppState.currentState !== 'background',
  );
  const generation = useRef(0);
  const foregroundRef = useRef(foreground);
  const queryScope = useMemo(createMobileQueryScope, [token]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      foregroundRef.current = next === 'active';
      if (next !== 'active') generation.current += 1;
      setForeground(next === 'active');
    });
    return () => sub.remove();
  }, []);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const epoch = generation.current;
      const current = () =>
        !signal.aborted &&
        foregroundRef.current &&
        epoch === generation.current;
      if (!current()) return;
      try {
        const workspaces = await agentWorkspaceApi.list(token, signal);
        if (!current()) return;
        setState(old => ({
          token,
          workspaces: workspaces.map(w => {
            const previous =
              old.token === token
                ? old.workspaces.find(a => a.id === w.id)
                : null;
            return previous && previous.revision > w.revision ? previous : w;
          }),
          error: '',
          loaded: true,
        }));
      } catch (issue) {
        if (!current()) return;
        setState(old => ({
          token,
          workspaces:
            old.token === token &&
            !(
              issue instanceof MiaoxunApiError &&
              [401, 403].includes(issue.status || 0)
            )
              ? old.workspaces
              : [],
          error:
            issue instanceof Error ? issue.message : '无法读取协作工作空间。',
          loaded: true,
        }));
      }
    },
    [token],
  );
  const { refresh } = useMobilePolling({
    queryKey: ['workspaces', 'list', queryScope],
    enabled: Boolean(active && foreground && token),
    intervalMs: 3000,
    run: load,
  });
  const accept = useCallback(
    (updated: AgentWorkspace) => {
      setState(current =>
        current.token === token
          ? {
              ...current,
              workspaces: current.workspaces.map(workspace =>
                workspace.id === updated.id &&
                workspace.revision < updated.revision
                  ? updated
                  : workspace,
              ),
            }
          : current,
      );
    },
    [token],
  );
  return {
    workspaces: state.token === token ? state.workspaces : [],
    error: state.token === token ? state.error : '',
    loaded: state.token === token && state.loaded,
    refresh,
    accept,
  };
}
