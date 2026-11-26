import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

type TypingParticipant = {
  userId: string;
  displayName: string;
};

type TypingThread = {
  id: string;
  peerUserId?: string;
};

type TypingSnapshot = {
  threadId: string;
  participants: TypingParticipant[];
};

type ActiveParticipant = TypingParticipant & { expiresAt: number };

const maxTypingParticipants = 50;
const maxTypingTtlMs = 10_000;

export function useRealtimeTyping({
  enabled,
  canPublish,
  userId,
  sendFrame,
}: {
  enabled: boolean;
  canPublish: boolean;
  userId?: string;
  sendFrame: (threadId: string, active: boolean) => boolean;
}) {
  const [typingSnapshot, setTypingSnapshot] = useState<TypingSnapshot | null>(
    null,
  );
  const enabledRef = useRef(enabled);
  const canPublishRef = useRef(canPublish);
  const foreground = useRef(AppState.currentState === 'active');
  const thread = useRef<TypingThread | null>(null);
  const publishedThreadId = useRef<string | null>(null);
  const participants = useRef(new Map<string, ActiveParticipant>());
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimer.current !== null) {
      clearTimeout(expiryTimer.current);
      expiryTimer.current = null;
    }
  }, []);

  const resetTyping = useCallback(() => {
    clearExpiryTimer();
    participants.current.clear();
    publishedThreadId.current = null;
    setTypingSnapshot(null);
  }, [clearExpiryTimer]);

  const stopTyping = useCallback(() => {
    const published = publishedThreadId.current;
    if (published) sendFrame(published, false);
    publishedThreadId.current = null;
  }, [sendFrame]);

  const setTypingThread = useCallback(
    (id: string | null, peerUserId?: string) => {
      if (
        (thread.current?.id ?? null) === id &&
        thread.current?.peerUserId === peerUserId
      )
        return;

      stopTyping();
      resetTyping();
      thread.current = id ? { id, peerUserId } : null;
    },
    [resetTyping, stopTyping],
  );

  useLayoutEffect(() => {
    enabledRef.current = enabled;
    canPublishRef.current = canPublish;
    if (!enabled || !canPublish) stopTyping();
    if (!enabled) resetTyping();
  }, [canPublish, enabled, resetTyping, stopTyping]);

  useLayoutEffect(() => {
    foreground.current = AppState.currentState === 'active';
    const subscription = AppState.addEventListener('change', state => {
      foreground.current = state === 'active';
      if (!foreground.current) {
        stopTyping();
        resetTyping();
      }
    });
    return () => subscription.remove();
  }, [resetTyping, stopTyping]);

  const reportTyping = useCallback(
    (threadId: string, active: boolean) => {
      if (
        !enabledRef.current ||
        !foreground.current ||
        thread.current?.id !== threadId
      )
        return;

      if (!active) {
        if (publishedThreadId.current === threadId) stopTyping();
        return;
      }
      if (canPublishRef.current && sendFrame(threadId, true))
        publishedThreadId.current = threadId;
    },
    [sendFrame, stopTyping],
  );

  const publishTyping = useCallback(() => {
    const currentThread = thread.current;
    setTypingSnapshot(
      currentThread && participants.current.size
        ? {
            threadId: currentThread.id,
            participants: Array.from(
              participants.current.values(),
              ({ userId: id, displayName }) => ({ userId: id, displayName }),
            ),
          }
        : null,
    );
  }, []);

  const scheduleExpiry = useCallback(
    function schedule() {
      clearExpiryTimer();
      const deadlines = Array.from(
        participants.current.values(),
        participant => participant.expiresAt,
      );
      if (!deadlines.length) return;

      expiryTimer.current = setTimeout(() => {
        const now = Date.now();
        for (const [id, participant] of participants.current) {
          if (participant.expiresAt <= now) participants.current.delete(id);
        }
        publishTyping();
        schedule();
      }, Math.max(0, Math.min(...deadlines) - Date.now()));
    },
    [clearExpiryTimer, publishTyping],
  );

  const receiveTyping = useCallback(
    (payload: Record<string, unknown>) => {
      const currentThread = thread.current;
      const { threadId, userId: sender, displayName, active, ttlMs } = payload;
      if (
        !enabledRef.current ||
        !foreground.current ||
        !userId ||
        !currentThread ||
        currentThread.id !== threadId ||
        typeof sender !== 'string' ||
        !sender ||
        sender === userId ||
        (currentThread.peerUserId && currentThread.peerUserId !== sender) ||
        typeof active !== 'boolean'
      )
        return;

      const current = participants.current;
      if (!active) {
        if (ttlMs !== 0 || !current.delete(sender)) return;
        publishTyping();
        scheduleExpiry();
        return;
      }

      if (
        typeof displayName !== 'string' ||
        !displayName.trim() ||
        displayName.length > 120 ||
        typeof ttlMs !== 'number' ||
        !Number.isInteger(ttlMs) ||
        ttlMs <= 0 ||
        ttlMs > maxTypingTtlMs
      )
        return;

      const previous = current.get(sender);
      if (!previous && current.size >= maxTypingParticipants) return;
      current.set(sender, {
        userId: sender,
        displayName,
        expiresAt: Date.now() + ttlMs,
      });
      if (previous?.displayName !== displayName) publishTyping();
      scheduleExpiry();
    },
    [publishTyping, scheduleExpiry, userId],
  );

  return {
    typingSnapshot,
    setTypingThread,
    reportTyping,
    receiveTyping,
    resetTyping,
  };
}
