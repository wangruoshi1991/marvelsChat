import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  AITaskDTO,
  AITaskOperation,
  canRetryAITask,
  isTaskTerminal,
} from '../../models/aiTask';
import { aiTaskApi } from '../../services/api/aiTaskApi';
import { useMobilePolling } from '../../shared/query/useMobilePolling';
import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';

export function mergeTask(tasks: AITaskDTO[], incoming: AITaskDTO) {
  const old = tasks.find(task => task.id === incoming.id);
  if (old && old.revision > incoming.revision) return tasks;
  return [incoming, ...tasks.filter(task => task.id !== incoming.id)]
    .sort(
      (a, b) =>
        Number(isTaskTerminal(a)) - Number(isTaskTerminal(b)) ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 30);
}

export function useAITasks({
  token,
  active = true,
  threadId,
  kind,
  onTaskReady,
}: {
  token: string;
  active?: boolean;
  threadId?: string;
  kind?: AITaskDTO['kind'];
  onTaskReady?: (task: AITaskDTO) => Promise<unknown> | void;
}) {
  const scope = `${token}:${kind || 'all'}:${threadId || ''}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const activeRef = useRef(active);
  activeRef.current = active;
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    tasks: AITaskDTO[];
  }>({ scope, tasks: [] });
  const [error, setError] = useState('');
  const [loadState, setLoadState] = useState({
    scope,
    sequence: 0,
    loading: false,
    hasLoaded: false,
  });
  const [decisionFailure, setDecisionFailure] = useState<{
    taskId: string;
    message: string;
  } | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const foregroundRef = useRef(foreground);
  const generation = useRef(0);
  const sequence = useRef(0);
  const pending = useRef<symbol | null>(null);
  const readyRef = useRef(onTaskReady);
  readyRef.current = onTaskReady;
  const notified = useRef(new Map<string, number>());
  const artifactRefresh = useRef<{
    generation: number;
    promise: Promise<unknown>;
  } | null>(null);
  const tasks = snapshot.scope === scope ? snapshot.tasks : [];

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      foregroundRef.current = state === 'active';
      if (!foregroundRef.current) generation.current += 1;
      setForeground(foregroundRef.current);
    });
    return () => subscription.remove();
  }, []);

  const notify = useCallback(
    async (task: AITaskDTO, expectedGeneration: number) => {
      if (!isTaskTerminal(task) && task.status !== 'awaiting_confirmation')
        return;
      if ((notified.current.get(task.id) ?? -1) >= task.revision) return;
      notified.current.set(task.id, task.revision);
      try {
        let refresh = artifactRefresh.current;
        if (!refresh || refresh.generation !== expectedGeneration) {
          const callback = readyRef.current;
          refresh = {
            generation: expectedGeneration,
            promise: Promise.resolve().then(() =>
              generation.current === expectedGeneration
                ? callback?.(task)
                : undefined,
            ),
          };
          artifactRefresh.current = refresh;
        }
        try {
          await refresh.promise;
        } finally {
          if (artifactRefresh.current === refresh)
            artifactRefresh.current = null;
        }
      } catch (issue) {
        if (generation.current !== expectedGeneration) return;
        notified.current.delete(task.id);
        setError(issue instanceof Error ? issue.message : '无法刷新任务成果。');
      }
    },
    [],
  );

  useEffect(() => {
    setSnapshot({ scope, tasks: [] });
    setError('');
    setLoadState({ scope, sequence: 0, loading: false, hasLoaded: false });
    setDecisionFailure(null);
    setPendingTaskId(null);
    pending.current = null;
    notified.current.clear();
  }, [scope]);

  useEffect(() => {
    generation.current += 1;
    return () => {
      generation.current += 1;
    };
  }, [active, foreground, scope]);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const currentGeneration = generation.current;
      const ownsRead = () =>
        !signal.aborted &&
        activeRef.current &&
        foregroundRef.current &&
        generation.current === currentGeneration &&
        scopeRef.current === scope;
      if (!token || !ownsRead()) return;
      const requestSequence = ++sequence.current;
      setLoadState(current => ({
        scope,
        sequence: requestSequence,
        loading: true,
        hasLoaded: current.scope === scope && current.hasLoaded,
      }));
      try {
        const incoming = await aiTaskApi.list(
          token,
          { threadId, kind },
          signal,
        );
        if (!ownsRead() || sequence.current !== requestSequence) return;
        setSnapshot(current => ({
          scope,
          tasks: incoming.map(task => {
            const previous =
              current.scope === scope
                ? current.tasks.find(item => item.id === task.id)
                : undefined;
            return previous && previous.revision > task.revision
              ? previous
              : task;
          }),
        }));
        setError('');
        await Promise.all(
          incoming.map(task => notify(task, currentGeneration)),
        );
      } catch (issue) {
        if (ownsRead() && sequence.current === requestSequence) {
          setError(issue instanceof Error ? issue.message : '无法读取任务。');
        }
      } finally {
        if (ownsRead()) {
          setLoadState(current =>
            current.scope === scope && current.sequence === requestSequence
              ? { ...current, loading: false, hasLoaded: true }
              : current,
          );
        }
      }
    },
    [kind, notify, scope, threadId, token],
  );

  const queryScope = useMemo(createMobileQueryScope, [token]);
  const { refresh } = useMobilePolling({
    queryKey: ['tasks', 'list', kind ?? null, threadId ?? null, queryScope],
    enabled: Boolean(token && active && foreground),
    intervalMs: 3000,
    run: load,
  });
  const track = useCallback(
    (task: AITaskDTO) => {
      if (scopeRef.current !== scope) return;
      sequence.current += 1;
      setSnapshot(current => ({
        scope,
        tasks: mergeTask(current.scope === scope ? current.tasks : [], task),
      }));
      notify(task, generation.current);
    },
    [notify, scope],
  );
  const decide = useCallback(
    async (task: AITaskDTO, operation: AITaskOperation | 'retry') => {
      const allowed =
        operation === 'retry'
          ? canRetryAITask(task)
          : task.allowedActions.includes(operation);
      if (
        pending.current ||
        !token ||
        !active ||
        !foreground ||
        scopeRef.current !== scope ||
        !allowed
      )
        return;
      const currentGeneration = generation.current;
      const request = Symbol(task.id);
      pending.current = request;
      setPendingTaskId(task.id);
      setDecisionFailure(null);
      sequence.current += 1;
      try {
        const updated = await (operation === 'retry'
          ? aiTaskApi.retry(token, task)
          : aiTaskApi.decide(token, task, operation));
        if (
          generation.current !== currentGeneration ||
          scopeRef.current !== scope
        )
          return;
        track(updated);
      } catch (issue) {
        if (
          generation.current !== currentGeneration ||
          scopeRef.current !== scope
        )
          return;
        setDecisionFailure({
          taskId: task.id,
          message: issue instanceof Error ? issue.message : '任务操作失败。',
        });
        await refresh();
      } finally {
        if (scopeRef.current === scope && pending.current === request) {
          pending.current = null;
          setPendingTaskId(null);
        }
      }
    },
    [active, foreground, refresh, scope, token, track],
  );
  return {
    tasks,
    loading:
      Boolean(token && active && foreground) &&
      loadState.scope === scope &&
      loadState.loading,
    hasLoaded: loadState.scope === scope && loadState.hasLoaded,
    error: snapshot.scope === scope ? error : '',
    decisionError:
      snapshot.scope === scope ? decisionFailure?.message ?? '' : '',
    decisionErrorTaskId:
      snapshot.scope === scope ? decisionFailure?.taskId ?? null : null,
    pendingTaskId: snapshot.scope === scope ? pendingTaskId : null,
    refresh,
    track,
    decide,
  };
}
