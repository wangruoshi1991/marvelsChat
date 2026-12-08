import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ChatForwardSheetProps } from './ChatForwardSheet';

export type ChatForwardSource = {
  getSnapshot: () => ChatForwardSheetProps;
  subscribe: (listener: () => void) => () => void;
};

export const ChatForwardContext = createContext<
  ((source: ChatForwardSource) => void | (() => void)) | undefined
>(undefined);

/** The origin supplies updated message availability and destination state. */
export function ChatForwardRegistration(props: ChatForwardSheetProps) {
  const open = useContext(ChatForwardContext);
  const latest = useRef(open);
  latest.current = open;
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
      update(next: ChatForwardSheetProps) {
        if (snapshot === next) return;
        snapshot = next;
        listeners.forEach(listener => listener());
      },
    };
  });
  useLayoutEffect(() => {
    source.update(props);
  }, [props, source]);
  useLayoutEffect(() => {
    const invalidate = latest.current?.(source);
    if (!invalidate) source.getSnapshot().onClose(false);
    return invalidate ?? undefined;
  }, [source]);
  return null;
}
