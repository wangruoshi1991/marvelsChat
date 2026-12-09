import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type ChatMediaPageSource<Props> = {
  getSnapshot: () => Props;
  subscribe: (listener: () => void) => () => void;
};

export function useChatMediaPageRegistration<Props>(
  props: Props,
  active: boolean,
  open?: (source: ChatMediaPageSource<Props>) => void | (() => void),
) {
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const [source] = useState(() => {
    let snapshot = props;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => snapshot,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      update(next: Props) {
        snapshot = next;
        listeners.forEach(listener => listener());
      },
    };
  });
  useLayoutEffect(() => {
    source.update(props);
  });
  useEffect(() => {
    if (active && !cleanup.current)
      cleanup.current = open?.(source) || undefined;
  }, [active, open, source]);
  useLayoutEffect(
    () => () => {
      const invalidate = cleanup.current;
      cleanup.current = undefined;
      invalidate?.();
    },
    [],
  );
}
