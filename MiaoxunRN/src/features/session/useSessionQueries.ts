import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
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

function useSessionQueryState<T>(
  scope: MutableRefObject<number>,
  domain: string,
  initial: T,
) {
  const subscribe = useCallback(
    (onChange: () => void) =>
      mobileQueryClient.getQueryCache().subscribe(({ query }) => {
        const key = query.queryKey;
        if (key[0] === 'session' && key[2] === domain) onChange();
      }),
    [domain],
  );
  const snapshot = useCallback(
    () =>
      mobileQueryClient.getQueryData<T>(
        mobileSessionQueryKey(scope.current, domain),
      ) ?? initial,
    [domain, initial, scope],
  );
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
  return [useSyncExternalStore(subscribe, snapshot), setData] as const;
}

export function useSessionQueries() {
  const scope = useRef(0);
  if (!scope.current) scope.current = createMobileQueryScope();
  const replaceQueryScope = useCallback(() => {
    const previous = scope.current;
    scope.current = createMobileQueryScope();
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
  const [threads, setThreadsState] = useSessionQueryState(
    scope,
    'threads',
    noThreads,
  );
  const [notices, setNotices] = useSessionQueryState(
    scope,
    'notifications',
    noNotices,
  );
  const [unreadNoticeCount, setUnreadNoticeCount] = useSessionQueryState(
    scope,
    'unread-notifications',
    0,
  );
  const [relationships, setRelationships] = useSessionQueryState(
    scope,
    'relationships',
    emptyRelationships,
  );
  const [searchHistory, setSearchHistory] = useSessionQueryState(
    scope,
    'search-history',
    noSearchHistory,
  );

  return {
    threads,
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
