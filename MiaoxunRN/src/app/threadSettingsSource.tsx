import { useLayoutEffect } from 'react';
import type { ThreadSettingsProps } from '../features/messages/ThreadSettingsSheet';

/** The settings route consumes state owned by the source chat, including history. */
export function createThreadSettingsSource(scope: string) {
  let snapshot: ThreadSettingsProps | undefined;
  const listeners = new Set<() => void>();
  return {
    scope,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(props?: ThreadSettingsProps) {
      snapshot = props;
      listeners.forEach(listener => listener());
    },
  };
}

export function ThreadSettingsRegistration({
  source,
  settings,
}: {
  source: ReturnType<typeof createThreadSettingsSource>;
  settings: ThreadSettingsProps;
}) {
  useLayoutEffect(() => {
    source.update(settings);
  }, [settings, source]);
  useLayoutEffect(() => () => source.update(), [source]);
  return null;
}
