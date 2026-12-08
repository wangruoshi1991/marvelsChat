import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ChatAttachmentReviewProps } from './ChatAttachmentReview';

export type ChatAttachmentReviewSource = {
  getSnapshot: () => ChatAttachmentReviewProps;
  subscribe: (listener: () => void) => () => void;
};

export const ChatAttachmentReviewContext = createContext<
  ((source: ChatAttachmentReviewSource) => void | (() => void)) | undefined
>(undefined);

/** The source chat keeps the draft and native file ownership after opening the review. */
export function ChatAttachmentReviewRegistration({
  active = true,
  ...props
}: ChatAttachmentReviewProps & { active?: boolean }) {
  const open = useContext(ChatAttachmentReviewContext);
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
      update(next: ChatAttachmentReviewProps) {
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
  return null;
}
