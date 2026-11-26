import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { authenticate, createPlainToken, hashToken } from "../src/auth.js";
import { closeDatabase, query } from "../src/db.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { registerAppRoutes } from "../src/routes/app-routes.js";
import { registerGroupChatRoutes } from "../src/routes/group-chat-routes.js";
import { registerMessageRoutes } from "../src/routes/message-routes.js";

const enabled = process.env.RUN_CHAT_GROUP_MESSAGE_RECEIPTS_POSTGRES === "1";

test("group message receipt HTTP contract uses real recipient copies and consent", {
  skip: !enabled && "RUN_CHAT_GROUP_MESSAGE_RECEIPTS_POSTGRES=1 requires an isolated loopback *_migration_test database",
  timeout: 60000,
}, async t => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const [connection] = await query("SELECT current_database() AS name, host(inet_server_addr()) AS address");
  assert.equal(connection.name, database.pathname.slice(1));
  assert.ok(["127.0.0.1", "::1"].includes(connection.address));
  const { registerGroupMessageReceiptRoutes } = await import("../src/routes/group-message-receipt-routes.js");

  const users = [];
  const groups = [];
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    try {
      if (groups.length) await query("DELETE FROM chat_groups WHERE id=ANY(?::bpchar[])", [groups]);
      if (users.length) await query("DELETE FROM users WHERE id=ANY(?::bpchar[])", [users]);
    } finally {
      await closeDatabase();
    }
  });

  async function session(user) {
    const token = createPlainToken();
    await query("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,CURRENT_TIMESTAMP + INTERVAL '1 hour')",
      [randomUUID(), user.id, hashToken(token)]);
    return { ...user, token };
  }

  async function makeUser() {
    const id = randomUUID();
    users.push(id);
    await query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES (?,?,'test-only',?,?)",
      [id, `${id}@group-receipt.example.invalid`, `Receipt fixture ${id}`, String(randomInt(100000000000, 999999999999))]);
    return session({ id });
  }

  const [owner, first, second, newcomer, outsider] = await Promise.all(Array.from({ length: 5 }, makeUser));
  const otherDevice = await session(first);
  for (const peer of [first, second, newcomer]) {
    for (const [from, to] of [[owner, peer], [peer, owner]]) {
      await query("INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status) VALUES (?,?,?,'friend','active')",
        [randomUUID(), from.id, to.id]);
    }
  }

  const app = express();
  app.use(express.json());
  const asyncHandler = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
  const logger = { error() {} };
  const sendRealtimeToUser = () => {};
  const getOnlineUserIds = () => [];
  registerGroupChatRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser });
  registerGroupMessageReceiptRoutes(app, { authenticate, asyncHandler });
  registerMessageRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser, getOnlineUserIds, logger,
    runAgentRuntime: async () => { throw new Error("Group receipt fixtures must not invoke a supplier"); } });
  registerAppRoutes(app, {
    authenticate, asyncHandler, getOnlineUserIds,
    resolveRegisteredAgents: async () => [],
    getAgentContext: async () => ({ ownedAgents: [] }),
    getPublishedCatalog: async () => ({ products: [], entitlements: [] }),
  });
  app.use(createRequestErrorHandler({ production: true, logger }));
  await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function request(path, person, { method = "GET", body, status = 200, code } = {}) {
    const response = await fetch(origin + path, {
      method,
      headers: { "Content-Type": "application/json", ...(person ? { Authorization: `Bearer ${person.token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10000),
    });
    const envelope = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(envelope.error || {})}`);
    if (code) assert.equal(envelope.error?.details?.code, code);
    if (path.includes("/group-message-receipts/"))
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    return envelope.data;
  }

  const groupRoute = group => `/api/chat-groups/${group.id}`;
  const chatRoute = (group, user) => `/api/threads/${group.threads.get(user.id)}`;
  const receiptRoute = (group, user, action) => `${chatRoute(group, user)}/group-message-receipts/${action}`;

  async function readThreadIds(group) {
    const rows = await query("SELECT id,user_id FROM chat_threads WHERE group_id=?", [group.id]);
    group.threads = new Map(rows.map(row => [row.user_id, row.id]));
  }

  async function makeGroup() {
    const { thread } = await request("/api/chat-groups?history=windowed", owner, {
      method: "POST", status: 201,
      body: { title: "Group receipt fixture", memberUserIds: [first.id, second.id], idempotencyKey: randomUUID() },
    });
    const group = { id: thread.groupId };
    groups.push(group.id);
    await readThreadIds(group);
    return group;
  }

  async function send(group, person = owner, clientMessageId = randomUUID()) {
    const { messages } = await request(`${chatRoute(group, person)}/messages`, person, {
      method: "POST", status: 201, body: { content: "Synthetic group receipt message", clientMessageId },
    });
    return { id: messages[0].id, clientMessageId };
  }

  async function recipientCopy(group, message, person) {
    const [row] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?",
      [group.threads.get(person.id), message.clientMessageId]);
    assert.ok(row, "ordinary group fan-out creates the recipient's own copy");
    return row.id;
  }

  const baseline = (message, recipientCount, deliveredCount = 0, readCount = 0) =>
    ({ messageId: message.id, recipientCount, deliveredCount, readCount });
  const status = (group, ids, user = owner, extras = {}) =>
    request(receiptRoute(group, user, "status"), user, { method: "POST", body: { messageIds: ids }, ...extras });
  const sortReceipts = receipts => [...receipts].sort((left, right) => left.messageId.localeCompare(right.messageId));
  const getPreference = (group, user) => request(receiptRoute(group, user, "preference"), user);
  const setPreference = (group, user, shareReadReceipts, baseRevision, extras = {}) =>
    request(receiptRoute(group, user, "preference"), user, {
      method: "PATCH", body: { shareReadReceipts, baseRevision }, ...extras,
    });
  const ack = (group, user, deliveredMessageIds, readMessageIds = [], readPreferenceRevision) =>
    request(receiptRoute(group, user, "ack"), user, {
      method: "POST", body: { deliveredMessageIds, readMessageIds, readPreferenceRevision },
    });

  await t.test("only the active sender sees aggregate receipt counts and never peer identifiers", async () => {
    const group = await makeGroup();
    const outgoing = await send(group);
    const copies = await Promise.all([first, second].map(person => recipientCopy(group, outgoing, person)));
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2)] });
    assert.deepEqual(await status(group, [outgoing.id, ...copies], first), { receipts: [] });
    assert.deepEqual(await status(group, [outgoing.id, ...copies], second), { receipts: [] });
    await request(receiptRoute(group, owner, "status"), outsider, {
      method: "POST", body: { messageIds: [outgoing.id] }, status: 404, code: "GROUP_MESSAGE_RECEIPTS_UNAVAILABLE",
    });
    await request(receiptRoute(group, owner, "status"), null, {
      method: "POST", body: { messageIds: [outgoing.id] }, status: 401,
    });
    const memberOutgoing = await send(group, first);
    const ownerCopy = await recipientCopy(group, memberOutgoing, owner);
    // Owners and managers have no authority to inspect another member's own receipt row.
    assert.deepEqual(await status(group, [memberOutgoing.id, ownerCopy]), { receipts: [] });
    assert.deepEqual(await status(group, [memberOutgoing.id], first), { receipts: [baseline(memberOutgoing, 2)] });
    assert.deepEqual(await status(group, [outgoing.id, outgoing.id]), { receipts: [baseline(outgoing, 2)] });
  });

  await t.test("ACK cannot cross account or conversation boundaries and is idempotent across sessions", async () => {
    const group = await makeGroup();
    const otherGroup = await makeGroup();
    const outgoing = await send(group);
    const copy = await recipientCopy(group, outgoing, first);
    const secondCopy = await recipientCopy(group, outgoing, second);
    const crossed = await recipientCopy(otherGroup, await send(otherGroup), first);
    const initial = await getPreference(group, first);
    assert.equal(initial.shareReadReceipts, false);
    assert.deepEqual(await getPreference(group, otherDevice), initial);
    assert.deepEqual(await ack(group, first, [outgoing.id, secondCopy, crossed]), {
      acknowledgedDeliveredMessageIds: [], acknowledgedReadMessageIds: [], ...initial,
    });
    const attempts = await Promise.all([first, otherDevice, first, otherDevice].map(device =>
      ack(group, device, [copy, copy], [copy], initial.preferenceRevision)));
    for (const attempt of attempts) {
      assert.deepEqual(attempt, {
        acknowledgedDeliveredMessageIds: [copy], acknowledgedReadMessageIds: [], ...initial,
      });
    }
    const [original] = await query("SELECT group_receipt_delivered_at FROM chat_messages WHERE id=?", [copy]);
    assert.ok(original.group_receipt_delivered_at instanceof Date);
    await ack(group, otherDevice, [copy]);
    assert.deepEqual((await query("SELECT group_receipt_delivered_at FROM chat_messages WHERE id=?", [copy]))[0], original);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1)] });
    assert.deepEqual(await status(otherGroup, [outgoing.id]), { receipts: [] });
  });

  await t.test("personal unread state is private and stale consent cannot recreate disclosed reads", async () => {
    const group = await makeGroup();
    const outgoing = await send(group);
    const copy = await recipientCopy(group, outgoing, first);
    const otherCopy = await recipientCopy(group, outgoing, second);
    const off = await getPreference(group, first);
    await request(`${chatRoute(group, first)}/read`, first, { method: "POST", body: {} });
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2)] });
    const on = await setPreference(group, first, true, off.preferenceRevision);
    assert.equal(on.shareReadReceipts, true);
    assert.ok(on.preferenceRevision > off.preferenceRevision);
    assert.deepEqual(await getPreference(group, otherDevice), on);
    assert.equal((await getPreference(group, second)).shareReadReceipts, false);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2)] });
    const read = await ack(group, first, [], [copy, otherCopy], on.preferenceRevision);
    assert.deepEqual(read.acknowledgedReadMessageIds, [copy]);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1, 1)] });
    const revoked = await setPreference(group, otherDevice, false, on.preferenceRevision);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1)] });
    await setPreference(group, first, true, on.preferenceRevision, { status: 409, code: "GROUP_RECEIPT_PREFERENCE_CHANGED" });
    const allowedAgain = await setPreference(group, otherDevice, true, revoked.preferenceRevision);
    assert.ok(allowedAgain.preferenceRevision > revoked.preferenceRevision);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1)] });
    const stale = await ack(group, first, [copy], [copy], on.preferenceRevision);
    assert.deepEqual(stale.acknowledgedDeliveredMessageIds, [copy]);
    assert.deepEqual(stale.acknowledgedReadMessageIds, []);
    assert.equal(stale.preferenceRevision, allowedAgain.preferenceRevision);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1)] });
    const same = await setPreference(group, first, true, allowedAgain.preferenceRevision);
    assert.deepEqual(same, allowedAgain, "saving the same preference preserves its generation");
    const confirmed = await ack(group, otherDevice, [], [copy], allowedAgain.preferenceRevision);
    assert.deepEqual(confirmed.acknowledgedReadMessageIds, [copy]);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1, 1)] });
    await Promise.all([
      ack(group, first, [], [copy], allowedAgain.preferenceRevision),
      setPreference(group, otherDevice, false, allowedAgain.preferenceRevision),
    ]);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2, 1)] });
  });

  await t.test("new invites, leaving and rejoining preserve the original recipient denominator", async () => {
    const group = await makeGroup();
    const sent = await send(group);
    const firstCopy = await recipientCopy(group, sent, first);
    const initial = await getPreference(group, first);
    const sharing = await setPreference(group, first, true, initial.preferenceRevision);
    await ack(group, first, [], [firstCopy], sharing.preferenceRevision);
    assert.deepEqual(await status(group, [sent.id]), { receipts: [baseline(sent, 2, 1, 1)] });
    const beforeJoin = await request(groupRoute(group), owner);
    await request(`${groupRoute(group)}/members`, owner, {
      method: "POST", body: { baseRevision: beforeJoin.revision, memberUserIds: [newcomer.id] },
    });
    await readThreadIds(group);
    assert.deepEqual(await ack(group, newcomer, [firstCopy]), {
      acknowledgedDeliveredMessageIds: [], acknowledgedReadMessageIds: [], ...await getPreference(group, newcomer),
    });
    await request(`${groupRoute(group)}/membership`, first, { method: "DELETE" });
    await request(receiptRoute(group, first, "preference"), first, { status: 404, code: "GROUP_MESSAGE_RECEIPTS_UNAVAILABLE" });
    const afterLeave = await status(group, [sent.id]);
    assert.deepEqual(afterLeave, { receipts: [baseline(sent, 2, 1)] });
    const afterInvite = await request(groupRoute(group), owner);
    await request(`${groupRoute(group)}/members`, owner, {
      method: "POST", body: { baseRevision: afterInvite.revision, memberUserIds: [first.id] },
    });
    await readThreadIds(group);
    const rejoined = await getPreference(group, first);
    assert.equal(rejoined.shareReadReceipts, false);
    assert.ok(rejoined.preferenceRevision > sharing.preferenceRevision);
    assert.deepEqual(await status(group, [sent.id]), afterLeave);
    const latest = await send(group);
    assert.deepEqual(await status(group, [latest.id]), { receipts: [baseline(latest, 3)] });
  });

  await t.test("the sender can receive receipts for forwarding into a group and recall hides those receipts", async () => {
    const source = await makeGroup();
    const destination = await makeGroup();
    const sourceA = await send(source);
    const sourceB = await send(source);
    const targetThreadId = destination.threads.get(owner.id);
    const forwardKey = randomUUID();
    const forwarded = await request(`${chatRoute(source, owner)}/messages/${sourceA.id}/forward`, owner, {
      method: "POST", status: 201, body: { targetThreadId, clientMessageId: forwardKey },
    });
    const mergedKey = randomUUID();
    const merged = await request(`${chatRoute(source, owner)}/messages/forward-merged`, owner, {
      method: "POST", status: 201, body: { targetThreadId, messageIds: [sourceA.id, sourceB.id], clientMessageId: mergedKey },
    });
    const singleMessage = { id: forwarded.messages[0].id, clientMessageId: forwardKey };
    const mergedMessage = { id: merged.messages[0].id, clientMessageId: mergedKey };
    const copyA = await recipientCopy(destination, singleMessage, first);
    const copyB = await recipientCopy(destination, mergedMessage, first);
    assert.deepEqual(sortReceipts((await status(destination, [singleMessage.id, mergedMessage.id])).receipts),
      sortReceipts([baseline(singleMessage, 2), baseline(mergedMessage, 2)]));
    assert.deepEqual((await ack(destination, first, [copyA, copyB])).acknowledgedDeliveredMessageIds.sort(), [copyA, copyB].sort());
    assert.deepEqual(sortReceipts((await status(destination, [singleMessage.id, mergedMessage.id])).receipts),
      sortReceipts([baseline(singleMessage, 2, 1), baseline(mergedMessage, 2, 1)]));
    await request(`${chatRoute(destination, owner)}/messages/${mergedMessage.id}/recall`, owner, { method: "POST", body: {} });
    assert.deepEqual(await status(destination, [singleMessage.id, mergedMessage.id]), {
      receipts: [baseline(singleMessage, 2, 1)],
    });
    assert.deepEqual((await ack(destination, first, [copyB])).acknowledgedDeliveredMessageIds, []);
  });

  await t.test("deleted messages cannot be newly acknowledged and deleting an account keeps the denominator", async () => {
    const group = await makeGroup();
    const disposable = await makeUser();
    for (const [from, to] of [[owner, disposable], [disposable, owner]]) {
      await query("INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status) VALUES (?,?,?,'friend','active')",
        [randomUUID(), from.id, to.id]);
    }
    await request(`${groupRoute(group)}/members`, owner, {
      method: "POST", body: { baseRevision: (await request(groupRoute(group), owner)).revision, memberUserIds: [disposable.id] },
    });
    await readThreadIds(group);
    const outgoing = await send(group);
    const firstCopy = await recipientCopy(group, outgoing, first);
    const secondCopy = await recipientCopy(group, outgoing, second);
    const removedCopy = await recipientCopy(group, outgoing, disposable);
    await request(`${chatRoute(group, first)}/messages/${firstCopy}`, first, { method: "DELETE" });
    assert.deepEqual((await ack(group, first, [firstCopy])).acknowledgedDeliveredMessageIds, []);
    await ack(group, second, [secondCopy]);
    await request(`${chatRoute(group, second)}/messages/${secondCopy}`, second, { method: "DELETE" });
    await ack(group, disposable, [removedCopy]);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 3, 2)] });
    await query("DELETE FROM users WHERE id=?", [disposable.id]);
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 3, 1)] });
  });

  await t.test("legacy copies and copies hidden by a history reset cannot manufacture an ACK", async () => {
    const group = await makeGroup();
    const legacy = { id: randomUUID(), clientMessageId: randomUUID() };
    const legacyCopy = randomUUID();
    for (const [person, id, source] of [[owner, legacy.id, "app"], [first, legacyCopy, "group"]]) {
      await query(`INSERT INTO chat_messages(id,thread_id,user_id,sender_type,sender_name,content,metadata,client_message_id)
        VALUES (?,?,?,'user','Receipt fixture','Legacy fixture',?::jsonb,?)`,
      [id, group.threads.get(person.id), person.id, JSON.stringify({ source, senderUserId: owner.id, groupId: group.id }), legacy.clientMessageId]);
    }
    const tracked = await send(group);
    const trackedCopy = await recipientCopy(group, tracked, first);
    const prior = await getPreference(group, first);
    assert.deepEqual(await ack(group, first, [legacyCopy]), {
      acknowledgedDeliveredMessageIds: [], acknowledgedReadMessageIds: [], ...prior,
    });
    assert.deepEqual(await status(group, [legacy.id, tracked.id]), { receipts: [baseline(tracked, 2)] });
    const firstThread = chatRoute(group, first);
    const { preferencesRevision } = await request(`${firstThread}/state`, first);
    await request(`${firstThread}/clear-history`, first, { method: "POST", body: { baseRevision: preferencesRevision } });
    assert.deepEqual((await ack(group, first, [trackedCopy])).acknowledgedDeliveredMessageIds, []);
    assert.deepEqual(await status(group, [tracked.id]), { receipts: [baseline(tracked, 2)] });
  });

  await t.test("a database write failure rolls the whole receipt batch back", async () => {
    const group = await makeGroup();
    const outgoing = [await send(group), await send(group)];
    const copies = await Promise.all(outgoing.map(message => recipientCopy(group, message, first)));
    const source = `
      CREATE FUNCTION test_fail_group_receipt_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.id = '${copies[1]}' THEN RAISE EXCEPTION 'isolated receipt write failure'; END IF;
        RETURN NEW;
      END $$;
    `;
    assert.match(copies[1], /^[\da-f-]{36}$/);
    await query(source);
    try {
      await query(`CREATE TRIGGER test_fail_group_receipt_write
        BEFORE UPDATE OF group_receipt_delivered_at ON chat_messages
        FOR EACH ROW EXECUTE FUNCTION test_fail_group_receipt_write()`);
      await request(receiptRoute(group, first, "ack"), first, {
        method: "POST", body: { deliveredMessageIds: copies, readMessageIds: [] }, status: 500,
      });
      assert.deepEqual(sortReceipts((await status(group, outgoing.map(message => message.id))).receipts),
        sortReceipts(outgoing.map(message => baseline(message, 2))));
    } finally {
      await query("DROP TRIGGER IF EXISTS test_fail_group_receipt_write ON chat_messages");
      await query("DROP FUNCTION test_fail_group_receipt_write()");
    }
    assert.deepEqual((await ack(group, first, copies)).acknowledgedDeliveredMessageIds.sort(), copies.sort());
    assert.deepEqual(sortReceipts((await status(group, outgoing.map(message => message.id))).receipts),
      sortReceipts(outgoing.map(message => baseline(message, 2, 1))));
  });

  await t.test("strict batch bounds and capability disclosure preserve the group privacy boundary", async () => {
    const group = await makeGroup();
    const outgoing = await send(group);
    const copy = await recipientCopy(group, outgoing, first);
    for (const body of [
      { deliveredMessageIds: [], readMessageIds: [] },
      { deliveredMessageIds: [copy], readMessageIds: [], recipient: second.id },
      { deliveredMessageIds: Array.from({ length: 51 }, () => randomUUID()), readMessageIds: [] },
      { deliveredMessageIds: [], readMessageIds: [copy], readPreferenceRevision: -1 },
    ]) {
      await request(receiptRoute(group, first, "ack"), first, { method: "POST", body, status: 400 });
    }
    await setPreference(group, first, true, (await getPreference(group, first)).preferenceRevision, {
      body: { shareReadReceipts: true, baseRevision: 0, userId: second.id }, status: 400,
    });
    const boot = await request("/api/app/bootstrap?history=windowed", owner);
    const sync = await request("/api/app/sync?history=windowed", owner);
    assert.deepEqual(boot.chatGroupMessageReceipts, { version: 1 });
    assert.deepEqual(sync.chatGroupMessageReceipts, { version: 1 });
    const details = await request(groupRoute(group), owner);
    assert.ok(details.members.every(member => !("shareReadReceipts" in member) && !("preferenceRevision" in member)));
    assert.deepEqual(await status(group, [outgoing.id]), { receipts: [baseline(outgoing, 2)] });
    const unsuitableThread = randomUUID();
    await query("INSERT INTO chat_threads(id,user_id,title,kind) VALUES (?,?,'Unsupported receipt fixture','direct')",
      [unsuitableThread, owner.id]);
    await request(`/api/threads/${unsuitableThread}/group-message-receipts/status`, owner, {
      method: "POST", body: { messageIds: [copy] }, status: 404, code: "GROUP_MESSAGE_RECEIPTS_UNAVAILABLE",
    });
  });
});
