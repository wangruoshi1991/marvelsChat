import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";
import { createPlainToken, getActiveRealtimeSessionIds, hashToken } from "../src/auth.js";
import { loadChatTypingAudience } from "../src/chat-typing-repository.js";
import { closeDatabase, query } from "../src/db.js";
import { createRealtimeGateway } from "../src/realtime-gateway.js";

const enabled = process.env.RUN_CHAT_TYPING_POSTGRES === "1";

async function waitFor(predicate, description) {
  const deadline = Date.now() + 2000;
  while (!predicate() && Date.now() < deadline) await delay(10);
  assert.ok(predicate(), description);
}

test("typing routes transient WebSocket events through current PostgreSQL permissions", {
  skip: !enabled && "RUN_CHAT_TYPING_POSTGRES=1 requires a migrated loopback *_migration_test database",
  timeout: 15000,
}, async t => {
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(db.hostname));
  assert.match(db.pathname, /_migration_test$/);
  assert.match((await query("SELECT current_database() AS name"))[0].name, /_migration_test$/);

  const groupId = randomUUID();
  const users = [];
  const server = createServer();
  const lookups = [];
  const errors = [];
  let beforeNextStartLookup;
  let sessionLookups = 0;
  const gateway = createRealtimeGateway(server, {
    logger: { error: entry => errors.push(entry) },
    loadPresenceUser: async () => null,
    sessionCheckMs: 60_000,
    typingMinStartIntervalMs: 0,
    getActiveSessions: async ids => {
      sessionLookups++;
      return getActiveRealtimeSessionIds(ids);
    },
    loadTypingAudience: async (userId, threadId, options) => {
      if (!options.clearing && beforeNextStartLookup) {
        const beforeLookup = beforeNextStartLookup;
        beforeNextStartLookup = undefined;
        await beforeLookup();
      }
      const found = await loadChatTypingAudience(userId, threadId, options);
      if (!options.clearing) lookups.push(threadId);
      return found;
    },
  });
  t.after(async () => {
    await gateway.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    try {
      await query("DELETE FROM chat_groups WHERE id = ?", [groupId]);
      await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [users]);
    } finally {
      await closeDatabase();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));

  async function createAccount(label) {
    const id = randomUUID();
    const sessionId = randomUUID();
    const token = createPlainToken();
    const nickname = `${label} ${id.slice(0, 8)}`;
    users.push(id);
    await query(`INSERT INTO users (id, email, password_hash, display_name, ai_id)
      VALUES (?, ?, 'test-only', ?, ?)`,
    [id, `${id}@typing.example.invalid`, `Account ${nickname}`, randomInt(100000000000, 999999999999).toString()]);
    await query("INSERT INTO user_profiles (user_id, nickname, avatar_text) VALUES (?, ?, 'QA')", [id, nickname]);
    await query(`INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '1 hour')`, [sessionId, id, hashToken(token)]);
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime`, [`miaoxun.auth.${token}`]);
    const events = [];
    socket.on("message", data => {
      const event = JSON.parse(data);
      if (event.type === "thread.typing") events.push(event);
    });
    await new Promise((resolve, reject) => socket.once("message", resolve).once("error", reject));
    const send = (threadId, active = true) => socket.send(JSON.stringify({ type: "thread.typing", threadId, active }));
    return { id, sessionId, nickname, events, send };
  }

  async function createThread(account, kind, { peerId = null, group = null } = {}) {
    const id = randomUUID();
    await query(`INSERT INTO chat_threads (id, user_id, title, kind, agent_id, peer_user_id, group_id)
      VALUES (?, ?, 'Typing QA', ?, ?, ?, ?)`, [id, account.id, kind, kind === "agent" ? "fixture-agent" : null, peerId, group]);
    return id;
  }

  async function addFriendship(from, to) {
    await query(`INSERT INTO social_relationships (id, follower_user_id, followed_user_id, relation_type, status)
      VALUES (?, ?, ?, 'friend', 'active')`, [randomUUID(), from.id, to.id]);
  }

  function expectEvent(recipient, index, source, threadId, active) {
    const event = recipient.events[index];
    assert.ok(active ? event.ttlMs > 0 && event.ttlMs <= 6000 : event.ttlMs === 0);
    assert.deepEqual(event, {
      type: "thread.typing",
      threadId,
      userId: source.id,
      displayName: source.nickname,
      active,
      ttlMs: event.ttlMs,
    });
  }

  const [sender, peer, member, former, outsider] = await Promise.all([
    createAccount("Sender"), createAccount("Peer"), createAccount("Member"),
    createAccount("Former"), createAccount("Outsider"),
  ]);
  const [senderDirect, peerDirect, agentThread, systemThread] = await Promise.all([
    createThread(sender, "direct", { peerId: peer.id }),
    createThread(peer, "direct", { peerId: sender.id }),
    createThread(sender, "agent"),
    createThread(sender, "system"),
  ]);
  await addFriendship(sender, peer);
  await query(`INSERT INTO chat_groups (id, creator_user_id, title, idempotency_key, request_fingerprint)
    VALUES (?, ?, 'Typing QA', ?, ?)`, [groupId, sender.id, randomUUID(), "0".repeat(64)]);
  const [senderGroup, peerGroup, memberGroup, formerGroup] = await Promise.all(
    [sender, peer, member, former].map(async account => {
      await query("INSERT INTO chat_group_members (group_id, user_id) VALUES (?, ?)", [groupId, account.id]);
      return createThread(account, "group", { group: groupId });
    }),
  );
  const threadSnapshot = () => query(`SELECT id, unread_count, updated_at
    FROM chat_threads WHERE user_id = ANY(?::bpchar[]) ORDER BY id`, [users]);
  const before = await threadSnapshot();
  const candidates = [sender, peer, member, former, outsider];

  async function expectNoEvents(account, threadId) {
    const counts = candidates.map(({ events }) => events.length);
    const lookupIndex = lookups.length;
    account.send(threadId);
    await waitFor(() => lookups.length > lookupIndex, "permission lookup did not complete");
    assert.equal(lookups[lookupIndex], threadId);
    await delay(30);
    assert.deepEqual(candidates.map(({ events }) => events.length), counts);
  }

  await t.test("requires two active relationships and the sender's own ordinary thread copy", async () => {
    await expectNoEvents(sender, senderDirect);
    await addFriendship(peer, sender);
    await expectNoEvents(outsider, senderDirect);
    await expectNoEvents(sender, peerDirect);
    await expectNoEvents(sender, agentThread);
    await expectNoEvents(sender, systemThread);

    sender.send(senderDirect.toUpperCase());
    await waitFor(() => peer.events.length === 1, "active direct event");
    expectEvent(peer, 0, sender, peerDirect, true);
    sender.send(senderDirect, false);
    await waitFor(() => peer.events.length === 2, "explicit stop");
    expectEvent(peer, 1, sender, peerDirect, false);
    for (const other of [sender, member, former, outsider]) assert.deepEqual(other.events, []);
  });

  await t.test("manual offline and hidden modes prevent typing disclosure", async () => {
    sender.send(senderDirect);
    await waitFor(() => peer.events.length === 3, "active before opting out");
    await query("UPDATE users SET presence_mode = 'offline' WHERE id = ?", [sender.id]);
    sender.send(senderDirect);
    await waitFor(() => peer.events.length === 4, "existing signal cleared without another positive event");
    expectEvent(peer, 3, sender, peerDirect, false);
    await expectNoEvents(sender, senderDirect);
    await query("UPDATE users SET presence_mode = 'hidden' WHERE id = ?", [sender.id]);
    await expectNoEvents(sender, senderGroup);
    await query("UPDATE users SET presence_mode = 'online' WHERE id = ?", [sender.id]);
  });

  await t.test("group audience excludes former and disabled members and never sees draft text", async () => {
    await query(`UPDATE chat_group_members SET left_at = CURRENT_TIMESTAMP
      WHERE group_id = ? AND user_id = ?`, [groupId, former.id]);
    await expectNoEvents(former, formerGroup);
    await expectNoEvents(outsider, senderGroup);
    const groupNickname = "群内正在输入";
    await query("UPDATE chat_group_members SET group_nickname = ? WHERE group_id = ? AND user_id = ?",
      [groupNickname, groupId, sender.id]);
    const groupSender = { ...sender, nickname: groupNickname };
    sender.send(senderGroup);
    await waitFor(() => peer.events.length === 5 && member.events.length === 1, "authorized group deliveries");
    expectEvent(peer, 4, groupSender, peerGroup, true);
    expectEvent(member, 0, groupSender, memberGroup, true);
    await query("UPDATE users SET status = 'disabled' WHERE id = ?", [member.id]);
    sender.send(senderGroup, false);
    await waitFor(() => peer.events.length === 6, "current group stop delivery");
    expectEvent(peer, 5, groupSender, peerGroup, false);
    assert.equal(member.events.length, 1);
    for (const other of [sender, former, outsider]) assert.deepEqual(other.events, []);
  });

  await t.test("group mute suppresses typing starts and still permits a stop for a previously visible lease", async () => {
    const next = peer.events.length;
    const mute = interval => query(`UPDATE chat_group_members SET muted_until = clock_timestamp() + ?::interval
      WHERE group_id = ? AND user_id = ?`, [interval, groupId, sender.id]);
    const groupSender = { ...sender, nickname: "群内正在输入" };

    sender.send(senderGroup);
    await waitFor(() => peer.events.length === next + 1, "visible lease before mute");
    expectEvent(peer, next, groupSender, peerGroup, true);

    await mute("10 minutes");
    sender.send(senderGroup, false);
    await waitFor(() => peer.events.length === next + 2, "stop after mute");
    expectEvent(peer, next + 1, groupSender, peerGroup, false);
    await expectNoEvents(sender, senderGroup);

    await mute("-1 second");
    sender.send(senderGroup);
    await waitFor(() => peer.events.length === next + 3, "typing restored after expiry");
    expectEvent(peer, next + 2, groupSender, peerGroup, true);
    sender.send(senderGroup, false);
    await waitFor(() => peer.events.length === next + 4, "stop after restored lease");
    expectEvent(peer, next + 3, groupSender, peerGroup, false);
  });

  await t.test("an in-flight intent checks current privacy and both login sessions in one delivery lookup", async () => {
    const handshakeLookups = sessionLookups;
    const peerEventCount = peer.events.length;
    let beginLookup;
    let resumeLookup;
    const arrived = new Promise(resolve => { beginLookup = resolve; });
    const resume = new Promise(resolve => { resumeLookup = resolve; });
    beforeNextStartLookup = () => {
      beginLookup();
      return resume;
    };
    const lookupIndex = lookups.length;
    sender.send(senderDirect);
    try {
      await arrived;
      await query("UPDATE users SET presence_mode = 'hidden' WHERE id = ?", [sender.id]);
    } finally {
      resumeLookup();
    }
    await waitFor(() => lookups.length > lookupIndex, "privacy change precedes delivery authorization");
    assert.equal(lookups[lookupIndex], senderDirect);
    assert.equal(peer.events.length, peerEventCount);

    await query("UPDATE users SET presence_mode = 'online' WHERE id = ?", [sender.id]);
    sender.send(senderDirect);
    await waitFor(() => peer.events.length === peerEventCount + 1, "online intent reaches the connected active session");
    expectEvent(peer, peerEventCount, sender, peerDirect, true);
    sender.send(senderDirect, false);
    await waitFor(() => peer.events.length === peerEventCount + 2, "stop reaches the connected active session");
    await query("UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?", [peer.sessionId]);
    await expectNoEvents(sender, senderDirect);
    assert.equal(sessionLookups, handshakeLookups, "typing uses the delivery snapshot for session checks");
  });

  assert.deepEqual(await threadSnapshot(), before);
  assert.deepEqual(await query("SELECT id FROM chat_messages WHERE thread_id = ANY(?::bpchar[])", [before.map(({ id }) => id)]), []);
  assert.deepEqual(errors, []);
});
