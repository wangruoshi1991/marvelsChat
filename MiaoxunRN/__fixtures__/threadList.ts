import type { ChatThread, ThreadListSource } from '../src/features/session';

export function mockThreadList(
  threads: readonly ChatThread[],
): ThreadListSource {
  return {
    getSnapshot: () => threads,
    subscribe: () => () => undefined,
  };
}
