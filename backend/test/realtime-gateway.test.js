import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const {
  createRealtimeGateway,
  reportPresenceBroadcastFailure,
} = await import("../src/realtime-gateway.js");

test("closing realtime removes the HTTP upgrade listener", async () => {
  const server = new EventEmitter();
  const gateway = createRealtimeGateway(server);

  assert.equal(server.listenerCount("upgrade"), 1);
  await gateway.close();
  assert.equal(server.listenerCount("upgrade"), 0);
});

test("presence broadcast failures emit a sanitized operations event", () => {
  const entries = [];
  reportPresenceBroadcastFailure({
    error: new Error("database password should stay private"),
    logger: { error: (entry) => entries.push(entry) },
    reason: "connected",
    userId: "user-1",
  });

  assert.deepEqual(entries, [
    {
      type: "presence_broadcast_failure",
      errorName: "Error",
      reason: "connected",
      userId: "user-1",
    },
  ]);
  assert.doesNotMatch(JSON.stringify(entries), /database password/);
});

test("each realtime delivery verifies the connected session, even across independent gateways", async t => {
  const current = new Set(["phone", "tablet"]);
  const userId = "user-1";
  const openGateway = async (sessionId) => {
    const server = createServer();
    const gateway = createRealtimeGateway(server, {
      authenticateSession: async () => ({ sessionId, user: { id: userId } }),
      getActiveSessions: async ids => new Set(ids.filter(id => current.has(id))),
      loadPresenceUser: async () => null,
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(async () => {
      await gateway.close();
      server.close();
    });
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime`, ["miaoxun.auth.synthetic"]);
    const messages = [];
    socket.on("message", data => messages.push(JSON.parse(data)));
    await new Promise((resolve, reject) => socket.once("message", resolve).once("error", reject));
    return { gateway, socket, messages };
  };

  const phone = await openGateway("phone");
  const tablet = await openGateway("tablet");
  current.delete("phone");
  const phoneClosed = new Promise(resolve => phone.socket.once("close", resolve));
  const tabletDelivered = new Promise(resolve => tablet.socket.once("message", resolve));
  await Promise.all([phone, tablet].map(({ gateway }) => gateway.sendRealtimeToUser(userId, { type: "fixture.one" })));
  await Promise.all([phoneClosed, tabletDelivered]);
  assert.deepEqual(phone.messages.map(event => event.type), ["connection.ready"]);
  assert.deepEqual(tablet.messages.map(event => event.type), ["connection.ready", "fixture.one"]);

  current.clear();
  const tabletClosed = new Promise(resolve => tablet.socket.once("close", resolve));
  await tablet.gateway.sendRealtimeToUser(userId, { type: "fixture.two" });
  await tabletClosed;
  assert.deepEqual(tablet.messages.map(event => event.type), ["connection.ready", "fixture.one"]);
});

const senderThreadId = "52bc6cf6-9dbf-4032-82c0-5514866f7ab0";
const recipientThreadId = "76a429d2-5c74-4207-8849-e633181a25e0";
const secondSenderThreadId = "9e115c5e-22b2-4a0a-9426-24ec6fd620e5";
const secondRecipientThreadId = "e21da764-d4c7-4b39-8aaf-54cd1df22aa7";
const typingAudience = [{
  userId: "recipient",
  threadId: recipientThreadId,
  displayName: "发送者",
  sessionIds: ["recipient"],
}];

async function waitFor(predicate, description) {
  const deadline = Date.now() + 2000;
  while (!predicate() && Date.now() < deadline) await delay(10);
  assert.ok(predicate(), description);
}

async function typingGateway(t, options = {}) {
  const server = createServer();
  const sessions = new Set(["phone", "tablet", "recipient"]);
  const gateway = createRealtimeGateway(server, {
    authenticateSession: async sessionId => ({
      sessionId,
      user: { id: sessionId === "recipient" ? "recipient" : "sender" },
    }),
    getActiveSessions: async ids => new Set(ids.filter(id => sessions.has(id))),
    loadPresenceUser: async () => null,
    loadTypingAudience: async (_userId, _threadId, { clearing, sourceSessionId }) => ({
      sourceActive: clearing || sessions.has(sourceSessionId),
      recipients: typingAudience.map(recipient => ({
        ...recipient,
        sessionIds: recipient.sessionIds.filter(id => sessions.has(id)),
      })),
    }),
    typingMinStartIntervalMs: 0,
    typingTtlMs: 350,
    ...options,
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await gateway.close();
    await new Promise(resolve => server.close(resolve));
  });

  async function connect(sessionId) {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime`, [`miaoxun.auth.${sessionId}`]);
    const events = [];
    socket.on("message", data => {
      const event = JSON.parse(data);
      if (event.type === "thread.typing") events.push(event);
    });
    await new Promise((resolve, reject) => socket.once("message", resolve).once("error", reject));
    const send = (active, threadId = senderThreadId) => socket.send(JSON.stringify({ type: "thread.typing", threadId, active }));
    return { socket, events, send };
  }

  return { connect, sessions };
}

test("typing uses recipient-local IDs, expires and retains the indicator while a second device is active", async t => {
  const { connect } = await typingGateway(t);
  const [phone, tablet, recipient] = await Promise.all(["phone", "tablet", "recipient"].map(connect));
  phone.send(true);
  await waitFor(() => recipient.events.length === 1, "phone typing");
  const [start] = recipient.events;
  assert.ok(start.ttlMs > 0 && start.ttlMs <= 350);
  assert.deepEqual(start, {
    type: "thread.typing",
    threadId: recipientThreadId,
    userId: "sender",
    displayName: "发送者",
    active: true,
    ttlMs: start.ttlMs,
  });
  tablet.send(true);
  await waitFor(() => recipient.events.length === 2, "tablet typing");
  phone.socket.close();
  await new Promise(resolve => phone.socket.once("close", resolve));
  assert.deepEqual(recipient.events.map(({ active }) => active), [true, true]);
  assert.deepEqual(tablet.events, []);

  await waitFor(() => recipient.events.length === 3, "remaining device expires");
  assert.deepEqual(recipient.events[2], { ...start, active: false, ttlMs: 0 });

  tablet.send(true);
  await waitFor(() => recipient.events.length === 4, "tablet typing again");
  tablet.socket.close();
  await waitFor(() => recipient.events.length === 5, "disconnect clears the last device");
  assert.deepEqual(recipient.events.map(({ active }) => active), [true, true, false, true, false]);
});

test("typing validates the exact frame and cancels pending checks when editing stops", async t => {
  let requests = 0;
  let finishAuthorization;
  const pendingAudience = new Promise(resolve => { finishAuthorization = resolve; });
  const { connect } = await typingGateway(t, {
    loadTypingAudience: async () => {
      requests++;
      return pendingAudience;
    },
    typingMinStartIntervalMs: 100,
    typingTtlMs: 1000,
  });
  const [phone, recipient] = await Promise.all(["phone", "recipient"].map(connect));
  const frame = { type: "thread.typing", threadId: senderThreadId, active: true };
  phone.socket.send(JSON.stringify({ ...frame, draft: "unsent text" }));
  phone.socket.send(JSON.stringify({ ...frame, active: "true" }));
  phone.socket.send(JSON.stringify({ ...frame, threadId: "invalid" }));
  phone.socket.send(Buffer.from(JSON.stringify(frame)));
  phone.send(true);
  await waitFor(() => requests === 1, "only the exact frame authorizes");

  phone.send(false);
  phone.send(true);
  phone.send(false);
  await new Promise(resolve => {
    phone.socket.once("pong", resolve);
    phone.socket.ping();
  });
  finishAuthorization({ sourceActive: true, recipients: typingAudience });
  await delay(150);
  assert.equal(requests, 1);
  assert.deepEqual(recipient.events, []);
});

test("typing coalesces rapid restarts and switches under the default per-socket limit", { timeout: 5000 }, async t => {
  const startLookups = [];
  const { connect } = await typingGateway(t, {
    typingMinStartIntervalMs: undefined,
    typingTtlMs: undefined,
    loadTypingAudience: async (_userId, threadId, { clearing }) => {
      if (!clearing) startLookups.push(threadId);
      const target = threadId === secondSenderThreadId ? secondRecipientThreadId : recipientThreadId;
      return {
        sourceActive: true,
        recipients: typingAudience.map(recipient => ({ ...recipient, threadId: target })),
      };
    },
  });
  const [phone, recipient] = await Promise.all(["phone", "recipient"].map(connect));
  const waitForEvents = async count => {
    while (recipient.events.length < count) await once(recipient.socket, "message");
  };
  const advanceCooldown = async previousStarts => {
    // The pong confirms that the server handled the preceding input frames.
    const pong = once(phone.socket, "pong");
    phone.socket.ping();
    await pong;
    t.mock.timers.tick(999);
    assert.equal(startLookups.length, previousStarts);
    t.mock.timers.tick(1);
    assert.equal(startLookups.length, previousStarts + 1);
  };
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10_000 });
  phone.send(true);
  await waitForEvents(1);
  phone.send(false);
  phone.send(true);
  phone.send(true);
  await advanceCooldown(1);
  await waitForEvents(3);
  assert.deepEqual(recipient.events.map(({ active }) => active), [true, false, true]);

  phone.send(false);
  phone.send(true);
  phone.send(true, secondSenderThreadId);
  phone.send(false);
  await advanceCooldown(2);
  await waitForEvents(5);
  assert.deepEqual(recipient.events.slice(3).map(({ threadId, active }) => [threadId, active]), [
    [recipientThreadId, false],
    [secondRecipientThreadId, true],
  ]);
  assert.deepEqual(startLookups, [senderThreadId, senderThreadId, secondSenderThreadId]);
});

