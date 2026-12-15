import { useMemo, useSyncExternalStore } from 'react';
import type { AgentDTO } from '../../../models/api';
import type { Language } from '../../../models/language';
import {
  isDisbandedGroupThread,
  type ChatThread,
  type ThreadListSource,
} from '../../session';
import {
  sameThreadRow,
  toThreadRowModel,
  type ThreadRowCapabilities,
  type ThreadRowModel,
} from './threadRowModel';

type ListSnapshot = Readonly<{
  revision: number;
  rows: readonly ThreadRowModel[];
  unread: number;
}>;

function createRowSelector(
  source: ThreadListSource,
  agents: readonly AgentDTO[],
  language: Language,
  capabilities: ThreadRowCapabilities,
) {
  const identities = new Map(agents.map(agent => [agent.key, agent.identity]));
  const cache = new WeakMap<ChatThread, ThreadRowModel>();
  let previous: readonly ChatThread[] | undefined;
  let snapshot: ListSnapshot = { revision: 0, rows: [], unread: 0 };

  return () => {
    const threads = source.getSnapshot();
    if (previous === threads) return snapshot;
    const rows: ThreadRowModel[] = [];
    let unread = 0;
    let changed = false;
    for (const thread of threads) {
      if (
        thread.hidden ||
        thread.agentId === 'media-retrieval' ||
        isDisbandedGroupThread(thread)
      )
        continue;
      let row = cache.get(thread);
      if (!row) {
        row = toThreadRowModel(
          thread,
          language,
          thread.agentId ? identities.get(thread.agentId) : null,
          capabilities,
        );
        cache.set(thread, row);
      }
      const prior = snapshot.rows[rows.length];
      // A history correction or sync revision can replace the underlying thread
      // without changing any of the fields displayed by the list.
      if (prior && sameThreadRow(prior, row)) rows.push(prior);
      else {
        changed = true;
        rows.push(row);
      }
      unread += row.unread;
    }
    previous = threads;
    if (changed || rows.length !== snapshot.rows.length)
      snapshot = { revision: snapshot.revision + 1, rows, unread };
    return snapshot;
  };
}

export function useThreadListRows(
  source: ThreadListSource,
  agents: readonly AgentDTO[],
  language: Language,
  { manage, mention, announcement }: ThreadRowCapabilities,
) {
  const select = useMemo(
    () =>
      createRowSelector(source, agents, language, {
        manage,
        mention,
        announcement,
      }),
    [source, agents, language, manage, mention, announcement],
  );
  return useSyncExternalStore(source.subscribe, select);
}
