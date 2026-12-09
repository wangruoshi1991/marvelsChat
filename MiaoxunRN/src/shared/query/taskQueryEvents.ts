import { focusManager, type QueryKey } from '@tanstack/react-query';
import { mobileQueryClient } from './mobileQueryClient';

export function isTaskRealtimeQuery(key: QueryKey) {
  return ['tasks', 'workspaces', 'workspace-chat', 'task-inbox'].some(
    domain => key[0] === domain,
  );
}

export function invalidateTaskQueries(
  domain?: 'tasks' | 'workspaces',
  id?: string,
) {
  const predicate = ({ queryKey }: { queryKey: QueryKey }) => {
    if (!domain) return isTaskRealtimeQuery(queryKey);
    if (queryKey[0] === 'task-inbox') return true;
    if (domain === 'workspaces' && queryKey[0] === 'workspace-chat')
      return true;
    return (
      queryKey[0] === domain && (queryKey[1] !== 'detail' || queryKey[2] === id)
    );
  };

  // When the app is backgrounded its enabled observers will reconcile on return.
  if (!focusManager.isFocused()) return;
  const filter = { predicate, type: 'active' } as const;
  // A notification may arrive while the first (uncached) HTTP request is running.
  mobileQueryClient.cancelQueries(filter);
  mobileQueryClient.invalidateQueries(filter);
}
