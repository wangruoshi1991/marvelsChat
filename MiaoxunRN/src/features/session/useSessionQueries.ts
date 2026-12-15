import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { MutableRefObject, SetStateAction } from 'react';
import type {
  BootstrapDTO,
  NoticeDTO,
  SearchHistoryDTO,
} from '../../models/api';
import { apiClient } from '../../services/apiClient';
import { mobileQueryClient } from '../../shared/query/mobileQueryClient';
import {
  createMobileQueryScope,
  mobileSessionQueryKey,
  retireMobileQueryScope,
} from '../../shared/query/mobileQuerySession';
import { emptyRelationships } from './sessionDefaults';
import type { ChatThread } from './sessionTypes';

const noThreads: ChatThread[] = [];
const noNotices: NoticeDTO[] = [];
const noSearchHistory: SearchHistoryDTO[] = [];

export type ThreadListSource = Readonly<{
  subscribe: (notify: () => void) => () => void;
  getSnapshot: () => readonly ChatThread[];
}>;

function useSessionQueryState<T>(
  scopeId: number,
  scope: MutableRefObject<number>,
  domain: string,
  initial: T,
) {
  // Readers retain their original account key even if a delayed callback
  // runs after sign-out. Writes during bootstrap target the new scope at once.
  const source = useMemo(() => {
    const queryKey = mobileSessionQueryKey(scopeId, domain);
    return {
      subscribe: (notify: () => void) =>
        mobileQueryClient.getQueryCache().subscribe(({ query }) => {
          const key = query.queryKey;
          if (
            key.length === queryKey.length &&
            key[0] === 'session' &&
            key[1] === scopeId &&
            key[2] === domain
          )
            notify();
        }),
      getSnapshot: () => mobileQueryClient.getQueryData<T>(queryKey) ?? initial,
    };
  }, [domain, initial, scopeId]);
  const data = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const setData = useCallback(
    (value: SetStateAction<T>) => {
      mobileQueryClient.setQueryData<T>(
        mobileSessionQueryKey(scope.current, domain),
        current =>
          typeof value === 'function'
            ? (value as (previous: T) => T)(current ?? initial)
            : value,
      );
    },
    [domain, initial, scope],
  );
  return [data, setData, source] as const;
}

export function useSessionQueries() {
  const [scopeId, setScopeId] = useState(createMobileQueryScope);
  const scope = useRef(scopeId);
  const replaceQueryScope = useCallback(() => {
    const previous = scope.current;
    scope.current = createMobileQueryScope();
    // An empty retired cache may emit no events, so publish the change here.
    setScopeId(scope.current);
    retireMobileQueryScope(previous);
  }, []);
  useEffect(() => () => retireMobileQueryScope(scope.current), []);

  const fetchBootstrap = useCallback(
    (token: string) =>
      mobileQueryClient.fetchQuery({
        queryKey: mobileSessionQueryKey(scope.current, 'bootstrap'),
        queryFn: () => apiClient.bootstrap(token),
      }),
    [],
  );
  const cacheBootstrap = useCallback((bootstrap: BootstrapDTO) => {
    mobileQueryClient.setQueryData(
      mobileSessionQueryKey(scope.current, 'bootstrap'),
      bootstrap,
    );
  }, []);
  const [threads, setThreadsState, threadQuery] = useSessionQueryState(
    scopeId,
    scope,
    'threads',
    noThreads,
  );
  const threadList: ThreadListSource = threadQuery;
  const [notices, setNotices] = useSessionQueryState(
    scopeId,
    scope,
    'notifications',
    noNotices,
  );
  const [unreadNoticeCount, setUnreadNoticeCount] = useSessionQueryState(
    scopeId,
    scope,
    'unread-notifications',
    0,
  );
  const [relationships, setRelationships] = useSessionQueryState(
    scopeId,
    scope,
    'relationships',
    emptyRelationships,
  );
  const [searchHistory, setSearchHistory] = useSessionQueryState(
    scopeId,
    scope,
    'search-history',
    noSearchHistory,
  );

  return {
    threads,
    threadList,
    setThreadsState,
    notices,
    setNotices,
    unreadNoticeCount,
    setUnreadNoticeCount,
    relationships,
    setRelationships,
    searchHistory,
    setSearchHistory,
    replaceQueryScope,
    fetchBootstrap,
    cacheBootstrap,
  };
}
