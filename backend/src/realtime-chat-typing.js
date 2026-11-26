import WebSocket from "ws";
import { z } from "zod";

const typingFrame = z.object({
  type: z.literal("thread.typing"),
  threadId: z.uuid().transform(id => id.toLowerCase()),
  active: z.boolean(),
}).strict();

export function createRealtimeChatTyping({
  loadAudience,
  getUserClients,
  reportError,
  ttlMs,
  minStartIntervalMs,
}) {
  // Devices in a conversation contribute independent leases to the sender's indicator.
  const activeByThread = new Map();

  function deliver(recipients, userId, ttl, announced) {
    for (const recipient of recipients) {
      const sessionIds = new Set(recipient.sessionIds);
      const payload = JSON.stringify({
        type: "thread.typing",
        threadId: recipient.threadId,
        userId,
        displayName: recipient.displayName,
        active: ttl > 0,
        ttlMs: ttl,
      });
      for (const [socket, sessionId] of getUserClients(recipient.userId)) {
        // Typing can be dropped when a connection is congested.
        if (!sessionIds.has(sessionId) || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 64 * 1024) continue;
        socket.send(payload);
        announced?.add(recipient.userId);
      }
    }
  }

  function register(socket, userId, sessionId) {
    let intent = null;
    let pendingExpiresAt = 0;
    let startTimer = null;
    let loading = false;
    let nextStartAt = 0;

    async function publishStop(threadId, announced) {
      const authorization = await loadAudience(userId, threadId, { sourceSessionId: sessionId, clearing: true });
      if (authorization && !activeByThread.has(threadId)) {
        deliver(authorization.recipients.filter(recipient => announced.has(recipient.userId)), userId, 0);
      }
    }

    function removeLease(lease) {
      if (!lease?.timer) return;
      clearTimeout(lease.timer);
      lease.timer = null;
      const { leases, announced } = activeByThread.get(lease.threadId);
      leases.delete(lease);
      if (leases.size) return;
      activeByThread.delete(lease.threadId);
      if (announced.size) void publishStop(lease.threadId, announced).catch(reportError);
    }

    function clear() {
      const previous = intent;
      intent = null;
      pendingExpiresAt = 0;
      clearTimeout(startTimer);
      startTimer = null;
      removeLease(previous);
    }

    async function publishStart(request, expiresAt) {
      const { threadId } = request;
      const authorization = await loadAudience(userId, threadId, { sourceSessionId: sessionId });
      if (!authorization || intent !== request || socket.readyState !== WebSocket.OPEN) return;
      if (!authorization.sourceActive) {
        socket.close(1008, "Session expired or revoked");
        clear();
        return;
      }
      if (!authorization.recipients.length) {
        removeLease(request);
        return;
      }

      const deliveredAt = Date.now();
      const remaining = expiresAt - deliveredAt;
      if (remaining <= 0) return;

      const state = activeByThread.get(threadId) || { leases: new Set(), announced: new Set() };
      request.expiresAt = expiresAt;
      clearTimeout(request.timer);
      request.timer = setTimeout(() => removeLease(request), remaining);
      request.timer.unref();
      state.leases.add(request);
      activeByThread.set(threadId, state);
      let latestExpiry = expiresAt;
      for (const lease of state.leases) latestExpiry = Math.max(lease.expiresAt, latestExpiry);
      deliver(authorization.recipients, userId, latestExpiry - deliveredAt, state.announced);
    }

    function scheduleStart() {
      if (loading || startTimer || !intent || !pendingExpiresAt || socket.readyState !== WebSocket.OPEN) return;

      const now = Date.now();
      if (pendingExpiresAt <= now) {
        pendingExpiresAt = 0;
        return;
      }
      if (now < nextStartAt) {
        startTimer = setTimeout(() => {
          startTimer = null;
          scheduleStart();
        }, nextStartAt - now);
        startTimer.unref();
        return;
      }

      const expiresAt = pendingExpiresAt;
      pendingExpiresAt = 0;
      loading = true;
      nextStartAt = now + minStartIntervalMs;
      void publishStart(intent, expiresAt).catch(reportError).finally(() => {
        loading = false;
        scheduleStart();
      });
    }

    socket.on("message", (data, isBinary) => {
      if (isBinary || socket.readyState !== WebSocket.OPEN) return;
      let frame;
      try {
        frame = typingFrame.safeParse(JSON.parse(data.toString()));
      } catch {
        return;
      }
      if (!frame.success) return;

      const { threadId, active } = frame.data;
      if (!active) {
        if (intent?.threadId === threadId) clear();
        return;
      }

      if (intent?.threadId !== threadId) {
        clear();
        intent = { threadId, timer: null, expiresAt: 0 };
      }
      // Coalesce to one latest start while a check is in flight or rate-limited.
      pendingExpiresAt = Date.now() + ttlMs;
      scheduleStart();
    });
    socket.on("close", clear);
  }

  return { register };
}
