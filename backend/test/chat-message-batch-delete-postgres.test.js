import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import WebSocket from "ws";
import { authenticate, createPlainToken, hashToken } from "../src/auth.js";
import { openChatSyncCursor, readChatSyncPage } from "../src/chat-sync-repository.js";
import { closeDatabase, query, withTransaction } from "../src/db.js";
import { lockDirectConversation } from "../src/message-repository.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { createRealtimeGateway } from "../src/realtime-gateway.js";
import { registerAppRoutes } from "../src/routes/app-routes.js";
import { registerChatAttachmentRoutes } from "../src/routes/chat-attachment-routes.js";
import { registerGroupChatRoutes } from "../src/routes/group-chat-routes.js";
import { registerMessageRoutes, resetChatMessageSendLimitsForTests } from "../src/routes/message-routes.js";
import { registerSocialRoutes } from "../src/routes/social-routes.js";

const enabled = process.env.RUN_CHAT_MESSAGE_BATCH_DELETE_POSTGRES === "1";
const threadMessages = (threadId) => `/api/threads/${threadId}/messages`;
const threadAction = (threadId, action) => `/api/threads/${threadId}/${action}`;

test("deleting chat history applies only to the authenticated account's copy", {
  skip: !enabled && "RUN_CHAT_MESSAGE_BATCH_DELETE_POSTGRES=1 requires a migrated loopback *_migration_test database",
  timeout: 20000,
}, async (t) => {
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(db.hostname));
  assert.match(db.pathname, /_migration_test$/);
  assert.match((await query("SELECT current_database() AS name"))[0].name, /_migration_test$/);

  const users = [];
  const events = [];
  let groupId;
  let groupInput;
  let server;
  let gateway;
  t.after(async () => {
    if (gateway) await gateway.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      if (groupId) await query("DELETE FROM chat_groups WHERE id = ?", [groupId]);
      await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [users]);
    } finally {
      await closeDatabase();
    }
  });

  async function createSession(userId) {
    const token = createPlainToken();
    await query(`INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '1 hour')`, [randomUUID(), userId, hashToken(token)]);
    return token;
  }

  async function createUser() {
    const id = randomUUID();
    const displayName = `Deletion QA ${id.slice(0, 8)}`;
    users.push(id);
    await query(`INSERT INTO users (id, email, password_hash, display_name, ai_id)
      VALUES (?, ?, 'test-only', ?, ?)`,
    [id, `${id}@batch-delete.example.invalid`, displayName, randomInt(100000000000, 999999999999).toString()]);
    await query("INSERT INTO user_profiles (user_id, nickname, avatar_text) VALUES (?, ?, 'QA')", [id, displayName]);
    return { id, token: await createSession(id) };
  }

  async function makeFriends(left, right) {
    for (const [from, to] of [[left, right], [right, left]]) {
      await query(`INSERT INTO social_relationships (id, follower_user_id, followed_user_id, relation_type, status)
        VALUES (?, ?, ?, 'friend', 'active')`, [randomUUID(), from.id, to.id]);
    }
  }

  async function createThread(user, peer = null, agent = null) {
    const threadId = randomUUID();
    await query(`INSERT INTO chat_threads (id, user_id, title, kind, peer_user_id, agent_id)
      VALUES (?, ?, 'Deletion QA', ?, ?, ?)`, [threadId, user.id, agent ? "agent" : "direct", peer?.id, agent]);
    return threadId;
  }

  const app = express();
  server = createServer(app);
  gateway = createRealtimeGateway(server);
  app.use(express.json());
  const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  const realtime = (userId, event) => {
    events.push({ userId, event });
    return gateway.sendRealtimeToUser(userId, event);
  };
  const routes = { authenticate, asyncHandler, getOnlineUserIds: gateway.getOnlineUserIds, sendRealtimeToUser: realtime };
  registerMessageRoutes(app, routes);
  registerChatAttachmentRoutes(app, routes);
  registerGroupChatRoutes(app, routes);
  registerSocialRoutes(app, { ...routes, recordFriendThreadOpen: async () => {} });
  registerAppRoutes(app, {
    ...routes,
    resolveRegisteredAgents: async () => [],
    getAgentContext: async () => ({ ownedAgents: [] }),
    getPublishedCatalog: async () => ({ products: [], entitlements: [] }),
  });
  app.use(createRequestErrorHandler({ production: true, logger: { error() {} } }));
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function request(path, {
    user, body, method = body === undefined ? "GET" : "POST", status = 200,
    timeoutMs = 5000,
  } = {}) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        ...(user && { Authorization: `Bearer ${user.token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = response.headers.get("Content-Type")?.includes("application/json")
      ? await response.json() : Buffer.from(await response.arrayBuffer());
    assert.equal(response.status, status, `${method} ${path} returned ${response.status}`);
    return payload.data ?? payload;
  }

  const send = async (user, threadId, content, attachmentIds = []) => {
    const { messages } = await request(threadMessages(threadId), {
      user, status: 201, body: { clientMessageId: randomUUID(), content, attachmentIds },
    });
    return messages[0];
  };
  const remove = (user, threadId, messageIds, status = 200) => request(
    `${threadMessages(threadId)}/batch-delete`,
    { user, body: { messageIds }, status },
  );
  const removeOne = (user, threadId, messageId, status = 200) => request(
    `${threadMessages(threadId)}/${messageId}`,
    { user, method: "DELETE", status },
  );
  const sync = (user, cursor) => request(`/api/app/sync${cursor ? `?updatedAfter=${encodeURIComponent(cursor)}` : ""}`, { user });
  const result = (messageId, status) => ({ messageId, status });
  const history = (user, threadId, params = {}, status = 200) => request(
    `${threadMessages(threadId)}/history?${new URLSearchParams(params)}`, { user, status },
  );
  const windowedSync = (user, updatedAfter) => request(
    `/api/app/sync?history=windowed${updatedAfter ? `&updatedAfter=${encodeURIComponent(updatedAfter)}` : ""}`,
    { user },
  );

  const [owner, peer, third] = await Promise.all([createUser(), createUser(), createUser()]);
  await Promise.all([makeFriends(owner, peer), makeFriends(owner, third)]);
  const [ownerThread, peerThread, agentThread] = await Promise.all([
    createThread(owner, peer), createThread(peer, owner), createThread(owner, null, "deletion-qa"),
  ]);
  const older = await send(owner, ownerThread, "Earlier message");
  const newest = await send(peer, peerThread, "Incoming message");
  const peerCopy = (await request(threadMessages(ownerThread), { user: owner })).at(-1);
  assert.equal(peerCopy.content, newest.content);

  await t.test("validates before writing and treats foreign conversations as absent", async () => {
    await remove(null, ownerThread, [older.id], 401);
    await remove(owner, "broken-id", [older.id], 400);
    await remove(owner, ownerThread, [], 400);
    await remove(owner, ownerThread, [older.id, "bad-id"], 400);
    await remove(owner, ownerThread, [older.id, older.id.toUpperCase()], 400);
    await remove(owner, ownerThread, [older.id, ...Array.from({ length: 20 }, randomUUID)], 400);
    await remove(peer, ownerThread, [older.id], 404);
    await remove(owner, agentThread, [older.id], 404);
    await remove(owner, randomUUID(), [older.id], 404);
    assert.deepEqual((await request(threadMessages(ownerThread), { user: owner })).map(({ id }) => id), [older.id, peerCopy.id]);
  });

  await t.test("returns ordered partial results, refreshes the preview and preserves the other copy", async () => {
    const before = await sync(owner);
    const peerBefore = await sync(peer);
    assert.equal(before.chatBatchDeleteEnabled, true);
    const missing = randomUUID();
    events.length = 0;
    assert.deepEqual((await remove(owner, ownerThread.toUpperCase(), [
      newest.id, peerCopy.id.toUpperCase(), missing,
    ])).results, [
      result(newest.id, "unavailable"),
      result(peerCopy.id.toUpperCase(), "deleted"),
      result(missing, "unavailable"),
    ]);
    assert.deepEqual(events, [{
      userId: owner.id,
      event: { type: "thread.messages.deleted", threadId: ownerThread, messageIds: [peerCopy.id] },
    }]);
    assert.deepEqual((await remove(owner, ownerThread, [peerCopy.id])).results, [result(peerCopy.id, "already_deleted")]);
    assert.equal(events.length, 1);
    const updated = await sync(owner, before.serverTime);
    assert.deepEqual(updated.deletedMessageIdsByThread, { [ownerThread]: [peerCopy.id] });
    assert.equal(updated.threads.find(({ id }) => id === ownerThread)?.lastContent, "Earlier message");
    assert.deepEqual(updated.messagesByThread[ownerThread].map(({ id }) => id), [older.id]);
    assert.deepEqual((await sync(peer, peerBefore.serverTime)).deletedMessageIdsByThread, {});
    const peerHistory = await request(threadMessages(peerThread), { user: peer });
    assert.ok(peerHistory.some((message) => message.id === newest.id && !message.recalledAt));
  });

  await t.test("overlapping deletes mark each row once with an idempotent retry", async () => {
    const second = await send(owner, ownerThread, "Second message");
    const requests = await Promise.all([
      remove(owner, ownerThread, [older.id, second.id]),
      remove(owner, ownerThread, [second.id, older.id]),
    ]);
    for (const id of [older.id, second.id]) {
      const statuses = requests.flatMap(({ results }) => results).filter(({ messageId }) => messageId === id);
      assert.deepEqual(statuses.map(({ status }) => status).sort(), ["already_deleted", "deleted"]);
    }
    const beforeRetry = await query(`SELECT deleted_at FROM chat_messages
      WHERE id = ANY(?::bpchar[]) ORDER BY id`, [[older.id, second.id]]);
    await remove(owner, ownerThread, [older.id, second.id]);
    assert.deepEqual(await query(`SELECT deleted_at FROM chat_messages
      WHERE id = ANY(?::bpchar[]) ORDER BY id`, [[older.id, second.id]]), beforeRetry);
  });

  await t.test("single delete can be retried after the original receipt is lost", async () => {
    const message = await send(owner, ownerThread, "Retry single deletion");
    events.length = 0;
    const results = await Promise.all([
      removeOne(owner, ownerThread, message.id),
      removeOne(owner, ownerThread, message.id),
    ]);
    assert.deepEqual(results, [{ ok: true }, { ok: true }]);
    const [beforeRetry] = await query("SELECT deleted_at FROM chat_messages WHERE id = ?", [message.id]);
    assert.ok(beforeRetry.deleted_at);
    assert.deepEqual(await removeOne(owner, ownerThread, message.id), { ok: true });
    assert.deepEqual(await query("SELECT deleted_at FROM chat_messages WHERE id = ?", [message.id]), [beforeRetry]);
    await removeOne(peer, ownerThread, message.id, 404);
    await removeOne(peer, peerThread, message.id, 404);
    await removeOne(owner, ownerThread, randomUUID(), 404);
    assert.deepEqual(events, [{
      userId: owner.id,
      event: { type: "thread.messages.deleted", threadId: ownerThread, messageIds: [message.id] },
    }]);
    const peerHistory = await request(threadMessages(peerThread), { user: peer });
    assert.ok(peerHistory.some((entry) => entry.clientMessageId === message.clientMessageId));
  });

  await t.test("sync catches a delete that waited across a prior sync cursor", async () => {
    const message = await send(owner, ownerThread, "Latest message");
    const threadBefore = (await query("SELECT updated_at FROM chat_threads WHERE id = ?", [ownerThread]))[0];
    let deleteResponse;
    let cursor;
    await withTransaction(async (connection) => {
      await lockDirectConversation(connection, owner.id, peer.id);
      deleteResponse = remove(owner, ownerThread, [message.id]);
      let waiting;
      for (let attempt = 0; attempt < 100 && !waiting; attempt += 1) {
        const [activity] = await connection.query(`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE wait_event = 'advisory' AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        ) AS waiting`);
        waiting = activity.waiting;
        if (!waiting) await delay(10);
      }
      assert.equal(waiting, true);
      const before = await sync(owner);
      assert.ok(before.messagesByThread[ownerThread].some(({ id }) => id === message.id));
      assert.equal(before.threads.find(({ id }) => id === ownerThread)?.lastContent, message.content);
      cursor = before.serverTime;
    });
    assert.deepEqual((await deleteResponse).results, [result(message.id, "deleted")]);
    const after = await sync(owner, cursor);
    assert.ok(after.deletedMessageIdsByThread[ownerThread].includes(message.id));
    assert.deepEqual(after.messagesByThread[ownerThread] ?? [], []);
    assert.equal(after.threads.find(({ id }) => id === ownerThread)?.lastContent, "");
    assert.deepEqual(
      (await query("SELECT updated_at FROM chat_threads WHERE id = ?", [ownerThread]))[0],
      threadBefore,
    );
  });

  await t.test("single deletion notifies both owner devices and preserves the peer's history", async (t) => {
    const original = await send(peer, peerThread, "Single delete target");
    const [copy] = await request(threadMessages(ownerThread), { user: owner });
    assert.equal(copy.content, original.content);

    const sockets = [];
    t.after(() => sockets.forEach((socket) => socket.terminate()));
    async function connect(token) {
      const socket = new WebSocket(
        `ws://127.0.0.1:${server.address().port}/api/realtime`,
        [`miaoxun.auth.${token}`],
      );
      sockets.push(socket);
      const deletes = [];
      socket.on("message", (data) => {
        const event = JSON.parse(data);
        if (event.type === "thread.messages.deleted") deletes.push(event);
      });
      const [first] = await once(socket, "message", { signal: AbortSignal.timeout(3000) });
      assert.equal(JSON.parse(first).type, "connection.ready");
      return deletes;
    }
    const secondToken = await createSession(owner.id);
    const [ownerDeletes, secondDeviceDeletes, peerDeletes] = await Promise.all([
      connect(owner.token), connect(secondToken), connect(peer.token),
    ]);

    events.length = 0;
    const before = await sync(owner);
    const peerBefore = await sync(peer);
    await removeOne(null, ownerThread, copy.id, 401);
    await removeOne(peer, ownerThread, copy.id, 404);
    assert.deepEqual(events, []);
    assert.deepEqual(await removeOne(owner, ownerThread, copy.id), { ok: true });
    assert.deepEqual(await removeOne(owner, ownerThread, copy.id), { ok: true });

    for (let attempt = 0; attempt < 100 && (!ownerDeletes.length || !secondDeviceDeletes.length); attempt += 1)
      await delay(10);
    const event = { type: "thread.messages.deleted", threadId: ownerThread, messageIds: [copy.id] };
    assert.deepEqual(events, [{ userId: owner.id, event }]);
    assert.deepEqual(ownerDeletes, [event]);
    assert.deepEqual(secondDeviceDeletes, [event]);
    assert.deepEqual(peerDeletes, []);
    const after = await sync(owner, before.serverTime);
    assert.ok(after.deletedMessageIdsByThread[ownerThread].includes(copy.id));
    assert.deepEqual(after.messagesByThread[ownerThread] ?? [], []);
    assert.equal(after.threads.find(({ id }) => id === ownerThread)?.lastContent, "");
    assert.deepEqual((await sync(peer, peerBefore.serverTime)).deletedMessageIdsByThread, {});
    assert.ok((await request(threadMessages(peerThread), { user: peer })).some(({ id }) => id === original.id));
  });

  await t.test("single deletion still accepts the owner's Agent history without a broadcast", async () => {
    const messageId = randomUUID();
    await query(`INSERT INTO chat_messages (id, thread_id, user_id, sender_type, sender_name, content)
      VALUES (?, ?, ?, 'user', 'QA', 'Agent chat history')`, [messageId, agentThread, owner.id]);
    events.length = 0;
    assert.deepEqual(await removeOne(owner, agentThread, messageId), { ok: true });
    assert.deepEqual(await removeOne(owner, agentThread, messageId), { ok: true });
    assert.deepEqual(events, []);
  });

  await t.test("a former group member can delete their copy and members retain the protected attachment", async () => {
    groupInput = { title: "Deletion QA group", memberUserIds: [peer.id, third.id], idempotencyKey: randomUUID() };
    const group = await request("/api/chat-groups", { user: owner, status: 201, body: groupInput });
    groupId = group.thread.groupId;
    const peerGroupThread = (await query("SELECT id FROM chat_threads WHERE user_id = ? AND group_id = ?", [peer.id, groupId]))[0].id;
    const attachmentBody = Buffer.from("Isolated attachment contents");
    const upload = await fetch(origin + `/api/threads/${group.thread.id}/attachments/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${owner.token}`,
        "Content-Type": "application/octet-stream",
        "Idempotency-Key": randomUUID(),
        "X-Miaoxun-Filename": "batch-delete.txt",
        "X-Miaoxun-Attachment-Kind": "file",
        "X-Miaoxun-Attachment-Mime": "text/plain",
      },
      body: attachmentBody,
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(upload.status, 201);
    const { data: attachment } = await upload.json();
    const original = await send(owner, group.thread.id, "", [attachment.id]);
    const localCopy = (await request(threadMessages(peerGroupThread), { user: peer })).find(
      (message) => message.metadata?.attachments?.[0]?.id === attachment.id,
    );
    assert.ok(localCopy);
    await request(`/api/chat-groups/${groupId}/membership`, { user: peer, method: "DELETE" });
    assert.deepEqual(await request(attachment.downloadPath, { user: peer }), attachmentBody);
    assert.deepEqual((await remove(peer, peerGroupThread, [localCopy.id])).results, [result(localCopy.id, "deleted")]);
    await request(attachment.downloadPath, { user: peer, status: 404 });
    assert.deepEqual(await request(attachment.downloadPath, { user: owner }), attachmentBody);
    assert.deepEqual(await request(attachment.downloadPath, { user: third }), attachmentBody);
    const remaining = await request(threadMessages(group.thread.id), { user: owner });
    assert.ok(remaining.some((message) => message.id === original.id && !message.recalledAt));
  });

  const getState = (user, threadId) => request(threadAction(threadId, "state"), { user });
  const preferences = (user, threadId, body, status = 200) =>
    request(threadAction(threadId, "preferences"), { user, method: "PATCH", body, status });
  const management = (user, threadId, action, baseRevision, status = 200) =>
    request(threadAction(threadId, action), { user, body: { baseRevision }, status });

  await t.test("preferences and bounded read are account-local and revision-checked", async () => {
    const before = await getState(owner, ownerThread);
    const peerBefore = await getState(peer, peerThread);
    await preferences(owner, ownerThread, { baseRevision: before.preferencesRevision }, 400);
    await preferences(owner, ownerThread, { pinned: true, unexpected: true }, 400);
    await preferences(null, ownerThread, { pinned: true }, 401);
    await preferences(peer, ownerThread, { pinned: true }, 404);
    await preferences(owner, agentThread, { pinned: true }, 404);
    assert.equal((await preferences(owner, agentThread, { muted: true })).muted, true);
    events.length = 0;
    const changed = await preferences(owner, ownerThread, {
      pinned: true, muted: true, manualUnread: true, baseRevision: before.preferencesRevision,
    });
    assert.equal(changed.preferencesRevision, before.preferencesRevision + 1);
    assert.equal(changed.unreadSequence, before.unreadSequence);
    assert.equal(changed.readSequence, before.readSequence);
    assert.deepEqual([changed.pinned, changed.muted, changed.manualUnread], [true, true, true]);
    assert.equal((await preferences(owner, ownerThread, { pinned: false, baseRevision: before.preferencesRevision }, 409)).error.details.code, "THREAD_PREFERENCES_CHANGED");
    assert.deepEqual(events, [{ userId: owner.id, event: {
      type: "thread.management.changed", threadId: ownerThread, state: changed,
    } }]);

    await send(peer, peerThread, "A newer delivery after manual unread");
    const staleRead = await request(threadAction(ownerThread, "read"), {
      user: owner, body: { readThrough: before.unreadSequence, baseRevision: before.preferencesRevision },
    });
    assert.equal(staleRead.manualUnread, true);
    assert.equal(staleRead.unreadSequence - staleRead.readSequence, 1);
    const explicitRead = await request(threadAction(ownerThread, "read"), {
      user: owner, body: { readThrough: staleRead.unreadSequence, baseRevision: changed.preferencesRevision },
    });
    assert.equal(explicitRead.manualUnread, false);
    assert.equal(explicitRead.unreadSequence, explicitRead.readSequence);
    assert.equal(explicitRead.preferencesRevision, changed.preferencesRevision + 1);
    const peerAfter = await getState(peer, peerThread);
    assert.deepEqual(peerAfter, peerBefore);
    const expectedCursor = new Date(Date.now() - 1000).toISOString();
    const syncResult = await sync(owner, expectedCursor);
    assert.equal(syncResult.chatThreadManagementEnabled, true);
    const projection = syncResult.threads.find(({ id }) => id === ownerThread);
    assert.equal(projection.pinned, true);
    assert.equal(projection.manualUnread, false);
    assert.equal(projection.unreadCount, 0);
  });

  await t.test("hiding keeps history and preference state, while new delivery revives the same copy", async (t) => {
    const before = await sync(owner);
    const previousHistory = await request(threadMessages(ownerThread), { user: owner });
    const current = await getState(owner, ownerThread);
    const foreign = await getState(peer, peerThread);
    await management(null, ownerThread, "hide", current.preferencesRevision, 401);
    await management(peer, ownerThread, "hide", current.preferencesRevision, 404);
    await management(owner, agentThread, "hide", 0, 404);
    await management(owner, ownerThread, "hide", undefined, 400);
    const sockets = [];
    t.after(() => sockets.forEach(socket => socket.terminate()));
    async function connect(token) {
      const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime`, [`miaoxun.auth.${token}`]);
      sockets.push(socket);
      const changes = [];
      socket.on("message", data => {
        const event = JSON.parse(data);
        if (event.type === "thread.management.changed") changes.push(event);
      });
      const [message] = await once(socket, "message", { signal: AbortSignal.timeout(3000) });
      assert.equal(JSON.parse(message).type, "connection.ready");
      return changes;
    }
    const [ownerChanges, secondChanges, peerChanges] = await Promise.all([
      connect(owner.token), connect(await createSession(owner.id)), connect(peer.token),
    ]);
    const hidden = await management(owner, ownerThread, "hide", current.preferencesRevision);
    assert.deepEqual(hidden, { ...current, hidden: true, preferencesRevision: current.preferencesRevision + 1 });
    assert.deepEqual(await request(threadMessages(ownerThread), { user: owner }), previousHistory);
    assert.equal((await sync(owner, before.serverTime)).threads.find(({ id }) => id === ownerThread).hidden, true);
    assert.deepEqual(await getState(peer, peerThread), foreign);
    await request(threadMessages(peerThread), {
      user: peer, status: 200, body: {
        content: "A newer delivery after manual unread",
        clientMessageId: previousHistory.at(-1).clientMessageId,
        attachmentIds: [],
      },
    });
    assert.equal((await getState(owner, ownerThread)).hidden, true);

    await send(peer, peerThread, "New message revives the prior conversation");
    const revived = await getState(owner, ownerThread);
    assert.equal(revived.hidden, false);
    assert.equal(revived.preferencesRevision, hidden.preferencesRevision + 1);
    const history = await request(threadMessages(ownerThread), { user: owner });
    assert.equal(history.at(-1).historyRevision, revived.historyRevision);
    assert.equal(history.at(-1).threadPreferencesRevision, revived.preferencesRevision);
    assert.deepEqual(history.slice(0, -1), previousHistory);
    for (let attempt = 0; attempt < 100 && (ownerChanges.length < 2 || secondChanges.length < 2); attempt += 1)
      await delay(10);
    assert.deepEqual(ownerChanges.map(event => event.state.hidden), [true, false]);
    assert.deepEqual(secondChanges, ownerChanges);
    assert.deepEqual(peerChanges, []);
  });

  await t.test("clear keeps the conversation, removes only own history, and makes stale responses identifiable", async () => {
    const bytes = Buffer.from("Isolated preserved peer copy");
    const upload = await fetch(origin + `/api/threads/${ownerThread}/attachments/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${owner.token}`,
        "Content-Type": "application/octet-stream",
        "Idempotency-Key": randomUUID(),
        "X-Miaoxun-Filename": "clear-history.txt",
        "X-Miaoxun-Attachment-Kind": "file",
        "X-Miaoxun-Attachment-Mime": "text/plain",
      },
      body: bytes,
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(upload.status, 201);
    const { data: attachment } = await upload.json();
    const sent = await send(owner, ownerThread, "Attachment before clear", [attachment.id]);
    const former = await request(threadMessages(ownerThread), { user: owner });
    const peerHistory = await request(threadMessages(peerThread), { user: peer });
    const before = await sync(owner);
    const current = await getState(owner, ownerThread);
    await management(peer, ownerThread, "clear-history", current.preferencesRevision, 404);
    await management(owner, agentThread, "clear-history", 1, 404);
    await management(owner, ownerThread, "clear-history", current.preferencesRevision - 1, 409);

    const cleared = await management(owner, ownerThread, "clear-history", current.preferencesRevision);
    assert.equal(cleared.hidden, false);
    assert.equal(cleared.manualUnread, false);
    assert.equal(cleared.unreadSequence, cleared.readSequence);
    assert.equal(cleared.unreadSequence, current.unreadSequence);
    assert.equal(cleared.historyRevision, current.historyRevision + 1);
    assert.equal(cleared.preferencesRevision, current.preferencesRevision + 1);
    assert.ok(former.every(message => message.historyRevision < cleared.historyRevision));
    assert.deepEqual(await request(threadMessages(ownerThread), { user: owner }), []);
    assert.deepEqual(await request(threadMessages(peerThread), { user: peer }), peerHistory);
    await request(attachment.downloadPath, { user: owner, status: 404 });
    assert.deepEqual(await request(attachment.downloadPath, { user: peer }), bytes);
    const after = await sync(owner, before.serverTime);
    const projection = after.threads.find(({ id }) => id === ownerThread);
    assert.equal(projection.historyRevision, cleared.historyRevision);
    assert.equal(projection.lastContent, "");
    assert.deepEqual(after.deletedMessageIdsByThread[ownerThread], undefined);
    const clearedBootstrap = await request("/api/app/bootstrap", { user: owner });
    assert.equal(clearedBootstrap.threads.find(({ id }) => id === ownerThread).historyRevision, cleared.historyRevision);
    assert.deepEqual(clearedBootstrap.messagesByThread[ownerThread] ?? [], []);
    await management(owner, ownerThread, "clear-history", current.preferencesRevision, 409);
    const replay = await request(threadMessages(ownerThread), {
      user: owner, status: 409, body: {
        content: sent.content, clientMessageId: sent.clientMessageId, attachmentIds: [attachment.id],
      },
    });
    assert.equal(replay.error.details.code, "MESSAGE_DELETED");

    const fresh = await send(peer, peerThread, "Fresh history after clear");
    const [ownerFresh] = await request(threadMessages(ownerThread), { user: owner });
    assert.equal(ownerFresh.content, fresh.content);
    assert.equal(ownerFresh.historyRevision, cleared.historyRevision);
    const freshBootstrap = await request("/api/app/bootstrap", { user: owner });
    assert.deepEqual(freshBootstrap.messagesByThread[ownerThread].map(({ id }) => id), [ownerFresh.id]);
    const groups = await sync(owner);
    const groupThread = groups.threads.find(item => item.groupId === groupId);
    const groupBefore = await getState(owner, groupThread.id);
    await management(owner, groupThread.id, "hide", groupBefore.preferencesRevision);
    const forwarded = await request(`${threadMessages(ownerThread)}/${ownerFresh.id}/forward`, {
      user: owner, status: 201, body: { targetThreadId: groupThread.id, clientMessageId: randomUUID() },
    });
    const groupRevived = await getState(owner, groupThread.id);
    assert.equal(groupRevived.hidden, false);
    assert.equal(groupRevived.preferencesRevision, groupBefore.preferencesRevision + 2);
    assert.equal(forwarded.messages[0].threadPreferencesRevision, groupRevived.preferencesRevision);
  });

  await t.test("history pages keep exact chronological order after the cursor row is deleted", async () => {
    const [first, second, thirdAtSameTime, fourth] = [
      "10000000-0000-4000-8000-000000000001",
      "10000000-0000-4000-8000-000000000003",
      "10000000-0000-4000-8000-000000000004",
      "10000000-0000-4000-8000-000000000002",
    ];
    const { historyRevision } = await getState(owner, ownerThread);
    await query(`INSERT INTO chat_messages
      (id, thread_id, user_id, sender_type, sender_name, content, created_at, history_revision, metadata)
      SELECT fixture.id, ?, ?, 'user', 'History QA', fixture.content, fixture.created, ?, fixture.metadata
      FROM (VALUES
        (?::bpchar, 'Old first', '2024-12-01T00:00:00.123400Z'::timestamptz, '{}'::jsonb),
        (?::bpchar, 'Old second', '2024-12-01T00:00:00.123400Z'::timestamptz, '{}'::jsonb),
        (?::bpchar, 'Old third', '2024-12-01T00:00:00.123400Z'::timestamptz, '{}'::jsonb),
        (?::bpchar, 'Secret recalled content', '2024-12-01T00:00:00.123401Z'::timestamptz,
          '{"replyTo":{"messageId":"private-target","content":"Secret recalled quote"}}'::jsonb)
      ) fixture(id, content, created, metadata)`,
    [ownerThread, owner.id, historyRevision, first, second, thirdAtSameTime, fourth]);
    await query("UPDATE chat_messages SET recalled_at = created_at WHERE id = ?", [fourth]);

    const before = await history(owner, ownerThread, { limit: 2 });
    assert.equal(before.historyRevision, historyRevision);
    assert.ok(before.nextCursor);
    assert.equal(before.hasNewer, undefined);
    assert.equal(before.items[0].id, fourth);
    assert.equal(before.items[0].timelineCreatedAt, "2024-12-01T00:00:00.123401Z");
    assert.equal(before.items[0].content, "");
    assert.deepEqual(before.items[0].metadata, {});
    await removeOne(owner, ownerThread, fourth);
    const middle = await history(owner, ownerThread, { limit: 2, before: before.nextCursor });
    assert.deepEqual(middle.items.map(({ id }) => id), [second, thirdAtSameTime]);
    assert.ok(middle.nextCursor);
    assert.deepEqual(await history(owner, ownerThread, { limit: 2, before: middle.nextCursor }), {
      items: [middle.items[0]].map(item => ({ ...item, id: first, content: "Old first" })),
      nextCursor: null, historyRevision,
    });

    const around = await history(owner, ownerThread, { limit: 2, around: second.toUpperCase() });
    assert.deepEqual(around.items.map(({ id }) => id), [first, second]);
    assert.equal(around.hasNewer, true);
    assert.equal(around.nextCursor, null);
    await history(owner, ownerThread, { around: fourth }, 404);
    await history(owner, ownerThread, { around: randomUUID() }, 404);
    await history(owner, ownerThread, { around: second, before: before.nextCursor }, 400);
    await history(owner, ownerThread, { limit: 81 }, 400);
    await history(owner, ownerThread, { limit: "40.0" }, 400);
    await history(owner, ownerThread, { before: "invalid-cursor" }, 400);
    await history(null, ownerThread, {}, 401);
    await history(peer, ownerThread, {}, 404);
    await history(peer, peerThread, { before: before.nextCursor }, 400);
    await history(owner, agentThread, {}, 404);

    const state = await getState(owner, ownerThread);
    await management(owner, ownerThread, "clear-history", state.preferencesRevision);
    const stale = await history(owner, ownerThread, { before: before.nextCursor }, 409);
    assert.equal(stale.error.details.code, "CHAT_HISTORY_CHANGED");
    const empty = await history(owner, ownerThread);
    assert.deepEqual(empty, { historyRevision: historyRevision + 1, items: [], nextCursor: null });
    const fresh = await send(owner, ownerThread, "New history after stale cursor");
    assert.match(fresh.timelineCreatedAt, /\.\d{6}Z$/);
    assert.deepEqual((await history(owner, ownerThread)).items.map(({ id }) => id), [fresh.id]);
  });

  await t.test("windowed cold starts and entry routes return 40 while delta replays a larger burst", async () => {
    const ownerGroup = (await sync(owner)).threads.find(({ groupId: id }) => id === groupId);
    const peerGroup = (await sync(peer)).threads.find(({ groupId: id }) => id === groupId);
    const before = await windowedSync(owner);
    assert.equal(before.chatHistoryPaginationEnabled, true);
    // Populate the history burst across two per-thread quota windows.
    resetChatMessageSendLimitsForTests();
    const first = await send(owner, ownerThread, "Windowed delta first");
    const later = [first];
    for (let index = 1; index <= 42; index += 1) {
      if (later.length === 30) resetChatMessageSendLimitsForTests();
      later.push(await send(owner, ownerThread, `Windowed delta ${index}`));
    }

    const groups = await query(`INSERT INTO chat_messages
      (id, thread_id, user_id, sender_type, sender_name, content)
      SELECT gen_random_uuid()::text, ?, ?, 'user', 'History QA', i::text
      FROM generate_series(1, 45) AS values(i) RETURNING id`,
    [ownerGroup.id, owner.id]);
    assert.equal(groups.length, 45);

    const delta = await windowedSync(owner, before.serverTime);
    assert.equal(delta.chatHistoryPaginationEnabled, true);
    assert.deepEqual(delta.messagesByThread[ownerThread].filter(({ content }) => content.startsWith("Windowed delta")).map(({ id }) => id), later.map(({ id }) => id));

    const cold = await request("/api/app/bootstrap?history=windowed", { user: owner });
    assert.equal(cold.chatHistoryPaginationEnabled, true);
    const recentIds = later.slice(-40).map(({ id }) => id);
    assert.deepEqual(cold.messagesByThread[ownerThread].map(({ id }) => id), recentIds);
    assert.deepEqual((await windowedSync(owner)).messagesByThread[ownerThread].map(({ id }) => id), recentIds);
    assert.ok((await request("/api/app/bootstrap", { user: owner })).messagesByThread[ownerThread].length > 40);

    const openedFriend = await request(`/api/social/friends/${peer.id}/thread?history=windowed`, {
      user: owner, method: "POST",
    });
    assert.deepEqual(openedFriend.messages.map(({ id }) => id), recentIds);
    const reopenedGroup = await request("/api/chat-groups?history=windowed", { user: owner, body: groupInput });
    assert.equal(reopenedGroup.thread.id, ownerGroup.id);
    assert.equal(reopenedGroup.messages.length, 40);
    assert.ok((await request("/api/chat-groups", { user: owner, body: groupInput })).messages.length > 40);
    assert.equal((await history(owner, ownerGroup.id)).items.length, 40);
    assert.equal((await history(peer, peerGroup.id)).historyRevision, peerGroup.historyRevision);
    await history(peer, ownerGroup.id, {}, 404);
  });

  await t.test("windowed sync catches a group send blocked on a later recipient beyond the overlap", async (t) => {
    const { thread } = await request("/api/chat-groups", {
      user: owner,
      status: 201,
      body: { ...groupInput, idempotencyKey: randomUUID() },
    });
    t.after(() => query("DELETE FROM chat_groups WHERE id = ?", [thread.groupId]));
    const recipients = await query("SELECT id, user_id FROM chat_threads WHERE group_id = ? ORDER BY user_id", [thread.groupId]);
    const blocked = recipients.at(-1);
    const observed = recipients.find(({ user_id }) => user_id !== owner.id && user_id !== blocked.user_id);
    const observer = [peer, third].find(({ id }) => id === observed.user_id);
    const clientMessageId = randomUUID();
    const before = await windowedSync(observer);
    let sendResponse;
    let during;
    await withTransaction(async (connection) => {
      const [{ pid }] = await connection.query("SELECT pg_backend_pid() AS pid");
      await connection.query("SELECT id FROM chat_threads WHERE id = ? FOR NO KEY UPDATE", [blocked.id]);
      sendResponse = request(threadMessages(thread.id), {
        user: owner, status: 201, timeoutMs: 12000,
        body: { clientMessageId, content: "Group message after a blocked recipient" },
      });
      sendResponse.catch(() => {});

      let waiting;
      for (let attempt = 0; attempt < 100 && !waiting; attempt += 1) {
        [{ waiting }] = await query(`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid))
        ) AS waiting`, [pid]);
        if (!waiting) await delay(10);
      }
      assert.equal(waiting, true, "the send must be waiting for the later recipient");
      await delay(5200);
      during = await windowedSync(observer, before.serverTime);
      assert.deepEqual(during.messagesByThread[observed.id] ?? [], []);
    });
    assert.equal((await sendResponse).messages[0].clientMessageId, clientMessageId);
    const after = await windowedSync(observer, during.serverTime);
    const catchUp = after.messagesByThread[observed.id] ?? [];
    assert.deepEqual(catchUp.map(message => message.clientMessageId), [clientMessageId]);
    assert.deepEqual((await history(observer, observed.id)).items.map(message => message.id), catchUp.map(message => message.id));
  });

  await t.test("paged chat changes wait for the oldest open writer and preserve deletion and history revisions", async (t) => {
    const threadId = await createThread(third, owner);
    t.after(() => query("DELETE FROM chat_threads WHERE id = ?", [threadId]));
    const originalId = randomUUID();
    await query(`INSERT INTO chat_messages (id, user_id, thread_id, sender_type, sender_name, content)
      VALUES (?, ?, ?, 'user', 'QA', 'Message before checkpoint')`, [originalId, third.id, threadId]);

    const checkpoint = await openChatSyncCursor(third.id);
    let written;
    await withTransaction(async (connection) => {
      // A different transaction commits newer rows while this old xid blocks
      // the safe fence. It assigns no timestamp or lock on the chat tables.
      await connection.query("SELECT pg_current_xact_id()");
      written = await query(`INSERT INTO chat_messages (id, user_id, thread_id, sender_type, sender_name, content)
        SELECT gen_random_uuid(), ?, ?, 'user', 'QA', 'Paged message' FROM generate_series(1, 101) RETURNING id`,
      [third.id, threadId]);
      const held = await readChatSyncPage(third.id, checkpoint);
      assert.equal(held.hasMore, false);
      assert.ok(held.retryAfterMs > 0);
      assert.deepEqual(held.threadIds, []);
      assert.equal(held.nextCursor, checkpoint);
    });

    const first = await readChatSyncPage(third.id, checkpoint);
    assert.equal(first.hasMore, true);
    assert.equal(first.messagesByThread[threadId].length, 100);
    await assert.rejects(readChatSyncPage(owner.id, first.nextCursor), { status: 400 });
    const previousEpoch = JSON.parse(Buffer.from(first.nextCursor, "base64url"));
    previousEpoch[6] = "A".repeat(43);
    await assert.rejects(readChatSyncPage(third.id, Buffer.from(JSON.stringify(previousEpoch)).toString("base64url")), {
      status: 409, details: { code: "CHAT_SYNC_CURSOR_RESET" },
    });
    const second = await readChatSyncPage(third.id, first.nextCursor);
    assert.equal(second.hasMore, false);
    assert.equal(second.messagesByThread[threadId].length, 1);
    const delivered = [...first.messagesByThread[threadId], ...second.messagesByThread[threadId]];
    assert.deepEqual(delivered.map(({ id }) => id).sort(), written.map(({ id }) => id).sort());

    // This row came from before the checkpoint, so its recall is a correction
    // rather than a new timeline item. Deleted rows never project a body.
    await query("UPDATE chat_messages SET recalled_at = clock_timestamp() WHERE id = ?", [originalId]);
    await removeOne(third, threadId, delivered[0].id);
    const corrections = await readChatSyncPage(third.id, second.nextCursor);
    assert.deepEqual(corrections.messagesByThread, {});
    assert.deepEqual(corrections.deletedMessageIdsByThread[threadId], [delivered[0].id]);
    assert.deepEqual(corrections.updatedMessagesByThread[threadId].map(({ id, content }) => [id, content]), [[originalId, ""]]);

    const state = await getState(third, threadId);
    await management(third, threadId, "clear-history", state.preferencesRevision);
    const cleared = await readChatSyncPage(third.id, corrections.nextCursor);
    assert.deepEqual(cleared.threadIds, [threadId]);
    assert.deepEqual(cleared.deletedMessageIdsByThread, {});
    assert.deepEqual(cleared.messagesByThread, {});
    assert.deepEqual(cleared.updatedMessagesByThread, {});
  });

  await t.test("windowed deltas project old recalled messages and corrected quotes separately", async () => {
    const original = await send(owner, ownerThread, "Older message to recall");
    const originalPeer = (await request(threadMessages(peerThread), { user: peer })).find(
      ({ clientMessageId }) => clientMessageId === original.clientMessageId,
    );
    const { messages: [quote] } = await request(threadMessages(ownerThread), {
      user: owner, status: 201,
      body: { clientMessageId: randomUUID(), content: "Old reply quoting the target", replyToMessageId: original.id },
    });
    const quotePeer = (await request(threadMessages(peerThread), { user: peer })).find(
      ({ clientMessageId }) => clientMessageId === quote.clientMessageId,
    );
    await query("UPDATE chat_messages SET created_at = clock_timestamp() - INTERVAL '12 seconds' WHERE id = ANY(?::bpchar[])",
      [[original.id, originalPeer.id, quote.id, quotePeer.id]]);
    const before = await windowedSync(peer);
    await request(`${threadMessages(ownerThread)}/${original.id}/recall`, { user: owner, body: {} });
    const state = await windowedSync(peer, before.serverTime);
    const updates = state.updatedMessagesByThread[peerThread];
    assert.ok(Array.isArray(updates));
    const recalled = updates.find(({ id }) => id === originalPeer.id);
    assert.ok(recalled?.recalledAt);
    assert.equal(recalled.content, "");
    assert.equal(recalled.metadata.replyTo, undefined);
    const corrected = updates.find(({ id }) => id === quotePeer.id);
    assert.equal(corrected.metadata.replyTo.content, "");
    assert.equal(corrected.metadata.replyTo.recalledAt, recalled.recalledAt);
    assert.ok(!(state.messagesByThread[peerThread] ?? []).some(
      ({ id }) => id === originalPeer.id || id === quotePeer.id,
    ));
    await history(peer, peerThread, { around: originalPeer.id }, 404);
  });
});