test("typing skips pending activity whose lifetime elapsed in the cooldown", async t => {
  let startLookups = 0;
  const { connect } = await typingGateway(t, {
    typingMinStartIntervalMs: 400,
    typingTtlMs: 150,
    loadTypingAudience: async (_userId, _threadId, { clearing }) => {
      if (!clearing) startLookups++;
      return { sourceActive: true, recipients: typingAudience };
    },
  });
  const [phone, recipient] = await Promise.all(["phone", "recipient"].map(connect));
  phone.send(true);
  await waitFor(() => recipient.events.length === 1, "first input reaches the recipient");
  phone.send(false);
  phone.send(true);
  await waitFor(() => recipient.events.length === 2, "stop reaches the recipient");
  await delay(450);
  assert.equal(startLookups, 1);
  assert.deepEqual(recipient.events.map(({ active }) => active), [true, false]);
});

test("typing closes oversized frames and rechecks sender revocation before publishing", async t => {
  const { connect, sessions } = await typingGateway(t);
  const [phone, tablet, recipient] = await Promise.all(["phone", "tablet", "recipient"].map(connect));
  sessions.delete("phone");
  phone.send(true);
  const closed = await new Promise(resolve => phone.socket.once("close", resolve));
  assert.equal(closed, 1008);
  assert.deepEqual(recipient.events, []);

  tablet.socket.send("x".repeat(513));
  const oversized = await new Promise(resolve => tablet.socket.once("close", resolve));
  assert.equal(oversized, 1009);
  assert.deepEqual(recipient.events, []);
});
