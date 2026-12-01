import assert from "node:assert/strict";
import { createHash, randomInt, randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { authenticate, createPlainToken, hashToken } from "../src/auth.js";
import { closeDatabase, query, withTransaction } from "../src/db.js";
import {
  createRequestErrorHandler,
  createRequestObservabilityMiddleware,
} from "../src/request-observability.js";
import { registerChatMessageSearchRoutes } from "../src/routes/chat-message-search-routes.js";
import { registerMessageRoutes } from "../src/routes/message-routes.js";

const enabled = process.env.RUN_CHAT_MESSAGE_SEARCH_POSTGRES === "1";
const threadPath = (thread) => "/api/threads/" + thread.id + "/messages";

test("conversation search uses account-local message history in PostgreSQL", {
  skip: !enabled && "RUN_CHAT_MESSAGE_SEARCH_POSTGRES=1 requires a loopback *_migration_test database",
  timeout: 20000,
}, async (t) => {
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(db.hostname));
  assert.match(db.pathname, /_migration_test$/);

  const users = [];
  const groupId = randomUUID();
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      await query("DELETE FROM chat_groups WHERE id = ?", [groupId]);
      await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [users]);
    } finally {
      await closeDatabase();
    }
  });

  async function createUser() {
    const id = randomUUID();
    const token = createPlainToken();
    const aiId = randomInt(100000000000, 999999999999).toString();
    users.push(id);
    await query(
      "INSERT INTO users (id, email, password_hash, display_name, ai_id) VALUES (?, ?, 'test', ?, ?)",
      [id, id + "@search.example.invalid", id, aiId],
    );
    await query(
      "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '1 hour')",
      [randomUUID(), id, hashToken(token)],
    );
    return { id, token };
  }

  async function createThread(owner, {
    kind = "direct", id = randomUUID(), peer = null, group = null, agent = null,
  } = {}) {
    await query(
      "INSERT INTO chat_threads (id, user_id, title, kind, peer_user_id, group_id, agent_id) VALUES (?, ?, 'Search QA', ?, ?, ?, ?)",
      [id, owner.id, kind, peer?.id, group, agent],
    );
    return { id, ownerId: owner.id };
  }

  async function createMessage(thread, content, {
    id = randomUUID(), sender = "user", metadata = {},
    date = "2026-01-02T04:05:06.000001Z", deleted = null, recalled = null,
    senderName = "Search QA", historyRevision = 0,
  } = {}) {
    await query(
      "INSERT INTO chat_messages (id, thread_id, user_id, sender_type, sender_name, content, metadata, created_at, deleted_at, recalled_at, history_revision) VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?)",
      [id, thread.id, thread.ownerId, sender, senderName, content, JSON.stringify(metadata), date, deleted, recalled, historyRevision],
    );
    return id;
  }


  async function createAttachment(thread, kind) {
    const id = randomUUID();
    const mimeType = { image: "image/png", video: "video/mp4", audio: "audio/mp4", file: "text/plain" }[kind];
    await query(
      `INSERT INTO chat_attachments (id, user_id, thread_id, idempotency_key,
        request_hash, kind, filename, title, mime_type, byte_size, duration_ms, content)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, thread.ownerId, thread.id, randomUUID(), "0".repeat(64), kind, kind, kind, mimeType,
        ["audio", "video"].includes(kind) ? 2000 : null, Buffer.from("a")],
    );
    return { id, kind, filename: kind, title: kind, mimeType, byteSize: 1, data: {} };
  }

  const [owner, peer] = await Promise.all([createUser(), createUser()]);
  await query(
    "INSERT INTO chat_groups (id, creator_user_id, title, idempotency_key, request_fingerprint) VALUES (?, ?, 'Search QA', ?, ?)",
    [groupId, peer.id, randomUUID(), "0".repeat(64)],
  );
  await query(
    "INSERT INTO chat_group_members (group_id, user_id, left_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
    [groupId, owner.id],
  );
  const [direct, mirror, group, agent, system, disguisedAgent] = await Promise.all([
    createThread(owner, { peer }),
    createThread(peer, { peer: owner }),
    createThread(owner, { kind: "group", group: groupId }),
    createThread(owner, { kind: "agent", agent: "search-qa" }),
    createThread(owner, { kind: "system" }),
    createThread(owner, { agent: "search-qa" }),
  ]);
  const [firstTie, secondTie] = [randomUUID(), randomUUID()].sort().reverse();
  const precise = "2026-01-02T04:05:06.000002Z";
  const [newestId, , , peerCopyId, groupResultId] = await Promise.all([
    createMessage(direct, "京都 Test-Alpha %_\\", {
      date: precise, metadata: { senderUserId: peer.id, privateTrace: "internal" },
    }),
    createMessage(direct, "test-alpha", { id: firstTie }),
    createMessage(direct, "TEST-ALPHA", { id: secondTie }),
    createMessage(mirror, "京都 test-alpha %_\\"),
    createMessage(group, "Group Test-Alpha"),
    createMessage(direct, "Test-Alpha recalled", { recalled: precise }),
    createMessage(direct, "Test-Alpha deleted", { deleted: precise }),
    createMessage(direct, "Test-Alpha agent", { sender: "agent" }),
    createMessage(direct, "Test-Alpha contribution", { metadata: { workspaceContext: { nodeId: randomUUID() } } }),
    createMessage(direct, "Test-Alpha workspace", { metadata: { agentWorkspace: { id: randomUUID() } } }),
    createMessage(direct, "Not a body match", { metadata: { replyTo: { content: "test-alpha" } } }),
    createMessage(agent, "Test-Alpha agent thread"),
    createMessage(system, "Test-Alpha system thread"),
    createMessage(disguisedAgent, "Test-Alpha direct Agent thread"),
  ]);

  const app = express();
  const logs = [];
  app.use(createRequestObservabilityMiddleware({ logger: { info: (entry) => logs.push(entry) } }));
  app.use(express.json());
  const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  registerMessageRoutes(app, { authenticate, asyncHandler, getOnlineUserIds: () => [], sendRealtimeToUser() {} });
  registerChatMessageSearchRoutes(app, { authenticate, asyncHandler });
  app.use(createRequestErrorHandler({ production: true, logger: { error: (entry) => logs.push(entry) } }));
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  const origin = "http://127.0.0.1:" + server.address().port;

  async function call(path, user, status, body) {
    const headers = user ? { Authorization: "Bearer " + user.token } : {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(response.status, status);
    if (body !== undefined || path.includes("/search/senders") || path.includes("/messages/images"))
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    if (body === undefined && status === 404 && !path.includes("/search/senders") && !path.includes("/messages/images")) return null;
    const payload = await response.json();
    return payload.data ?? payload.error;
  }

  const search = (thread, user, body, status = 200) =>
    call(threadPath(thread) + "/search", user, status, body);


  const senders = (thread, user, input = {}, status = 200) =>
    call(threadPath(thread) + "/search/senders?" + new URLSearchParams(input), user, status);

  const images = (thread, user, input = {}, status = 200) =>
    call(threadPath(thread) + "/images?" + new URLSearchParams(input), user, status);

  await t.test("pages only real conversation images around an older visible message in both directions", async () => {
    const other = await createUser();
    const thread = await createThread(owner, { peer: other });
    const [first, second, file] = await Promise.all([
      createAttachment(thread, "image"), createAttachment(thread, "image"), createAttachment(thread, "file"),
    ]);
    const date = (microseconds) => `2026-03-01T00:00:00.${String(microseconds).padStart(6, "0")}Z`;
    const insert = (time, extra = {}) => createMessage(thread, "private image caption", {
      date: date(time),
      metadata: { attachments: [first] },
      ...extra,
    });
    const oldest = await insert(1);
    const previous = await insert(2);
    const anchor = await insert(3, {
      id: "00000000-0000-4000-8000-000000000001",
      metadata: { attachments: [second, file, first] },
    });
    const sameTimestampNext = await insert(3, { id: "ffffffff-ffff-4fff-8fff-ffffffffffff" });
    const latest = await insert(200);
    const removed = await insert(4, { deleted: date(4) });
    const recalled = await insert(4, { recalled: date(4) });
    await insert(4, { metadata: { attachments: [{ ...file, kind: "image" }] } });
    await insert(4, { metadata: { attachments: [first], mergedForward: { items: [] } } });
    await Promise.all(Array.from({ length: 45 }, (_, n) =>
      createMessage(thread, "unrelated", { date: date(n + 5) }),
    ));

    await images(thread, null, { around: anchor }, 401);
    await images(thread, peer, { around: anchor }, 404);
    await images(agent, owner, { around: anchor }, 404);
    await images(thread, owner, { around: removed }, 404);
    await images(thread, owner, { around: recalled }, 404);
    await images(thread, owner, { around: anchor, direction: "older" }, 400);
    await images(thread, owner, { around: anchor, limit: 25 }, 400);
    const window = await images(thread, owner, { around: anchor, limit: 1 });
    assert.equal(window.historyRevision, 0);
    assert.deepEqual(window.items.map(item => item.messageId), [previous, anchor, sameTimestampNext]);
    assert.deepEqual(window.items[1].images.map(item => item.id), [second.id, first.id]);
    assert.equal(window.items[1].images[0].downloadPath, `/api/chat-attachments/${second.id}/content`);
    assert.ok(!JSON.stringify(window).includes("private image caption"));
    await images(thread, owner, { direction: "newer", cursor: window.olderCursor }, 400);
    await images(direct, owner, { direction: "older", cursor: window.olderCursor }, 400);
    await query("UPDATE chat_messages SET recalled_at = CURRENT_TIMESTAMP WHERE id = ?", [previous]);
    await query("DELETE FROM chat_messages WHERE id = ?", [sameTimestampNext]);
    assert.deepEqual(
      await images(thread, owner, { direction: "older", cursor: window.olderCursor }),
      { historyRevision: 0, nextCursor: null, items: [ { messageId: oldest, images: window.items[0].images } ] },
    );
    assert.deepEqual(
      (await images(thread, owner, { direction: "newer", cursor: window.newerCursor })).items
        .map(item => item.messageId),
      [latest],
    );
    await query("UPDATE chat_threads SET history_revision = 1 WHERE id = ?", [thread.id]);
    const stale = await images(thread, owner, { direction: "newer", cursor: window.newerCursor }, 409);
    assert.equal(stale.details.code, "CHAT_HISTORY_CHANGED");
    await images(thread, owner, { around: anchor }, 404);
  });

  await t.test("requires authentication and read access to an ordinary conversation", async () => {
    const body = { q: "test-alpha" };
    await search(direct, null, body, 401);
    for (const thread of [direct, group, { id: randomUUID() }]) {
      await search(thread, peer, body, 404);
    }
    for (const thread of [agent, system, disguisedAgent]) {
      await search(thread, owner, body, 404);
    }
    await call(threadPath(direct) + "/search?q=test-alpha", owner, 404);
  });

  await t.test("returns the same public DTOs as history and searches retained group and local peer copies", async () => {
    const { items, nextCursor } = await search(direct, owner, { q: " Test-aLPhA " });
    assert.deepEqual(items.map((item) => item.id), [newestId, firstTie, secondTie]);
    assert.equal(nextCursor, null);
    const history = await call(threadPath(direct), owner, 200);
    assert.deepEqual(items, items.map((item) => history.find((message) => item.id === message.id)));
    assert.equal(items[0].metadata.privateTrace, undefined);
    assert.deepEqual((await search(mirror, peer, { q: "test-alpha" })).items.map((item) => item.id), [peerCopyId]);
    assert.deepEqual((await search(group, owner, { q: "test-alpha" })).items.map((item) => item.id), [groupResultId]);
    assert.deepEqual(await search(direct, owner, { q: "test-beta" }), { items: [], nextCursor: null });
  });

  await t.test("matches SQL wildcard characters literally and keeps queries out of application logs", async () => {
    const result = await search(direct, owner, { q: "京都 test-alpha %_\\" });
    assert.deepEqual(result.items.map((item) => item.id), [newestId]);
    assert.ok(logs.some((entry) => entry.route === "/api/threads/:threadId/messages/search" && entry.status === 200));
    assert.ok(!JSON.stringify(logs).includes("test-alpha"));
  });

  await t.test("pages across microseconds and equal timestamps after recalled or deleted anchors", async () => {
    const first = await search(direct, owner, { q: "test-alpha", limit: 1 });
    assert.deepEqual(first.items.map((item) => item.id), [newestId]);
    assert.ok(first.nextCursor);
    await query("UPDATE chat_messages SET recalled_at = CURRENT_TIMESTAMP WHERE id = ?", [newestId]);
    const second = await search(direct, owner, { q: "test-alpha", cursor: first.nextCursor, limit: 1 });
    assert.deepEqual(second.items.map((item) => item.id), [firstTie]);
    assert.ok(second.nextCursor);
    await query("DELETE FROM chat_messages WHERE id = ?", [firstTie]);
    const third = await search(direct, owner, { q: "test-alpha", cursor: second.nextCursor, limit: 1 });
    assert.deepEqual(third.items.map((item) => item.id), [secondTie]);
    assert.equal(third.nextCursor, null);
    const legacyScope = createHash("sha256").update(JSON.stringify([owner.id, direct.id, "test-alpha"])).digest("base64url");
    const legacyCursor = Buffer.from(JSON.stringify([1, legacyScope, precise, newestId])).toString("base64url");
    assert.deepEqual((await search(direct, owner, { q: "test-alpha", cursor: legacyCursor })).items.map(item => item.id), [secondTie]);
    await search(group, owner, { q: "test-alpha", cursor: first.nextCursor }, 400);
    await search(direct, owner, { q: "test-beta", cursor: first.nextCursor }, 400);
    const malformed = JSON.parse(Buffer.from(first.nextCursor, "base64url").toString("utf8"));
    malformed[3] = "2026-02-31T04:05:06.000001Z";
    await search(direct, owner, {
      q: "test-alpha",
      cursor: Buffer.from(JSON.stringify(malformed)).toString("base64url"),
    }, 400);
  });

  await t.test("rejects empty, oversized, malformed, and unexpected input", async () => {
    for (const body of [
      { q: " " }, { q: "a".repeat(201) }, { q: "ab\u0000cd" }, { q: ["test-alpha"] },
      { q: "test-alpha", limit: "1" }, { q: "test-alpha", limit: 51 },
      { q: "test-alpha", ownerId: peer.id }, { q: "test-alpha", cursor: "not-a-cursor" },
      {}, { attachmentKind: "sticker" }, { senderUserId: "not-a-uuid" },
      { senderUserId: peer.id }, { startAt: "2026-01-02" }, { startAt: "2026-01-02T12:00:00" },
      { startAt: "2026-02-31T00:00:00Z" }, { startAt: "2026-01-02T00:00:00.0000001Z" },
      { startAt: "2026-01-02T00:00:00Z", endBefore: "2026-01-01T16:00:00-08:00" },
    ]) {
      await search(direct, owner, body, 400);
    }
  });

  await t.test("cancels a blocked database search and leaves subsequent requests usable", async () => {
    await withTransaction(async (connection) => {
      await connection.query("LOCK TABLE chat_messages IN ACCESS EXCLUSIVE MODE");
      const error = await search(direct, owner, { q: "test-alpha" }, 503);
      assert.equal(error.details.code, "CHAT_SEARCH_TIMEOUT");
    });
    const { items } = await search(direct, owner, { q: "test-alpha" });
    assert.deepEqual(items.map((item) => item.id), [secondTie]);
  });
  await t.test("intersects date, sender, literal text and real attachment categories", async () => {
    const start = "2026-01-03T00:00:00.000001Z";
    const end = "2026-01-03T00:00:00.000004Z";
    const [image, video, audio, file] = await Promise.all(
      ["image", "video", "audio", "file"].map(kind => createAttachment(group, kind)),
    );
    const byPeer = { senderName: "Peer visible", date: start, metadata: { senderUserId: peer.id } };
    const [imageMessage, videoMessage, audioMessage, fileMessage] = await Promise.all([
      createMessage(group, "Project 100%_\\", { ...byPeer, metadata: { ...byPeer.metadata, attachments: [image] } }),
      createMessage(group, "", { ...byPeer, metadata: { ...byPeer.metadata, attachments: [video] } }),
      createMessage(group, "", { ...byPeer, metadata: { ...byPeer.metadata, attachments: [audio] } }),
      createMessage(group, "", { ...byPeer, metadata: { ...byPeer.metadata, attachments: [file] } }),
      createMessage(group, "Project 100%_\\", {
        senderName: "Owner visible", date: "2026-01-03T00:00:00.000003Z",
        metadata: { senderUserId: owner.id, attachments: [image] },
      }),
      createMessage(group, "Project at end", {
        ...byPeer, date: end, metadata: { ...byPeer.metadata, attachments: [image] },
      }),
      createMessage(group, "Project before start", {
        ...byPeer, date: "2026-01-03T00:00:00Z", metadata: { ...byPeer.metadata, attachments: [image] },
      }),
      createMessage(group, "Project recalled", {
        ...byPeer, recalled: end, metadata: { ...byPeer.metadata, attachments: [image] },
      }),
      createMessage(group, "Project deleted", {
        ...byPeer, deleted: end, metadata: { ...byPeer.metadata, attachments: [image] },
      }),
      createMessage(group, "Project merged", {
        ...byPeer, metadata: { ...byPeer.metadata, attachments: [image], mergedForward: { items: [] } },
      }),
      createMessage(group, "Project misleading snapshot", {
        ...byPeer, metadata: { ...byPeer.metadata, attachments: [{ ...file, kind: "image" }] },
      }),
    ]);
    const range = { startAt: "2026-01-03T08:00:00.000001+08:00", endBefore: end, senderUserId: peer.id };
    for (const [attachmentKind, expected] of Object.entries({ video: videoMessage, audio: audioMessage, file: fileMessage })) {
      const page = await search(group, owner, { ...range, attachmentKind });
      assert.deepEqual(page.items.map(item => item.id), [expected]);
      assert.equal(page.items[0].metadata.attachments[0].kind, attachmentKind);
    }
    const filtered = await search(group, owner, { ...range, attachmentKind: "image", q: "%_\\" });
    assert.deepEqual(filtered.items.map(item => item.id), [imageMessage]);
    assert.deepEqual((await search(group, owner, { startAt: end, endBefore: "2026-01-03T00:00:00.000005Z" })).items.map(item => item.content), ["Project at end"]);

    const { nextCursor } = await search(group, owner, { ...range, limit: 1 });
    assert.ok(nextCursor);
    assert.equal((await search(group, owner, { ...range, startAt: start, cursor: nextCursor, limit: 1 })).items.length, 1);
    for (const changed of [
      { startAt: end, endBefore: undefined }, { endBefore: undefined }, { senderUserId: owner.id },
      { attachmentKind: "image" }, { q: "Project" },
    ]) await search(group, owner, { ...range, ...changed, cursor: nextCursor }, 400);
  });

  await t.test("lists only real senders in the caller's retained group copies and keeps stable page keys", async () => {
    const nonParticipant = randomUUID();
    const current = "2026-02-02T00:00:00.000001Z";
    await Promise.all([
      createMessage(group, "Latest named sender", {
        date: current, senderName: "Updated Sender", metadata: { senderUserId: peer.id },
      }),
      createMessage(group, "Hidden sender", {
        date: current, senderName: "Hidden Sender", deleted: current, metadata: { senderUserId: nonParticipant },
      }),
      createMessage(group, "Invalid sender id", {
        date: current, senderName: "Invalid Sender", metadata: { senderUserId: "local-preview" },
      }),
      createMessage(group, "Missing sender id", { date: current, senderName: "Missing Sender" }),
      createMessage(group, "Non-user UUID", {
        date: current, senderName: "Non-user UUID", metadata: { senderUserId: "ffffffff-ffff-ffff-ffff-ffffffffffff" },
      }),
      createMessage(mirror, "Other account messages", {
        date: current, senderName: "Other Conversation", metadata: { senderUserId: nonParticipant },
      }),
    ]);
    await senders(group, null, {}, 401);
    await senders(group, peer, {}, 404);
    await senders(direct, owner, {}, 404);
    await senders(group, owner, { limit: "0" }, 400);
    await senders(group, owner, { limit: "51" }, 400);
    await senders(group, owner, { q: "" }, 400);
    await senders(group, owner, { q: "a".repeat(201) }, 400);
    await senders(group, owner, { unexpected: "yes" }, 400);
    const first = await senders(group, owner, { limit: "1" });
    assert.ok(first.nextCursor);
    const currentIds = [owner.id, peer.id].sort();
    assert.equal(first.items[0].userId, currentIds[0]);
    await createMessage(group, "Renamed during pagination", {
      date: "2026-02-02T00:00:00.000002Z", senderName: "First renamed",
      metadata: { senderUserId: currentIds[0] },
    });
    const second = await senders(group, owner, { cursor: first.nextCursor });
    assert.deepEqual(second.items.map(item => item.userId), currentIds.slice(1));
    assert.equal(second.nextCursor, null);
    await senders(group, owner, { q: "latest", cursor: first.nextCursor }, 400);
    await search(group, owner, { senderUserId: peer.id, cursor: first.nextCursor }, 400);
    const peerName = peer.id === currentIds[0] ? "First renamed" : "Updated Sender";
    assert.deepEqual((await senders(group, owner, { q: peerName.toLowerCase() })).items, [
      { userId: peer.id, displayName: peerName },
    ]);
    assert.deepEqual((await senders(group, owner, { q: "hidden sender" })).items, []);
  });

  await t.test("rejects old generation cursors for both endpoints after clearing history", async () => {
    const groupPage = await search(group, owner, { startAt: "2026-01-01T00:00:00Z", limit: 1 });
    const senderPage = await senders(group, owner, { limit: "1" });
    assert.ok(groupPage.nextCursor);
    assert.ok(senderPage.nextCursor);
    const clearPath = `/api/threads/${group.id}/clear-history`;
    await call(clearPath, owner, 200, { baseRevision: 0 });
    const searchFailure = await search(group, owner, {
      startAt: "2026-01-01T00:00:00Z", cursor: groupPage.nextCursor,
    }, 409);
    assert.equal(searchFailure.details.code, "CHAT_HISTORY_CHANGED");
    assert.equal((await senders(group, owner, { cursor: senderPage.nextCursor }, 409)).details.code, "CHAT_HISTORY_CHANGED");
    assert.deepEqual(await senders(group, owner), { items: [], nextCursor: null });
    assert.deepEqual(await search(group, owner, { q: "Project" }), { items: [], nextCursor: null });
  });

});
