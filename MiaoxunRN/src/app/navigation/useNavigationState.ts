import { useRootTabs } from './useRootTabs';
import { useStackState } from './useStackState';
import { useTaskState } from './useTaskState';
import { useNavigationLifecycle } from './useNavigationLifecycle';

export function useNavigationState() {
  const shell = useRootTabs();
  const stack = useStackState(shell);
  const drafts = useTaskState(shell);
  const lifecycle = useNavigationLifecycle(shell, stack, drafts);
  return { shell, stack, drafts, lifecycle };
}
export type NavigatorState = ReturnType<typeof useNavigationState>;
