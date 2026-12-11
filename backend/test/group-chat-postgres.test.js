import assert from "node:assert/strict";
import crypto from "node:crypto";
import test, { before, beforeEach, after } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import sharp from "sharp";
import { query, closeDatabase, getPool } from "../src/db.js";
import { authenticate, hashPassword, hashToken } from "../src/auth.js";
import { config } from "../src/config.js";
import { createGroupChat } from "../src/group-chat-repository.js";
import { ensureFriendThreadForUser } from "../src/message-repository.js";
import { registerGroupChatRoutes } from "../src/routes/group-chat-routes.js";
import { registerAppRoutes } from "../src/routes/app-routes.js";
import { listNotificationsForUser } from "../src/notification-service.js";
import { registerAccountRoutes } from "../src/routes/account-routes.js";
import { registerMessageRoutes } from "../src/routes/message-routes.js";
import { registerChatAttachmentRoutes } from "../src/routes/chat-attachment-routes.js";
import { createRequestErrorHandler } from "../src/request-observability.js";

const enabled = process.env.RUN_GROUP_CHAT_POSTGRES === "1";
const integration = (name, work) => test(name, { skip: !enabled && "RUN_GROUP_CHAT_POSTGRES=1 requires a migrated loopback *_migration_test PostgreSQL database" }, work);
const people = Array.from({ length: 5 }, () => ({ id: crypto.randomUUID(), token: crypto.randomBytes(32).toString("hex") }));
const [owner, first, second, outsider, otherApplicant] = people;
let server, origin;
let realtime = [];
let noticeEvents = [];
let groupJoinQueueEvents = [];
const logger = { error() {} };

async function request(path, { body, person = owner, method = body === undefined ? "GET" : "POST", headers = {} } = {}) {
  const response = await fetch(`${origin}${path}`, { method,
    headers: { ...(person ? { Authorization: `Bearer ${person.token}` } : {}), "Content-Type": "application/json",
      "X-Miaoxun-AI-Contract": "1", "X-Miaoxun-Agent-Workspace": "6", ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body) }) });
  const type = response.headers.get("content-type") || "";
  return { status: response.status, ...(type.includes("application/json") ? await response.json() : { content: Buffer.from(await response.arrayBuffer()) }) };
}
const createBody = overrides => ({ title: "隔离验证群聊", memberUserIds: [first.id, second.id], idempotencyKey: crypto.randomUUID(), ...overrides });
const createForwardTarget = title => createGroupChat({ userId: owner.id, ...createBody({ title }) });
async function groupWithThreads(thread) {
  const rows = await query("SELECT id,user_id FROM chat_threads WHERE group_id=?", [thread.groupId]);
  return { thread, groupId: thread.groupId, threads: new Map(rows.map(row => [row.user_id, row.id])) };
}
async function create(overrides = {}) {
  const response = await request("/api/chat-groups", { body: createBody(overrides) });
  assert.equal(response.status, 201, JSON.stringify(response));
  assert.equal(response.data.thread.kind, "group");
  assert.ok(response.data.thread.groupId);
  return groupWithThreads(response.data.thread);
}
async function createManagedGroup(body = createBody()) {
  const result = await createGroupChat({ userId: owner.id, ...body });
  assert.equal(result.created, true);
  return groupWithThreads(result.thread);
}
const groupPath = group => `/api/chat-groups/${group.groupId}`;
const groupInfo = (group, person = owner) => request(groupPath(group), { person });
const changeGroup = (group, suffix, method, body, person = owner) =>
  request(groupPath(group) + suffix, { person, method, body });
const changeMemberMute = (group, target, baseRevision, duration, person = owner) =>
  changeGroup(group, `/members/${target.id}/mute`, "PATCH", { baseRevision, duration }, person);
const rosterMember = (groupDetails, person) => groupDetails.members.find(({ id }) => id === person.id);

function expectGroupStatus(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result));
  if (code) assert.equal(result.error?.details?.code, code, JSON.stringify(result));
  return result.data;
}
function expectGroupEvents(...recipients) {
  assert.deepEqual(realtime.map(({ userId }) => userId).sort(), recipients.map(({ id }) => id).sort());
  assert.ok(realtime.every(({ event }) => event.type === "threads.changed"));
  realtime = [];
}
const joinPath = "/api/chat-group-join/requests";
const joinCodePath = group => `${groupPath(group)}/join-code`;
const managerJoinPath = group => `${groupPath(group)}/join-requests`;
const getJoinCode = (group, person = owner) => request(joinCodePath(group), { person });
const issueJoinCode = (group, person = owner) => request(joinCodePath(group), { person, method: "POST" });
const revokeJoinCode = (group, person = owner) => request(joinCodePath(group), { person, method: "DELETE" });
const previewJoin = (person, code) => request("/api/chat-group-join/preview", { person, body: { code } });
const requestJoin = (person, code) => request(joinPath, { person, body: { code } });
const listOwnJoins = (person = outsider) => request(joinPath, { person });
const listTaskJoins = (person = owner) => request("/api/chat-group-join/pending", { person });
const cancelJoin = (person, id) => request(`${joinPath}/${id}/cancel`, { person, method: "POST" });
const listManagerJoins = (group, person = owner) => request(managerJoinPath(group), { person });
const decideJoin = (group, id, decision, person = owner) =>
  request(`${managerJoinPath(group)}/${id}/decision`, { person, body: { decision } });
function joinReceipt(response, expectedStatus, expectedRequestStatus) {
  const { request: receipt } = expectGroupStatus(response, expectedStatus);
  assert.match(receipt.id, /^[\da-f-]{36}$/);
  assert.equal(receipt.status, expectedRequestStatus);
  assert.ok(Number.isFinite(Date.parse(receipt.createdAt)));
  assert.ok(Date.parse(receipt.updatedAt) >= Date.parse(receipt.createdAt));
  return receipt;
}
function friendDirection(from, to, status = "active") {
  return query(`INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status)
    VALUES (?,?,?,'friend',?) ON CONFLICT (follower_user_id,followed_user_id,relation_type)
    DO UPDATE SET status=EXCLUDED.status`, [crypto.randomUUID(), from.id, to.id, status]);
}
async function insertExtraGroupUsers(ids) {
  const aiIdFloor = crypto.randomInt(100000000, 999999900) * 1000;
  await query(`INSERT INTO users(id,email,password_hash,display_name,ai_id)
    SELECT id, id || '@example.invalid', 'test-only', 'Group cap fixture ' || ordinal, (?::bigint + ordinal)::text
    FROM unnest(?::text[]) WITH ORDINALITY AS peers(id, ordinal)`, [aiIdFloor, ids]);
  await query(`INSERT INTO user_profiles(user_id,nickname,avatar_text)
    SELECT unnest(?::text[]), 'Group cap fixture', '群'`, [ids]);
}
async function makeExtraGroupUsersFriends(ids, person = owner) {
  await query(`INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status)
    SELECT gen_random_uuid(), ?::text, id, 'friend', 'active' FROM unnest(?::text[]) AS peers(id)
    UNION ALL SELECT gen_random_uuid(), id, ?::text, 'friend', 'active' FROM unnest(?::text[]) AS peers(id)`,
  [person.id, ids, person.id, ids]);
}
const send = (group, person, body) => request(`/api/threads/${group.threads.get(person.id)}/messages`, { person, body: { content: "隔离测试群消息", clientMessageId: crypto.randomUUID(), ...body } });
const forward = (source, targetThreadId, { person = owner, clientMessageId = crypto.randomUUID() } = {}) =>
  request(`/api/threads/${source.threadId}/messages/${source.id}/forward`, {
    person, body: { targetThreadId, clientMessageId },
  });
const forwardMerged = (threadId, messageIds, targetThreadId, { person = owner, clientMessageId = crypto.randomUUID() } = {}) =>
  request(`/api/threads/${threadId}/messages/forward-merged`, {
    person, body: { messageIds, targetThreadId, clientMessageId },
  });
const readMerged = (message, person = owner) =>
  request(`/api/threads/${message.threadId}/messages/${message.id}/merged-forward`, { person });
const upload = (threadId, kind, filename, mimeType, body, person = owner) => request(`/api/threads/${threadId}/attachments/upload`, {
  body, person,
  headers: {
    "Content-Type": "application/octet-stream",
    "Idempotency-Key": crypto.randomUUID(),
    "X-Miaoxun-Filename": filename,
    "X-Miaoxun-Attachment-Kind": kind,
    "X-Miaoxun-Attachment-Mime": mimeType,
  },
});

function audioFixture() {
  const box = (type, ...parts) => {
    const data = Buffer.concat(parts);
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length + 8);
    header.write(type, 4, "ascii");
    return Buffer.concat([header, data]);
  };
  const trackDuration = Buffer.alloc(24);
  trackDuration.writeUInt32BE(24000, 12);
  trackDuration.writeUInt32BE(36000, 16);
  const trackHandler = Buffer.alloc(20);
  trackHandler.write("soun", 8);
  return Buffer.concat([
    box("ftyp", Buffer.from("M4A \0\0\0\0isom")),
    box("moov", box("trak", box("mdia", box("mdhd", trackDuration), box("hdlr", trackHandler)))),
    box("mdat", Buffer.from("test-only-aac-bytes")),
  ]);
}

before(async () => {
  if (!enabled) return;
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  assert.match((await query("SELECT current_database() AS name"))[0].name, /_migration_test$/);
  for (const [index, person] of people.entries()) {
    const legacyAiId = String(crypto.randomInt(100000000000, 999999999999));
    const [saved] = await query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES (?,?,'test-only',?,?) RETURNING ai_id_random",
      [person.id, `${person.id}@example.invalid`, `Group fixture ${index}`, legacyAiId]);
    person.aiId = saved.ai_id_random;
    await query("INSERT INTO user_profiles(user_id,nickname,avatar_text) VALUES (?,?,'群')", [person.id, `Group fixture ${index}`]);
    await query("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,CURRENT_TIMESTAMP + INTERVAL '1 hour')", [crypto.randomUUID(), person.id, hashToken(person.token)]);
  }
  for (const peer of [first, second]) for (const [from, to] of [[owner.id, peer.id], [peer.id, owner.id]]) {
    await query("INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status) VALUES (?,?,?,'friend','active')", [crypto.randomUUID(), from, to]);
  }
  const app = express();
  app.use(express.json());
  const asyncHandler = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  const sendRealtimeToUser = (userId, event) => realtime.push({ userId, event });
  const sendNotificationChanged = (userId, kind, notice) => {
    if (kind === 'group.join.queue.changed') {
      groupJoinQueueEvents.push({ userId, notice });
    } else {
      noticeEvents.push({ userId, kind, targetId: notice.targetId });
    }
  };
  registerGroupChatRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser, sendNotificationChanged });
  registerAccountRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser });
  registerAppRoutes(app, {
    authenticate, asyncHandler, getOnlineUserIds: () => [],
    resolveRegisteredAgents: async () => [],
    getAgentContext: async () => ({ ownedAgents: [] }),
    getPublishedCatalog: async () => ({ products: [], entitlements: [] }),
  });
  registerChatAttachmentRoutes(app, { authenticate, asyncHandler });
  registerMessageRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser, getOnlineUserIds: () => [],
    logger, runAgentRuntime: async () => { throw new Error("Group chat must never invoke a model"); } });
  app.use(createRequestErrorHandler({ production: true, logger }));
  await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  if (!enabled) return;
  await query("DELETE FROM chat_groups WHERE creator_user_id=?", [owner.id]);
  await query("DELETE FROM social_relationships WHERE follower_user_id=? OR followed_user_id=?", [outsider.id, outsider.id]);
  await query("UPDATE social_relationships SET status='active' WHERE follower_user_id=? OR followed_user_id=?", [owner.id, owner.id]);
  await query("UPDATE users SET status='active' WHERE id=ANY(?::text[])", [people.map(person => person.id)]);
  realtime = [];
  noticeEvents = [];
  groupJoinQueueEvents = [];
});
after(async () => {
  if (!enabled) return;
  await new Promise(resolve => server?.close(resolve));
  await query("DELETE FROM chat_groups WHERE creator_user_id=?", [owner.id]);
  await query("DELETE FROM users WHERE id=ANY(?::text[])", [people.map(person => person.id)]);
  await closeDatabase();
});

integration("group creation persists three distinct owner conversations and notifies every member", async () => {
  const group = await create();
  assert.equal(group.threads.size, 3);
  assert.equal(new Set(group.threads.values()).size, 3);
  const members = await request(`/api/chat-groups/${group.groupId}/members`);
  assert.equal(members.status, 200);
  assert.deepEqual(members.data.map(person => person.id).sort(), [owner.id, first.id, second.id].sort());
  assert.deepEqual(realtime.map(event => event.userId).sort(), [owner.id, first.id, second.id].sort());
  assert.ok(realtime.every(item => item.event.type === "threads.changed"));
  assert.equal((await request(`/api/chat-groups/${group.groupId}/members`, { person: outsider })).status, 404);
  assert.equal((await request("/api/chat-groups", { person: null, body: createBody() })).status, 401);
});

integration("group creation rejects nonfriends, one-sided friendship, disabled peers and duplicate/self selections atomically", async () => {
  assert.equal((await request("/api/chat-groups", { body: createBody({ memberUserIds: [first.id, outsider.id] }) })).status, 403);
  for (const memberUserIds of [[first.id, first.id], [owner.id, first.id], [first.id]])
    assert.equal((await request("/api/chat-groups", { body: createBody({ memberUserIds }) })).status, 400);
  await query("UPDATE social_relationships SET status='blocked' WHERE follower_user_id=? AND followed_user_id=?", [second.id, owner.id]);
  assert.equal((await request("/api/chat-groups", { body: createBody() })).status, 403);
  await query("UPDATE social_relationships SET status='active' WHERE follower_user_id=? AND followed_user_id=?", [second.id, owner.id]);
  await query("UPDATE users SET status='disabled' WHERE id=?", [second.id]);
  assert.equal((await request("/api/chat-groups", { body: createBody() })).status, 403);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_groups WHERE creator_user_id=?", [owner.id]))[0].total, 0);
});

integration("concurrent creation reuses the same group and rejects an altered request for the key", async () => {
  const body = createBody();
  const responses = await Promise.all([request("/api/chat-groups", { body }), request("/api/chat-groups", { body: { ...body, memberUserIds: [...body.memberUserIds].reverse() } })]);
  assert.deepEqual(responses.map(result => result.status).sort(), [200, 201]);
  assert.equal(responses[0].data.thread.id, responses[1].data.thread.id);
  assert.equal((await request("/api/chat-groups", { body: { ...body, title: "Changed request" } })).status, 409);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_groups WHERE creator_user_id=?", [owner.id]))[0].total, 1);
  assert.equal(realtime.length, 3);
});

integration("group sending commits one copy per member with real author identity and independent unread state", async () => {
  const group = await create(); realtime = [];
  const sent = await send(group, owner, { content: "发给全部成员的消息" });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.messages[0].metadata.senderUserId, owner.id);
  const rows = await query("SELECT m.*,t.unread_count FROM chat_messages m JOIN chat_threads t ON t.id=m.thread_id WHERE t.group_id=?", [group.groupId]);
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.equal(row.content, "发给全部成员的消息");
    assert.equal(row.sender_type, "user");
    assert.equal(row.metadata.senderUserId, owner.id);
    assert.equal(row.metadata.groupId, group.groupId);
    assert.equal(row.metadata.source, row.user_id === owner.id ? "app" : "group");
    assert.equal(Number(row.unread_count), row.user_id === owner.id ? 0 : 1);
  }
  assert.equal(realtime.length, 2);
  assert.ok(realtime.every(item => item.event.type === "thread.message"));
  assert.equal((await request(`/api/threads/${group.threads.get(first.id)}/messages`, { person: outsider })).status, 404);
  assert.equal((await request(`/api/threads/${group.threads.get(first.id)}/read`, { person: first, body: {} })).status, 200);
  const counters = await query("SELECT user_id,unread_count FROM chat_threads WHERE group_id=?", [group.groupId]);
  assert.equal(Number(counters.find(row => row.user_id === first.id).unread_count), 0);
  assert.equal(Number(counters.find(row => row.user_id === second.id).unread_count), 1);
});

integration("concurrent send retries neither duplicate recipient copies nor increment unread twice", async () => {
  const group = await create(); realtime = [];
  const body = { content: "唯一一次交付", clientMessageId: crypto.randomUUID() };
  const responses = await Promise.all([send(group, owner, body), send(group, owner, body)]);
  assert.deepEqual(responses.map(result => result.status).sort(), [200, 201]);
  assert.equal(responses[0].data.messages[0].id, responses[1].data.messages[0].id);
  assert.equal((await send(group, owner, { ...body, content: "Changed message" })).status, 409);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_messages WHERE client_message_id=?", [body.clientMessageId]))[0].total, 3);
  assert.equal(realtime.length, 2);
  const rows = await query("SELECT unread_count FROM chat_threads WHERE group_id=? AND user_id<>?", [group.groupId, owner.id]);
  assert.ok(rows.every(row => Number(row.unread_count) === 1));
});

integration("forwarding copies exact content once and binds the client key to source and destination", async () => {
  const sourceGroup = await create();
  const targetGroup = await createForwardTarget("转发目标");
  const quoted = (await send(sourceGroup, owner, { content: "源会话的引用" })).data.messages[0];
  const source = (await send(sourceGroup, owner, {
    content: "原样  保留\n第二行",
    replyToMessageId: quoted.id,
  })).data.messages[0];
  realtime = [];
  const key = { clientMessageId: crypto.randomUUID() };
  const results = await Promise.all([
    forward(source, targetGroup.thread.id, key),
    forward(source, targetGroup.thread.id, key),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  assert.deepEqual(results[0].data, results[1].data);
  const message = results[0].data.messages[0];
  assert.equal(message.content, source.content);
  assert.deepEqual(message.metadata, { senderUserId: owner.id, forwarded: true });
  assert.equal(message.threadId, targetGroup.thread.id);
  const recipients = await query("SELECT t.unread_count,m.* FROM chat_messages m JOIN chat_threads t ON t.id=m.thread_id WHERE m.client_message_id=?", [key.clientMessageId]);
  assert.equal(recipients.length, 3);
  assert.ok(recipients.every(row => Number(row.unread_count) === Number(row.user_id !== owner.id)));
  assert.equal(realtime.length, 2);
  assert.ok(realtime.every(item => item.event.message.metadata.forwarded === true));
  assert.equal((await forward(quoted, targetGroup.thread.id, key)).status, 409);
  assert.equal((await forward(source, sourceGroup.thread.id, key)).status, 409);
  assert.equal((await forward(source, targetGroup.thread.id, { person: first })).status, 404);
  const [firstTarget] = await query("SELECT id FROM chat_threads WHERE group_id=? AND user_id=?", [targetGroup.groupId, first.id]);
  assert.equal((await forward(source, firstTarget.id)).status, 404);
  const alternateKey = { clientMessageId: crypto.randomUUID() };
  const conflicting = await Promise.all([
    forward(source, targetGroup.thread.id, alternateKey),
    forward(quoted, sourceGroup.thread.id, alternateKey),
  ]);
  assert.deepEqual(conflicting.map(result => result.status).sort(), [201, 409]);
  assert.equal((await query("SELECT COUNT(*)::int AS total FROM chat_messages WHERE client_message_id=?", [alternateKey.clientMessageId]))[0].total, 3);
});

integration("forwarding clones image, audio and file bytes for only the direct recipients", async () => {
  const sourceGroup = await create();
  const direct = (await ensureFriendThreadForUser(first.id, owner.id)).thread;
  const directPeer = (await ensureFriendThreadForUser(owner.id, first.id)).thread;
  const image = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#008877" } }).png().toBuffer();
  const uploaded = await Promise.all([
    upload(sourceGroup.thread.id, "image", "photo.png", "image/png", image),
    upload(sourceGroup.thread.id, "audio", "voice.m4a", "audio/mp4", audioFixture()),
    upload(sourceGroup.thread.id, "file", "notes.txt", "text/plain", Buffer.from("source file\n")),
  ]);
  assert.ok(uploaded.every(item => item.status === 201), JSON.stringify(uploaded));
  const original = await send(sourceGroup, owner, {
    content: "原附件说明",
    attachmentIds: uploaded.map(item => item.data.id),
  });
  assert.equal(original.status, 201);
  const [localSource] = await query("SELECT id, thread_id AS \"threadId\" FROM chat_messages WHERE thread_id = ? AND client_message_id = ?",
    [sourceGroup.threads.get(first.id), original.data.messages[0].clientMessageId]);
  const key = { person: first, clientMessageId: crypto.randomUUID() };
  realtime = [];
  const sent = await forward(localSource, direct.id, key);
  assert.equal(sent.status, 201, JSON.stringify(sent));
  const message = sent.data.messages[0];
  assert.equal(message.content, original.data.messages[0].content);
  assert.equal(message.metadata.senderUserId, first.id);
  assert.equal(message.metadata.forwarded, true);
  assert.deepEqual(message.metadata.attachments.map(item => item.kind), ["image", "audio", "file"]);
  assert.equal(message.metadata.attachments[1].durationMs, 1500);
  assert.equal(realtime.length, 1);
  assert.equal(realtime[0].userId, owner.id);
  assert.equal(realtime[0].event.threadId, directPeer.id);
  assert.equal(realtime[0].event.message.unreadSequence, 1);
  const clones = message.metadata.attachments;
  for (const [i, originalUpload] of uploaded.entries()) {
    const clone = clones[i];
    assert.notEqual(clone.id, originalUpload.data.id);
    const oldBytes = await request(originalUpload.data.downloadPath, { person: first });
    for (const recipient of [first, owner]) {
      const read = await request(clone.downloadPath, { person: recipient });
      assert.equal(read.status, 200);
      assert.deepEqual(read.content, oldBytes.content);
    }
    for (const person of [second, outsider]) {
      assert.equal((await request(clone.downloadPath, { person })).status, 404);
    }
  }
  const cloneRows = await query("SELECT user_id,thread_id FROM chat_attachments WHERE id=ANY(?::uuid[])", [clones.map(item => item.id)]);
  assert.equal(cloneRows.length, 3);
  assert.ok(cloneRows.every(row => row.user_id === first.id && row.thread_id === direct.id));

  const groupTarget = await createForwardTarget("直接聊天再转发");
  const [firstGroupTarget] = await query("SELECT id FROM chat_threads WHERE group_id=? AND user_id=?", [groupTarget.groupId, first.id]);
  const again = await forward(message, firstGroupTarget.id, { person: first });
  assert.equal(again.status, 201);
  assert.equal(again.data.messages[0].content, message.content);
  const newlyShared = again.data.messages[0].metadata.attachments[2];
  assert.notEqual(newlyShared.id, clones[2].id);
  assert.equal((await request(newlyShared.downloadPath, { person: second })).content.toString(), "source file\n");

  // Recall the original after the copy has committed. New forwards are
  // rejected, but the already delivered, separately authorized copy survives.
  const source = original.data.messages[0];
  assert.equal((await request(`/api/threads/${source.threadId}/messages/${source.id}/recall`, { body: {} })).status, 200);
  assert.equal((await request(uploaded[0].data.downloadPath, { person: first })).status, 404);
  assert.equal((await forward(localSource, direct.id, { person: first })).status, 404);
  const replay = await forward(localSource, direct.id, key);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.data, sent.data);
  assert.equal((await request(clones[0].downloadPath, { person: first })).status, 200);

  assert.equal((await request(`/api/threads/${direct.id}/messages/${message.id}/recall`, { person: first, body: {} })).status, 200);
  assert.equal((await request(clones[0].downloadPath, { person: owner })).status, 404);
  const withdrawnReceipt = await forward(localSource, direct.id, key);
  assert.equal(withdrawnReceipt.status, 200);
  assert.equal(withdrawnReceipt.data.messages[0].content, "");
  assert.equal(withdrawnReceipt.data.messages[0].metadata.attachments, undefined);
});

integration("merged forwarding saves ordered snapshots and exposes them only through destination copies", async () => {
  const group = await groupWithThreads((await createForwardTarget("合并转发来源")).thread);
  const target = (await ensureFriendThreadForUser(owner.id, first.id)).thread;
  const sourceText = (await send(group, first, { content: "第一条  保留空格\n第二行" })).data.messages[0];
  const [textCopy] = await query("SELECT id, created_at FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.thread.id, sourceText.clientMessageId]);
  const file = Buffer.from("merged fixture document\n");
  const { data: uploaded } = await upload(group.thread.id, "file", "merged.txt", "text/plain", file);
  const sourceFile = (await send(group, owner, { content: "文件说明", attachmentIds: [uploaded.id] })).data.messages[0];
  const sourceIds = [textCopy.id, sourceFile.id];
  const key = { clientMessageId: crypto.randomUUID() };
  realtime = [];
  const submissions = await Promise.all([
    forwardMerged(group.thread.id, sourceIds, target.id, key),
    forwardMerged(group.thread.id, sourceIds, target.id, key),
  ]);
  assert.deepEqual(submissions.map(result => result.status).sort(), [200, 201]);
  assert.deepEqual(submissions[0].data, submissions[1].data);
  const [card] = submissions[0].data.messages;
  assert.equal(card.content, "聊天记录");
  assert.deepEqual(card.metadata, { senderUserId: owner.id, forwarded: true, mergedForward: { itemCount: 2 } });
  assert.equal(realtime.length, 1);
  assert.equal(realtime[0].userId, first.id);
  const recipient = realtime[0].event.message;
  assert.deepEqual(recipient.metadata, card.metadata);
  assert.equal((await readMerged(recipient, null)).status, 401);
  assert.equal((await readMerged(recipient, owner)).status, 404);
  assert.equal((await readMerged(recipient, outsider)).status, 404);
  assert.equal((await readMerged(sourceFile, owner)).status, 404);
  const receivedDetail = await readMerged(recipient, first);
  assert.equal(receivedDetail.status, 200);
  assert.deepEqual(receivedDetail, await readMerged(card));
  const [firstItem, secondItem] = receivedDetail.data.items;
  assert.deepEqual(firstItem, { senderName: sourceText.senderName, content: sourceText.content, createdAt: textCopy.created_at.toISOString(), attachments: [] });
  assert.equal(secondItem.senderName, sourceFile.senderName);
  assert.equal(secondItem.content, sourceFile.content);
  assert.equal(secondItem.createdAt, sourceFile.createdAt);
  const [clone] = secondItem.attachments;
  assert.notEqual(clone.id, uploaded.id);
  assert.equal(clone.kind, "file");
  assert.deepEqual((await request(clone.downloadPath, { person: first })).content, file);
  assert.equal((await request(clone.downloadPath, { person: second })).status, 404);
  assert.equal((await forwardMerged(group.thread.id, [...sourceIds].reverse(), target.id, key)).status, 409);
  assert.equal((await forward(sourceFile, target.id, key)).status, 409);
  assert.equal((await forward(card, group.thread.id)).status, 400);
  assert.equal((await request(`/api/threads/${group.thread.id}/messages/${sourceFile.id}/recall`, { body: {} })).status, 200);
  assert.equal((await forwardMerged(group.thread.id, sourceIds, target.id)).status, 404);
  assert.equal((await forwardMerged(group.thread.id, sourceIds, target.id, key)).status, 200);
  assert.deepEqual(await readMerged(recipient, first), receivedDetail);
  assert.deepEqual((await request(clone.downloadPath, { person: first })).content, file);
  assert.equal((await request(`/api/threads/${target.id}/messages/${card.id}/recall`, { body: {} })).status, 200);
  assert.equal((await readMerged(recipient, first)).status, 404);
  assert.equal((await request(clone.downloadPath, { person: first })).status, 404);
  const rows = await query("SELECT metadata FROM chat_messages WHERE client_message_id=?", [key.clientMessageId]);
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => !row.metadata.mergedForward));
});

integration("merged forwarding rejects invalid selection and rolls back when creating destination copies fails", async () => {
  const group = await groupWithThreads((await createForwardTarget("合并转发事务来源")).thread);
  const destination = await createForwardTarget("合并转发失败定位");
  const file = Buffer.from("transaction fixture\n");
  const { data: uploaded } = await upload(group.thread.id, "file", "rollback.txt", "text/plain", file);
  const [firstSource, secondSource] = await Promise.all([
    send(group, owner, { content: "隔离测试" }).then(result => result.data.messages[0]),
    send(group, owner, { content: "隔离附件", attachmentIds: [uploaded.id] }).then(result => result.data.messages[0]),
  ]);
  const ids = [firstSource.id, secondSource.id];
  assert.equal((await forwardMerged(group.thread.id, ids.slice(0, 1), destination.thread.id)).status, 400);
  assert.equal((await forwardMerged(group.thread.id, [firstSource.id, firstSource.id.toUpperCase()], destination.thread.id)).status, 400);
  assert.equal((await forwardMerged(group.thread.id, Array.from({ length: 21 }, () => crypto.randomUUID()), destination.thread.id)).status, 400);
  assert.equal((await forwardMerged(group.thread.id, ids, destination.thread.id, { person: outsider })).status, 404);
  const key = { clientMessageId: crypto.randomUUID() };
  await query(`CREATE FUNCTION group_fixture_fail_merged() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${second.id}' AND NEW.metadata->'mergedForward' IS NOT NULL
    THEN RAISE EXCEPTION 'isolated merged forward fixture'; END IF; RETURN NEW; END $$`);
  await query("CREATE TRIGGER group_fixture_fail_merged BEFORE INSERT ON chat_messages FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_merged()");
  realtime = [];
  try {
    const beforeCounts = await query("SELECT id, unread_count FROM chat_threads WHERE group_id=? ORDER BY id", [destination.groupId]);
    assert.equal((await forwardMerged(group.thread.id, ids, destination.thread.id, key)).status, 500);
    assert.deepEqual(await query("SELECT id, unread_count FROM chat_threads WHERE group_id=? ORDER BY id", [destination.groupId]), beforeCounts);
    assert.equal((await query("SELECT COUNT(*)::int AS total FROM chat_messages WHERE client_message_id=?", [key.clientMessageId]))[0].total, 0);
    assert.equal((await query("SELECT COUNT(*)::int AS total FROM chat_attachments WHERE thread_id=?", [destination.thread.id]))[0].total, 0);
    assert.deepEqual(realtime, []);
  } finally {
    await query("DROP TRIGGER group_fixture_fail_merged ON chat_messages");
    await query("DROP FUNCTION group_fixture_fail_merged()");
  }
  assert.equal((await forwardMerged(group.thread.id, ids, destination.thread.id, key)).status, 201);
  assert.equal(realtime.length, 2);
  const [memberCopy] = realtime.filter(item => item.userId === first.id).map(item => item.event.message);
  assert.equal((await request(`/api/chat-groups/${destination.groupId}/membership`, { person: first, method: "DELETE" })).status, 200);
  assert.equal((await readMerged(memberCopy, first)).status, 200);
  const sourceThreadId = group.threads.get(first.id);
  const ownSourceIds = await query("SELECT id FROM chat_messages WHERE thread_id=? AND sender_type='user' ORDER BY created_at,id", [sourceThreadId]);
  assert.equal((await request(`/api/chat-groups/${group.groupId}/membership`, { person: first, method: "DELETE" })).status, 200);
  const direct = (await ensureFriendThreadForUser(first.id, owner.id)).thread;
  assert.equal((await forwardMerged(sourceThreadId, ownSourceIds.map(item => item.id), memberCopy.threadId, { person: first })).status, 403);
  assert.equal((await forwardMerged(sourceThreadId, ownSourceIds.map(item => item.id), direct.id, { person: first })).status, 201);
});

integration("forwarding enforces target membership, friendship and supported visible sources", async () => {
  const group = await create();
  const { groupId: targetGroupId } = await createForwardTarget("退出前可用");
  const [firstTarget] = await query("SELECT id FROM chat_threads WHERE group_id=? AND user_id=?", [targetGroupId, first.id]);
  const source = (await send(group, owner, { content: "可读的原文" })).data.messages[0];
  const [firstSource] = await query("SELECT id,thread_id AS \"threadId\" FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), source.clientMessageId]);
  const direct = (await ensureFriendThreadForUser(owner.id, first.id)).thread;
  const [agentThread] = await query(`INSERT INTO chat_threads (id,user_id,title,status_text,avatar_text,kind,agent_id)
    VALUES (?,?,'fixture','fixture','测','agent','miaoxun-butler') RETURNING id`, [crypto.randomUUID(), owner.id]);
  const systemThread = crypto.randomUUID();
  await query(`INSERT INTO chat_threads (id,user_id,title,status_text,avatar_text,kind)
    VALUES (?,?,'fixture','fixture','测','system')`, [systemThread, owner.id]);
  for (const targetThreadId of [agentThread.id, systemThread]) {
    assert.equal((await forward(source, targetThreadId)).status, 404);
    assert.equal((await forward({ id: source.id, threadId: targetThreadId }, group.thread.id)).status, 404);
  }
  assert.equal((await request(`/api/chat-groups/${targetGroupId}/membership`, { person: first, method: "DELETE" })).status, 200);
  assert.equal((await forward(firstSource, firstTarget.id, { person: first })).status, 403);
  await query("UPDATE social_relationships SET status='blocked' WHERE follower_user_id=? AND followed_user_id=?", [first.id, owner.id]);
  assert.equal((await forward(source, direct.id)).status, 403);
  await query("UPDATE social_relationships SET status='active' WHERE follower_user_id=? AND followed_user_id=?", [first.id, owner.id]);
  await query("UPDATE users SET status='disabled' WHERE id=?", [first.id]);
  assert.equal((await forward(source, direct.id)).status, 403);
  await query("UPDATE users SET status='active' WHERE id=?", [first.id]);

  const location = await request(`/api/threads/${group.thread.id}/attachments`, {
    body: { kind: "location", latitude: 30, longitude: 120 },
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  assert.equal(location.status, 201, JSON.stringify(location));
  const structured = (await send(group, owner, { attachmentIds: [location.data.id] })).data.messages[0];
  const forwardedLocation = expectGroupStatus(await forward(structured, direct.id), 201).messages[0];
  assert.deepEqual(forwardedLocation.metadata.attachments[0].data, location.data.data);
  const contact = expectGroupStatus(await request(`/api/threads/${group.thread.id}/attachments`, {
    body: { kind: "contact", userId: first.id },
    headers: { "Idempotency-Key": crypto.randomUUID() },
  }), 201);
  const unsupported = (await send(group, owner, { attachmentIds: [contact.id] })).data.messages[0];
  expectGroupStatus(await forward(unsupported, direct.id), 400, "CHAT_FORWARD_KIND_UNSUPPORTED");

  assert.equal((await request(`/api/threads/${group.thread.id}/messages/${source.id}`, { method: "DELETE" })).status, 200);
  assert.equal((await forward(source, direct.id)).status, 404);
  const sourceStatus = await request(`/api/chat-groups/${group.groupId}/membership`, { person: first, method: "DELETE" });
  assert.equal(sourceStatus.status, 200);
  const firstDirect = (await ensureFriendThreadForUser(first.id, owner.id)).thread;
  assert.equal((await forward(firstSource, firstDirect.id, { person: first })).status, 201);
});

integration("forwarding rolls back cloned attachments and counters when recipient insertion fails", async () => {
  const group = await create();
  const target = await createForwardTarget("转发回滚测试");
  const uploaded = await upload(group.thread.id, "file", "atomic.txt", "text/plain", Buffer.from("fixture"));
  assert.equal(uploaded.status, 201);
  const source = (await send(group, owner, { attachmentIds: [uploaded.data.id] })).data.messages[0];
  const clientMessageId = crypto.randomUUID();
  await query(`CREATE FUNCTION group_fixture_fail_forward() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${second.id}' AND NEW.metadata->>'forwarded' = 'true' THEN RAISE EXCEPTION 'isolated forward fixture'; END IF; RETURN NEW; END $$`);
  await query("CREATE TRIGGER group_fixture_fail_forward BEFORE INSERT ON chat_messages FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_forward()");
  realtime = [];
  try {
    assert.equal((await forward(source, target.thread.id, { clientMessageId })).status, 500);
    assert.deepEqual(await query("SELECT id FROM chat_messages WHERE client_message_id=?", [clientMessageId]), []);
    assert.deepEqual(await query("SELECT id FROM chat_attachments WHERE thread_id=?", [target.thread.id]), []);
    const counters = await query("SELECT unread_count,unread_delivered FROM chat_threads WHERE group_id=?", [target.groupId]);
    assert.ok(counters.every(row => Number(row.unread_count) === 0 && Number(row.unread_delivered) === 0));
    assert.equal(realtime.length, 0);
  } finally {
    await query("DROP TRIGGER group_fixture_fail_forward ON chat_messages");
    await query("DROP FUNCTION group_fixture_fail_forward()");
  }
  const sent = await forward(source, target.thread.id, { clientMessageId });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.messages[0].metadata.attachments.length, 1);
});

integration("forwarding shares the per-user attachment quota with uploads", async () => {
  const group = await create();
  const firstThread = group.threads.get(first.id);
  const direct = (await ensureFriendThreadForUser(first.id, owner.id)).thread;
  const uploaded = await upload(group.thread.id, "file", "quota.txt", "text/plain", Buffer.from("a"));
  assert.equal(uploaded.status, 201);
  const source = (await send(group, owner, { attachmentIds: [uploaded.data.id] })).data.messages[0];
  const [firstSource] = await query("SELECT id,thread_id AS \"threadId\" FROM chat_messages WHERE thread_id=? AND client_message_id=?", [firstThread, source.clientMessageId]);
  // Fill only the isolated sender's count limit, leaving bytes well below it.
  await query(`INSERT INTO chat_attachments(id,user_id,thread_id,idempotency_key,request_hash,kind,filename,title,mime_type,byte_size,content)
    SELECT gen_random_uuid(),?,?,gen_random_uuid(),repeat('0',64),'file','fixture.txt','Fixture','text/plain',1,convert_to('a','UTF8')
    FROM generate_series(1,?::integer - (SELECT count(*)::integer FROM chat_attachments WHERE user_id=?))`,
  [first.id, firstThread, config.chatAttachments.userMaxCount, first.id]);
  const key = { person: first, clientMessageId: crypto.randomUUID() };
  const beforeForward = realtime.length;
  const rejected = await forward(firstSource, direct.id, key);
  assert.equal(rejected.status, 409);
  assert.equal(rejected.error.details.code, "CHAT_ATTACHMENT_USER_QUOTA");
  assert.equal(realtime.length, beforeForward);
  assert.deepEqual(await query("SELECT id FROM chat_messages WHERE client_message_id=?", [key.clientMessageId]), []);
  await query("DELETE FROM chat_attachments WHERE id=(SELECT id FROM chat_attachments WHERE user_id=? AND thread_id=? LIMIT 1)", [first.id, firstThread]);
  assert.equal((await forward(firstSource, direct.id, key)).status, 201);
});

integration("bounded read preserves a later delivery and stale preference writes conflict", async () => {
  const group = await create();
  const thread = `/api/threads/${group.threads.get(first.id)}`;
  for (let count = 0; count < 3; count++) assert.equal((await send(group, owner, {})).status, 201);
  const initial = await request(`${thread}/state`, { person: first });
  const managementDefaults = { pinned: false, manualUnread: false, hidden: false, historyRevision: 0, unreadMentionCount: 0 };
  const { unreadMentionsUpdatedAt, ...initialState } = initial.data;
  assert.ok(Number.isFinite(Date.parse(unreadMentionsUpdatedAt)));
  assert.deepEqual(initialState, { ...managementDefaults, unreadSequence: 3, readSequence: 0, muted: false, preferencesRevision: 0 });
  assert.equal((await send(group, owner, {})).status, 201);
  assert.equal(realtime.filter(event => event.userId === first.id).at(-1).event.message.unreadSequence, 4);
  for (const readThrough of [initial.data.unreadSequence, 2, 3]) {
    const read = await request(`${thread}/read`, { person: first, body: { readThrough } });
    assert.equal(read.status, 200);
    assert.equal(read.data.readSequence, 3);
    assert.equal(read.data.unreadSequence, 4);
  }
  assert.equal((await request(`${thread}/read`, { person: first, body: { readThrough: 5 } })).status, 409);
  assert.equal((await request(`${thread}/state`, { person: second })).status, 404);
  const mute = (muted, baseRevision) => request(`${thread}/preferences`, {
    person: first, method: "PATCH", body: { muted, baseRevision },
  });
  const mutedState = { ...managementDefaults, unreadSequence: 4, readSequence: 3, muted: false, preferencesRevision: 1 };
  const { unreadMentionsUpdatedAt: mutedAt, ...muteReceipt } = (await mute(false, 0)).data;
  assert.ok(mutedAt > unreadMentionsUpdatedAt);
  assert.deepEqual(muteReceipt, mutedState);
  assert.equal((await mute(true, 0)).status, 409);
  assert.deepEqual((await request(`${thread}/state`, { person: first })).data,
    { unreadMentionsUpdatedAt: mutedAt, ...mutedState });
});

integration("an exited member cannot send or inspect current membership and receives no later message copies", async () => {
  const group = await create();
  assert.equal((await request(`/api/chat-groups/${group.groupId}/membership`, { person: first, method: "DELETE" })).status, 200);
  assert.equal((await send(group, first, {})).status, 403);
  assert.equal((await request(`/api/chat-groups/${group.groupId}/members`, { person: first })).status, 404);
  assert.equal((await send(group, owner, {})).status, 201);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_messages WHERE thread_id=?", [group.threads.get(first.id)]))[0].total, 0);
  const members = await request(`/api/chat-groups/${group.groupId}/members`);
  assert.deepEqual(members.data.map(person => person.id).sort(), [owner.id, second.id].sort());
});

integration("group management authorizes active participants and limits profile, role and owner changes", async () => {
  const body = createBody();
  const group = await createManagedGroup(body);
  const initial = expectGroupStatus(await groupInfo(group), 200);
  const byId = (a, b) => a.id.localeCompare(b.id);
  assert.deepEqual({ ...initial, members: [...initial.members].sort(byId) }, {
    id: group.groupId, title: body.title, announcement: "", announcementVersion: 0, announcementUnread: false,
    revision: 1, role: "owner", maxMembers: 50, canDisband: true,
    members: people.slice(0, 3).map((person, index) => ({
      id: person.id, aiId: person.aiId, name: `Group fixture ${index}`, nickname: null,
      profileName: `Group fixture ${index}`, mentionable: true, avatarText: "群", role: index === 0 ? "owner" : "member",
      mutedUntil: null,
    })).sort(byId),
  });
  expectGroupStatus(await groupInfo(group, null), 401);
  expectGroupStatus(await groupInfo(group, outsider), 404, "GROUP_NOT_FOUND");
  assert.equal(expectGroupStatus(await groupInfo(group, first), 200).role, "member");
  const patch = (person, values) => changeGroup(group, "", "PATCH", values, person);
  const role = (baseRevision, target, value, person = owner) =>
    changeGroup(group, `/members/${target.id}`, "PATCH", { baseRevision, role: value }, person);
  const transfer = (baseRevision, target, person = owner) =>
    changeGroup(group, "/ownership", "POST", { baseRevision, userId: target.id }, person);
  expectGroupStatus(await patch(first, { baseRevision: 1, title: "成员尝试改群名" }), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await patch(outsider, { baseRevision: 1, announcement: "非成员尝试修改" }), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await patch(owner, { baseRevision: 1, title: " " }), 400);
  expectGroupStatus(await patch(owner, { baseRevision: 1, announcement: "公".repeat(501) }), 400);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE"), 409, "GROUP_OWNER_TRANSFER_REQUIRED");
  expectGroupEvents();

  const promoted = expectGroupStatus(await role(1, first, "admin"), 200);
  assert.equal(promoted.revision, 2);
  assert.equal(promoted.members.find(({ id }) => id === first.id).role, "admin");
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await role(2, second, "admin", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await transfer(2, second, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeGroup(group, `/members/${owner.id}`, "DELETE", { baseRevision: 2 }, first), 403);
  expectGroupEvents();

  const title = "群资料修改后名称";
  const announcement = "群公告\n第二行";
  const profile = expectGroupStatus(await patch(first, { baseRevision: 2, title, announcement }), 200);
  assert.equal(profile.role, "admin");
  assert.equal(profile.revision, 3);
  assert.equal(profile.title, title);
  assert.equal(profile.announcement, announcement);
  expectGroupEvents(owner, first, second);
  assert.ok((await query("SELECT title FROM chat_threads WHERE group_id=?", [group.groupId])).every(row => row.title === title));

  const transferred = expectGroupStatus(await transfer(3, first), 200);
  assert.equal(transferred.role, "member");
  assert.equal(transferred.revision, 4);
  assert.equal(transferred.members.find(({ id }) => id === first.id).role, "owner");
  expectGroupEvents(owner, first, second);
  const replay = await createGroupChat({ userId: owner.id, ...body });
  assert.equal(replay.created, false);
  assert.equal(replay.thread.id, group.thread.id);
  expectGroupEvents();
  expectGroupStatus(await role(4, second, "admin"), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE"), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await groupInfo(group), 404, "GROUP_NOT_FOUND");
  assert.equal(expectGroupStatus(await groupInfo(group, first), 200).role, "owner");
  const elevated = expectGroupStatus(await role(5, second, "admin", first), 200);
  assert.equal(elevated.members.find(({ id }) => id === second.id).role, "admin");
  expectGroupEvents(first, second);
  const demoted = expectGroupStatus(await role(6, second, "member", first), 200);
  assert.equal(demoted.members.find(({ id }) => id === second.id).role, "member");
  expectGroupEvents(first, second);
  expectGroupStatus(await patch(second, { baseRevision: 7, announcement: "管理员权限已撤销" }), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, second), 200);
  expectGroupEvents(first, second);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  expectGroupEvents(first);
  expectGroupStatus(await groupInfo(group, first), 404, "GROUP_NOT_FOUND");
});

integration("group invitations enforce mutual friendship and remove permissions without partial membership writes", async () => {
  const group = await createManagedGroup();
  const invite = (baseRevision, memberUserIds, person = owner) =>
    changeGroup(group, "/members", "POST", { baseRevision, memberUserIds }, person);
  const remove = (baseRevision, target, person = owner) =>
    changeGroup(group, `/members/${target.id}`, "DELETE", { baseRevision }, person);
  expectGroupStatus(await invite(1, [outsider.id], first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await invite(1, [outsider.id]), 403, "GROUP_FRIEND_REQUIRED");
  await friendDirection(owner, outsider);
  expectGroupStatus(await invite(1, [outsider.id]), 403, "GROUP_FRIEND_REQUIRED");
  await friendDirection(outsider, owner);
  await query("UPDATE users SET status='disabled' WHERE id=?", [outsider.id]);
  expectGroupStatus(await invite(1, [outsider.id]), 403, "GROUP_FRIEND_REQUIRED");
  await query("UPDATE users SET status='active' WHERE id=?", [outsider.id]);
  expectGroupStatus(await invite(1, [outsider.id, crypto.randomUUID()]), 403, "GROUP_FRIEND_REQUIRED");
  expectGroupStatus(await invite(1, [outsider.id, outsider.id]), 400);
  assert.equal(expectGroupStatus(await groupInfo(group), 200).revision, 1);
  assert.equal((await groupWithThreads(group.thread)).threads.size, 3);
  expectGroupEvents();

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "PATCH", { baseRevision: 2, role: "admin" }), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await invite(3, [outsider.id], first), 403, "GROUP_FRIEND_REQUIRED");
  await friendDirection(first, outsider);
  await friendDirection(outsider, first);
  const invited = expectGroupStatus(await invite(3, [outsider.id], first), 200);
  assert.equal(invited.revision, 4);
  assert.equal(invited.members.find(({ id }) => id === outsider.id).role, "member");
  assert.equal((await groupWithThreads(group.thread)).threads.size, 4);
  expectGroupEvents(owner, first, second, outsider);
  expectGroupStatus(await remove(4, second, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await remove(4, outsider, second), 200);
  expectGroupEvents(owner, first, second, outsider);
  expectGroupStatus(await remove(5, second), 200);
  expectGroupEvents(owner, first, second);
  const after = expectGroupStatus(await groupInfo(group), 200);
  assert.deepEqual(after.members.map(({ id }) => id).sort(), [owner.id, first.id].sort());
});

integration("removed and departed members retain private history and rejoin without gap delivery", async () => {
  const group = await createManagedGroup();
  const sync = (person, cursor) => request(`/api/app/sync?history=windowed${cursor ? `&updatedAfter=${encodeURIComponent(cursor)}` : ""}`, { person });
  const history = person => request(`/api/threads/${group.threads.get(person.id)}/messages`, { person });
  const initial = expectGroupStatus(await sync(second), 200);
  assert.equal(initial.chatGroupManagementEnabled, true);
  assert.equal(initial.threads.find(({ id }) => id === group.threads.get(second.id)).groupMembershipStatus, "active");
  assert.equal(initial.threads.find(({ id }) => id === group.threads.get(second.id)).groupManagementRevision, 1);
  const boot = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: second }), 200);
  assert.equal(boot.chatGroupManagementEnabled, true);
  assert.equal(boot.threads.find(({ id }) => id === group.threads.get(second.id)).groupMembershipStatus, "active");
  const media = Buffer.from("群聊退群前附件");
  const attachment = expectGroupStatus(await upload(group.threads.get(first.id), "file", "before.txt", "text/plain", media, first), 201);
  const before = expectGroupStatus(await send(group, first, {
    content: "退群前保留的历史", attachmentIds: [attachment.id],
  }), 201).messages[0];
  realtime = [];
  const left = expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  assert.deepEqual(left, { ok: true, groupManagementRevision: 2 });
  expectGroupEvents(owner, first, second);
  const removed = expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "DELETE", { baseRevision: 2 }), 200);
  assert.equal(removed.revision, 3);
  expectGroupEvents(owner, second);
  for (const [person, status, revision] of [[first, "left", 2], [second, "removed", 3]]) {
    expectGroupStatus(await groupInfo(group, person), 404, "GROUP_NOT_FOUND");
    expectGroupStatus(await send(group, person, {}), 403);
    expectGroupStatus(await upload(group.threads.get(person.id), "file", "after.txt", "text/plain", media, person), 403, "GROUP_PERMISSION_REQUIRED");
    const preservedMedia = await request(attachment.downloadPath, { person });
    assert.equal(preservedMedia.status, 200);
    assert.deepEqual(preservedMedia.content, media);
    const latest = expectGroupStatus(await sync(person, initial.serverTime), 200);
    const thread = latest.threads.find(({ id }) => id === group.threads.get(person.id));
    assert.equal(thread?.groupMembershipStatus, status);
    assert.equal(thread.groupManagementRevision, revision);
    assert.deepEqual(expectGroupStatus(await history(person), 200).map(({ clientMessageId }) => clientMessageId), [before.clientMessageId]);
  }
  expectGroupEvents();
  expectGroupStatus(await changeGroup(group, "", "PATCH", { baseRevision: 3, title: "再次入群时获取新群名" }), 200);
  expectGroupEvents(owner);
  const past = expectGroupStatus(await sync(second), 200).threads.find(({ id }) => id === group.threads.get(second.id));
  assert.equal(past.title, group.thread.title);
  assert.equal(past.groupManagementRevision, 3);
  const gap = expectGroupStatus(await send(group, owner, { content: "退群间隔不可获取" }), 201).messages[0];
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_messages WHERE client_message_id=?", [gap.clientMessageId]))[0].total, 1);
  expectGroupEvents();

  const renewed = expectGroupStatus(await changeGroup(group, "/members", "POST", { baseRevision: 4, memberUserIds: [first.id, second.id] }), 200);
  assert.equal(renewed.revision, 5);
  expectGroupEvents(owner, first, second);
  assert.deepEqual((await groupWithThreads(group.thread)).threads, group.threads);
  const after = expectGroupStatus(await send(group, owner, { content: "再入群后正常收取" }), 201).messages[0];
  assert.deepEqual(realtime.map(({ userId }) => userId).sort(), [first.id, second.id].sort());
  assert.ok(realtime.every(({ event }) => event.type === "thread.message"));
  for (const person of [first, second]) {
    const thread = expectGroupStatus(await sync(person, initial.serverTime), 200).threads.find(({ id }) => id === group.threads.get(person.id));
    assert.equal(thread.title, renewed.title);
    assert.equal(thread.groupMembershipStatus, "active");
    assert.equal(thread.groupManagementRevision, 5);
    assert.deepEqual(expectGroupStatus(await history(person), 200).map(({ clientMessageId }) => clientMessageId), [before.clientMessageId, after.clientMessageId]);
  }
});

integration("group join QR is manager-issued, private, rotating, revocable and expiring", async () => {
  const group = await createManagedGroup();
  const empty = { active: false, expiresAt: null };
  for (const path of ["/api/app/bootstrap?history=windowed", "/api/app/sync?history=windowed"]) {
    const state = expectGroupStatus(await request(path, { person: outsider }), 200);
    assert.equal(state.chatGroupJoinApprovalEnabled, true);
    assert.equal(state.chatGroupJoinTaskApprovalsEnabled, true);
    assert.equal(state.chatGroupJoinTaskResultsEnabled, true);
  }
  assert.deepEqual(expectGroupStatus(await getJoinCode(group), 200), empty);
  expectGroupStatus(await getJoinCode(group, null), 401);
  expectGroupStatus(await issueJoinCode(group, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await revokeJoinCode(group, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await getJoinCode(group, outsider), 404, "GROUP_NOT_FOUND");

  const { code, expiresAt } = expectGroupStatus(await issueJoinCode(group), 201);
  assert.match(code, /^[A-Za-z0-9_-]{43}$/);
  const expiresInMs = Date.parse(expiresAt) - Date.now();
  assert.ok(expiresInMs > 86_390_000 && expiresInMs <= 86_400_000);
  assert.deepEqual(expectGroupStatus(await getJoinCode(group), 200), { active: true, expiresAt });
  assert.deepEqual(await query("SELECT code_hash FROM chat_group_join_codes WHERE group_id=?", [group.groupId]),
    [{ code_hash: crypto.createHash("sha256").update(code).digest("hex") }]);
  expectGroupStatus(await previewJoin(null, code), 401);
  expectGroupStatus(await previewJoin(outsider, "not a QR code"), 400);
  assert.deepEqual(expectGroupStatus(await previewJoin(outsider, code), 200), { groupTitle: group.thread.title });
  expectGroupStatus(await previewJoin(first, code), 409, "GROUP_MEMBER_ALREADY_ACTIVE");
  assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200), { requests: [] });
  expectGroupStatus(await groupInfo(group, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupEvents();

  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  const replacement = expectGroupStatus(await issueJoinCode(group), 201);
  assert.notEqual(replacement.code, code);
  expectGroupStatus(await previewJoin(outsider, code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  assert.deepEqual(joinReceipt(await requestJoin(outsider, replacement.code), 200, "pending"), pending);

  await query("UPDATE chat_group_join_codes SET expires_at = clock_timestamp() - INTERVAL '1 minute' WHERE group_id=?", [group.groupId]);
  assert.deepEqual(expectGroupStatus(await getJoinCode(group), 200), empty);
  expectGroupStatus(await previewJoin(otherApplicant, replacement.code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, replacement.code), 404, "GROUP_JOIN_CODE_INVALID");

  const live = expectGroupStatus(await issueJoinCode(group), 201);
  assert.deepEqual(expectGroupStatus(await revokeJoinCode(group), 200), empty);
  assert.deepEqual(expectGroupStatus(await revokeJoinCode(group), 200), empty);
  expectGroupStatus(await previewJoin(otherApplicant, live.code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, live.code), 404, "GROUP_JOIN_CODE_INVALID");
  assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200).requests, [pending]);
  const queue = expectGroupStatus(await listManagerJoins(group), 200).requests;
  assert.deepEqual(queue, [{ ...pending, applicant: { id: outsider.id, displayName: "Group fixture 3" } }]);
  expectGroupEvents();
});

integration("group join tasks keep approved and rejected results visible only to current managers and invalidate their task list once", async () => {
  const group = await createManagedGroup();
  const other = await createManagedGroup(createBody({ title: "另一个隔离验证群聊" }));
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const { code: otherCode } = expectGroupStatus(await issueJoinCode(other), 201);
  const readTasks = async person => expectGroupStatus(await listTaskJoins(person), 200);
  const readTaskJoins = async person => (await readTasks(person)).requests;
  const readTaskResults = async person => (await readTasks(person)).resolvedRequests;
  const expectQueueEvents = (...recipients) => {
    assert.deepEqual(groupJoinQueueEvents.map(event => event.userId).sort(), recipients.map(person => person.id).sort());
    assert.ok(groupJoinQueueEvents.every(event => event.notice == null));
    groupJoinQueueEvents = [];
  };
  expectGroupStatus(await listTaskJoins(null), 401);
  assert.deepEqual(await readTasks(owner), { requests: [], resolvedRequests: [] });

  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  expectQueueEvents(owner, first);
  joinReceipt(await requestJoin(outsider, code), 200, "pending");
  expectQueueEvents();
  const otherPending = joinReceipt(await requestJoin(otherApplicant, otherCode), 201, "pending");
  expectQueueEvents(owner);
  const ownerQueue = await readTaskJoins(owner);
  assert.deepEqual(ownerQueue.map(item => item.id), [otherPending.id, pending.id]);
  assert.deepEqual(await readTaskJoins(first), [{
    ...pending,
    groupId: group.groupId,
    applicant: { id: outsider.id, displayName: "Group fixture 3" },
  }]);
  assert.deepEqual(await readTaskResults(owner), []);
  for (const person of [second, outsider, otherApplicant]) {
    assert.deepEqual(await readTasks(person), { requests: [], resolvedRequests: [] });
  }

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 2, role: "member" }), 200);
  assert.deepEqual(await readTasks(first), { requests: [], resolvedRequests: [] });
  expectGroupStatus(await decideJoin(group, pending.id, "approve", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectQueueEvents();
  joinReceipt(await cancelJoin(outsider, pending.id), 200, "cancelled");
  expectQueueEvents(owner);
  joinReceipt(await cancelJoin(outsider, pending.id), 200, "cancelled");
  expectQueueEvents();
  assert.deepEqual((await readTaskJoins(owner)).map(item => item.id), [otherPending.id]);
  assert.deepEqual(await readTaskResults(owner), []);
  const rejected = joinReceipt(await decideJoin(other, otherPending.id, "reject"), 200, "rejected");
  expectQueueEvents(owner);
  joinReceipt(await decideJoin(other, otherPending.id, "reject"), 200, "rejected");
  expectQueueEvents();
  assert.deepEqual(await readTaskJoins(owner), []);
  assert.deepEqual(await readTaskResults(owner), [{ ...rejected, groupId: other.groupId }]);
  assert.deepEqual(await readTaskResults(first), []);
  assert.deepEqual(noticeEvents, [{ userId: otherApplicant.id, kind: "group.join.rejected", targetId: otherPending.id }]);
  const result = (await listNotificationsForUser(otherApplicant.id)).find(notice => notice.targetId === otherPending.id);
  assert.equal(result?.body, "在讯页的任务中查看结果。");
  assert.equal(result.payload.groupTitle, otherPending.groupTitle);

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 3, role: "admin" }), 200);
  const renewed = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  expectQueueEvents(owner, first);
  const approved = joinReceipt(await decideJoin(group, renewed.id, "approve", first), 200, "approved");
  expectQueueEvents(owner, first);
  const approvedTask = { ...approved, groupId: group.groupId };
  assert.deepEqual(await readTasks(owner), {
    requests: [],
    resolvedRequests: [approvedTask, { ...rejected, groupId: other.groupId }],
  });
  assert.deepEqual(await readTasks(first), { requests: [], resolvedRequests: [approvedTask] });
  for (const person of [second, outsider, otherApplicant]) {
    assert.deepEqual(await readTasks(person), { requests: [], resolvedRequests: [] });
  }
  assert.deepEqual(joinReceipt(await decideJoin(group, renewed.id, "approve"), 200, "approved"), approved);
  expectQueueEvents();
  assert.deepEqual(await readTaskResults(first), [approvedTask]);
  const groupRevision = expectGroupStatus(await groupInfo(group), 200).revision;
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: groupRevision, role: "member" }), 200);
  assert.deepEqual(await readTasks(first), { requests: [], resolvedRequests: [] });
  expectGroupStatus(await decideJoin(group, renewed.id, "approve", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectQueueEvents();
});

integration("group join task result history is bounded by decision time and ID, independently of pending requests", async () => {
  const group = await createManagedGroup();
  const other = await createManagedGroup(createBody({ title: "其他待审批群聊" }));
  const { code } = expectGroupStatus(await issueJoinCode(other), 201);
  const pending = joinReceipt(await requestJoin(otherApplicant, code), 201, "pending");
  const tiedIds = Array.from({ length: 105 }, () => crypto.randomUUID()).sort().reverse();
  const cancelledId = crypto.randomUUID();
  await query(`
    INSERT INTO chat_group_join_requests (id, group_id, applicant_user_id, group_title, status, created_at, updated_at)
    SELECT id, ?, ?, ?, 'rejected', '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z'
    FROM unnest(?::uuid[]) AS history(id)`, [group.groupId, outsider.id, group.thread.title, tiedIds]);
  const newestId = crypto.randomUUID();
  await query(`
    INSERT INTO chat_group_join_requests (id, group_id, applicant_user_id, group_title, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'approved', '2026-10-01T00:00:00Z', '2026-11-03T00:00:00Z'),
      (?, ?, ?, ?, 'cancelled', '2026-10-01T00:00:00Z', '2026-11-04T00:00:00Z')`,
  [newestId, group.groupId, outsider.id, group.thread.title, cancelledId, group.groupId, outsider.id, group.thread.title]);
  const tasks = expectGroupStatus(await listTaskJoins(owner), 200);
  assert.deepEqual(tasks.requests.map(item => item.id), [pending.id]);
  assert.deepEqual(tasks.resolvedRequests.map(item => item.id), [newestId, ...tiedIds.slice(0, 99)]);
  assert.ok(tasks.resolvedRequests.every(item => item.groupId === group.groupId && ["approved", "rejected"].includes(item.status)));
  assert.deepEqual(expectGroupStatus(await listTaskJoins(first), 200), { requests: [], resolvedRequests: [] });
});

integration("group join requests isolate applicants, serialize retries and expose withdrawal and rejection", async () => {
  const group = await createManagedGroup();
  const unrelated = await createManagedGroup(createBody({ title: "另一测试群" }));
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  expectGroupStatus(await requestJoin(null, code), 401);
  expectGroupStatus(await listOwnJoins(null), 401);
  expectGroupStatus(await requestJoin(second, code), 409, "GROUP_MEMBER_ALREADY_ACTIVE");
  const attempts = await Promise.all([requestJoin(outsider, code), requestJoin(outsider, code)]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 201]);
  const original = joinReceipt(attempts.find(({ status }) => status === 201), 201, "pending");
  assert.deepEqual(original, joinReceipt(attempts.find(({ status }) => status === 200), 200, "pending"));
  assert.equal(original.threadId, null);
  assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200).requests, [original]);
  assert.deepEqual(expectGroupStatus(await listOwnJoins(otherApplicant), 200).requests, []);
  expectGroupStatus(await cancelJoin(otherApplicant, original.id), 404, "GROUP_JOIN_REQUEST_NOT_FOUND");
  expectGroupStatus(await listManagerJoins(group, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await listManagerJoins(group, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await decideJoin(unrelated, original.id, "approve"), 404, "GROUP_JOIN_REQUEST_NOT_FOUND");
  expectGroupStatus(await decideJoin(group, original.id, "approve", first), 403, "GROUP_PERMISSION_REQUIRED");
  assert.equal((await groupWithThreads(group.thread)).threads.has(outsider.id), false);

  const withdrawn = joinReceipt(await cancelJoin(outsider, original.id), 200, "cancelled");
  assert.equal(withdrawn.id, original.id);
  assert.equal(withdrawn.threadId, null);
  assert.deepEqual(joinReceipt(await cancelJoin(outsider, original.id), 200, "cancelled"), withdrawn);
  expectGroupStatus(await decideJoin(group, original.id, "approve"), 409, "GROUP_JOIN_REQUEST_RESOLVED");
  assert.deepEqual(expectGroupStatus(await listManagerJoins(group), 200).requests, []);

  const fresh = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  assert.notEqual(fresh.id, original.id);
  const rejected = joinReceipt(await decideJoin(group, fresh.id, "reject"), 200, "rejected");
  assert.equal(rejected.threadId, null);
  assert.deepEqual(joinReceipt(await decideJoin(group, fresh.id, "reject"), 200, "rejected"), rejected);
  assert.deepEqual(noticeEvents, [{ userId: outsider.id, kind: "group.join.rejected", targetId: fresh.id }]);
  const notices = (await listNotificationsForUser(outsider.id)).filter(notice => notice.targetId === fresh.id);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].readAt, null);
  assert.equal(notices[0].targetType, "group_join_request");
  assert.equal(notices[0].actorUserId, null);
  assert.ok(!(await listNotificationsForUser(otherApplicant.id)).some(notice => notice.targetId === fresh.id));
  expectGroupStatus(await cancelJoin(outsider, fresh.id), 409, "GROUP_JOIN_REQUEST_RESOLVED");
  expectGroupStatus(await decideJoin(group, fresh.id, "approve"), 409, "GROUP_JOIN_REQUEST_RESOLVED");
  assert.deepEqual(expectGroupStatus(await listManagerJoins(group), 200).requests, []);
  assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200).requests.map(({ id, status }) => ({ id, status })),
    [{ id: fresh.id, status: "rejected" }, { id: original.id, status: "cancelled" }]);
  expectGroupStatus(await groupInfo(group, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupEvents();
});

integration("group join QR becomes unavailable without an active owner or admin", async () => {
  const group = await createManagedGroup();
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  await query("UPDATE users SET status='disabled' WHERE id=?", [owner.id]);
  expectGroupStatus(await previewJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  await query("UPDATE users SET status='active' WHERE id=?", [owner.id]);
  expectGroupStatus(await previewJoin(otherApplicant, code), 200);
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "DELETE", { baseRevision: 1 }), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "DELETE", { baseRevision: 2 }), 200);
  expectGroupEvents(owner, second);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE"), 200);
  expectGroupEvents(owner);
  expectGroupStatus(await previewJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200).requests, [pending]);
  joinReceipt(await cancelJoin(outsider, pending.id), 200, "cancelled");
  expectGroupEvents();
});

integration("group join approval rechecks the manager and preserves the applicant's history boundary", async () => {
  const group = await createManagedGroup();
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  expectGroupEvents(owner, first, second);
  const { code } = expectGroupStatus(await issueJoinCode(group, first), 201);
  const neverDelivered = expectGroupStatus(await send(group, owner, { content: "入群之前不可见" }), 201).messages[0];
  realtime = [];
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 2, role: "member" }), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await decideJoin(group, pending.id, "approve", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await revokeJoinCode(group, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await revokeJoinCode(group), 200);
  expectGroupEvents();

  const concurrent = await Promise.all([decideJoin(group, pending.id, "approve"), decideJoin(group, pending.id, "approve")]);
  for (const result of concurrent) {
    const approved = joinReceipt(result, 200, "approved");
    assert.equal(approved.id, pending.id);
    assert.equal(approved.threadId, null);
  }
  assert.deepEqual(concurrent[0].data, concurrent[1].data);
  assert.deepEqual(noticeEvents, [{ userId: outsider.id, kind: "group.join.approved", targetId: pending.id }]);
  assert.equal((await listNotificationsForUser(outsider.id)).filter(notice => notice.targetId === pending.id).length, 1);
  expectGroupEvents(owner, first, second, outsider);
  const joined = expectGroupStatus(await listOwnJoins(), 200).requests[0];
  assert.equal(joined.status, "approved");
  assert.equal(joined.threadId, (await groupWithThreads(group.thread)).threads.get(outsider.id));
  assert.equal(expectGroupStatus(await groupInfo(group, outsider), 200).role, "member");
  const readHistory = () => request(`/api/threads/${joined.threadId}/messages`, { person: outsider });
  assert.deepEqual(expectGroupStatus(await readHistory(), 200), []);

  const retained = expectGroupStatus(await send(group, owner, { content: "在群期间可见" }), 201).messages[0];
  realtime = [];
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, outsider), 200);
  expectGroupEvents(owner, first, second, outsider);
  assert.equal(expectGroupStatus(await listOwnJoins(), 200).requests[0].threadId, null);
  const gap = expectGroupStatus(await send(group, owner, { content: "离开间隔不可见" }), 201).messages[0];
  realtime = [];
  const again = expectGroupStatus(await issueJoinCode(group), 201);
  const rejoin = joinReceipt(await requestJoin(outsider, again.code), 201, "pending");
  assert.notEqual(rejoin.id, pending.id);
  joinReceipt(await decideJoin(group, rejoin.id, "approve"), 200, "approved");
  expectGroupEvents(owner, first, second, outsider);
  assert.equal(expectGroupStatus(await listOwnJoins(), 200).requests[0].threadId, joined.threadId);
  assert.deepEqual(expectGroupStatus(await readHistory(), 200).map(({ clientMessageId }) => clientMessageId),
    [retained.clientMessageId]);
  assert.deepEqual(await query("SELECT client_message_id FROM chat_messages WHERE thread_id=? AND client_message_id=ANY(?::text[])",
    [joined.threadId, [neverDelivered.clientMessageId, gap.clientMessageId]]), []);
  assert.equal((await groupWithThreads(group.thread)).threads.size, 4);
});

integration("group join approval rolls back request and membership on thread failure and reconciles friend invitation", async () => {
  const group = await createManagedGroup();
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  await query("UPDATE users SET status='disabled' WHERE id=?", [outsider.id]);
  expectGroupStatus(await decideJoin(group, pending.id, "approve"), 409, "GROUP_JOIN_APPLICANT_UNAVAILABLE");
  expectGroupEvents();
  await query("UPDATE users SET status='active' WHERE id=?", [outsider.id]);
  await query(`CREATE FUNCTION group_fixture_fail_join_thread() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.group_id = '${group.groupId}' AND NEW.user_id = '${outsider.id}' THEN
      RAISE EXCEPTION 'isolated group join thread fixture';
    END IF;
    RETURN NEW;
  END $$`);
  await query("CREATE TRIGGER group_fixture_fail_join_thread BEFORE INSERT ON chat_threads FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_join_thread()");
  try {
    expectGroupStatus(await decideJoin(group, pending.id, "approve"), 500);
    expectGroupEvents();
    assert.deepEqual(expectGroupStatus(await listOwnJoins(), 200).requests, [pending]);
    assert.ok(!(await listNotificationsForUser(outsider.id)).some(notice => notice.targetId === pending.id));
    assert.deepEqual(noticeEvents, []);
    assert.equal(expectGroupStatus(await groupInfo(group), 200).revision, 1);
    assert.deepEqual(await query("SELECT user_id FROM chat_group_members WHERE group_id=? AND user_id=?", [group.groupId, outsider.id]), []);
    assert.equal((await groupWithThreads(group.thread)).threads.has(outsider.id), false);
  } finally {
    await query("DROP TRIGGER group_fixture_fail_join_thread ON chat_threads");
    await query("DROP FUNCTION group_fixture_fail_join_thread()");
  }

  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  expectGroupStatus(await changeGroup(group, "/members", "POST", { baseRevision: 1, memberUserIds: [outsider.id] }), 200);
  expectGroupEvents(owner, first, second, outsider);
  const invited = (await groupWithThreads(group.thread)).threads.get(outsider.id);
  joinReceipt(await decideJoin(group, pending.id, "approve"), 200, "approved");
  expectGroupEvents();
  assert.equal(expectGroupStatus(await groupInfo(group), 200).revision, 2);
  assert.equal(expectGroupStatus(await listOwnJoins(), 200).requests[0].threadId, invited);
  assert.equal((await groupWithThreads(group.thread)).threads.size, 4);
});

integration("concurrent group join approval and withdrawal can produce only one final state", async () => {
  const group = await createManagedGroup();
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  const [approval, withdrawal] = await Promise.all([
    decideJoin(group, pending.id, "approve"), cancelJoin(outsider, pending.id),
  ]);
  assert.deepEqual([approval.status, withdrawal.status].sort(), [200, 409]);
  const approved = approval.status === 200;
  const failed = approved ? withdrawal : approval;
  expectGroupStatus(failed, 409, "GROUP_JOIN_REQUEST_RESOLVED");
  const [record] = expectGroupStatus(await listOwnJoins(), 200).requests;
  assert.equal(record.status, approved ? "approved" : "cancelled");
  const threadId = (await groupWithThreads(group.thread)).threads.get(outsider.id);
  assert.equal(record.threadId, approved ? threadId : null);
  assert.equal(Boolean(threadId), approved);
  if (approved) expectGroupEvents(owner, first, second, outsider);
  else expectGroupEvents();
});

integration("group join pending caps serialize simultaneous submissions for one group or one applicant", async () => {
  const group = await createManagedGroup();
  const queuedApplicants = Array.from({ length: 49 }, () => crypto.randomUUID());
  await insertExtraGroupUsers(queuedApplicants);
  try {
    await query(`INSERT INTO chat_group_join_requests(id,group_id,applicant_user_id,group_title)
      SELECT gen_random_uuid(), ?::text, id, ?::text FROM unnest(?::text[]) AS applicants(id)`,
    [group.groupId, group.thread.title, queuedApplicants]);
    const issued = expectGroupStatus(await issueJoinCode(group), 201);
    const candidates = [outsider, otherApplicant];
    const results = await Promise.all(candidates.map(person => requestJoin(person, issued.code)));
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    const winningIndex = results.findIndex(({ status }) => status === 201);
    const winner = candidates[winningIndex];
    const original = joinReceipt(results[winningIndex], 201, "pending");
    expectGroupStatus(results[1 - winningIndex], 409, "GROUP_JOIN_PENDING_LIMIT");
    assert.equal(expectGroupStatus(await listManagerJoins(group), 200).requests.length, 50);
    assert.deepEqual(joinReceipt(await requestJoin(winner, issued.code), 200, "pending"), original);

    const otherGroups = [];
    for (let index = 0; index < 20; index++) otherGroups.push(await createManagedGroup());
    await query(`INSERT INTO chat_group_join_requests(id,group_id,applicant_user_id,group_title)
      SELECT gen_random_uuid(), id, ?::text, title FROM chat_groups WHERE id=ANY(?::text[])`,
    [winner.id, otherGroups.slice(0, 18).map(({ groupId }) => groupId)]);
    const codes = await Promise.all(otherGroups.slice(18).map(async entry =>
      expectGroupStatus(await issueJoinCode(entry), 201).code));
    const accountResults = await Promise.all(codes.map(code => requestJoin(winner, code)));
    assert.deepEqual(accountResults.map(({ status }) => status).sort(), [201, 409]);
    expectGroupStatus(accountResults.find(({ status }) => status === 409), 409, "GROUP_JOIN_PENDING_LIMIT");
    const active = expectGroupStatus(await listOwnJoins(winner), 200).requests;
    assert.equal(active.filter(({ status }) => status === "pending").length, 20);
    expectGroupEvents();
  } finally {
    await query("DELETE FROM chat_groups WHERE creator_user_id=?", [owner.id]);
    await query("DELETE FROM users WHERE id=ANY(?::text[])", [queuedApplicants]);
  }
});

integration("concurrent group join approvals cannot exceed the 50 active member limit", async () => {
  const ids = Array.from({ length: 46 }, () => crypto.randomUUID());
  await insertExtraGroupUsers(ids);
  try {
    await makeExtraGroupUsersFriends(ids);
    const group = await createManagedGroup(createBody({ memberUserIds: [first.id, second.id, ...ids] }));
    assert.equal(expectGroupStatus(await groupInfo(group), 200).members.length, 49);
    const { code } = expectGroupStatus(await issueJoinCode(group), 201);
    const candidates = [outsider, otherApplicant];
    const pending = await Promise.all(candidates.map(async person => joinReceipt(await requestJoin(person, code), 201, "pending")));
    const decisions = await Promise.all(pending.map(({ id }) => decideJoin(group, id, "approve")));
    assert.deepEqual(decisions.map(({ status }) => status).sort(), [200, 409]);
    const winningIndex = decisions.findIndex(({ status }) => status === 200);
    joinReceipt(decisions[winningIndex], 200, "approved");
    expectGroupStatus(decisions[1 - winningIndex], 409, "GROUP_MEMBER_LIMIT");
    expectGroupEvents(owner, first, second, ...ids.map(id => ({ id })), candidates[winningIndex]);
    const current = expectGroupStatus(await groupInfo(group), 200);
    assert.equal(current.members.length, 50);
    assert.equal(current.revision, 2);
    const waiting = expectGroupStatus(await listManagerJoins(group), 200).requests;
    assert.deepEqual(waiting.map(({ id }) => id), [pending[1 - winningIndex].id]);
    const threads = (await groupWithThreads(group.thread)).threads;
    assert.equal(threads.size, 50);
    assert.equal(threads.has(candidates[1 - winningIndex].id), false);
  } finally {
    await query("DELETE FROM chat_groups WHERE creator_user_id=?", [owner.id]);
    await query("DELETE FROM users WHERE id=ANY(?::text[])", [ids]);
  }
});

integration("owner account deletion promotes an admin, preserves peer history and only notifies active peers", async () => {
  const creator = { id: crypto.randomUUID(), token: crypto.randomBytes(32).toString("hex") };
  const password = crypto.randomBytes(24).toString("hex");
  let group;
  try {
    await query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES (?,?,?,?,?)",
      [creator.id, `${creator.id}@example.invalid`, await hashPassword(password), "Temporary group owner", String(crypto.randomInt(100000000000, 999999999999))]);
    await query("INSERT INTO user_profiles(user_id,nickname,avatar_text) VALUES (?,?,'群')", [creator.id, "Temporary group owner"]);
    await query("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,CURRENT_TIMESTAMP + INTERVAL '1 hour')",
      [crypto.randomUUID(), creator.id, hashToken(creator.token)]);
    for (const person of [first, second, outsider]) {
      await friendDirection(creator, person);
      await friendDirection(person, creator);
    }
    const created = await createGroupChat({ userId: creator.id, ...createBody({ memberUserIds: [first.id, second.id, outsider.id] }) });
    group = await groupWithThreads(created.thread);
    expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }, creator), 200);
    expectGroupEvents(creator, first, second, outsider);
    const muted = expectGroupStatus(await changeMemberMute(group, first, 2, "10m", creator), 200);
    assert.ok(rosterMember(muted, first).mutedUntil);
    expectGroupEvents(creator, first, second, outsider);
    const oldMessage = expectGroupStatus(await send(group, creator, { content: "原群主的已接收消息" }), 201).messages[0];
    realtime = [];
    expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, outsider), 200);
    expectGroupEvents(creator, first, second, outsider);
    const deletion = payload => request("/api/account", { person: creator, method: "DELETE", body: payload });
    expectGroupStatus(await deletion({ password }), 400);
    expectGroupStatus(await deletion({ password: crypto.randomBytes(24).toString("hex"), confirmation: "DELETE" }), 403, "INVALID_ACCOUNT_PASSWORD");
    expectGroupEvents();
    assert.equal(expectGroupStatus(await groupInfo(group, creator), 200).role, "owner");
    assert.deepEqual(expectGroupStatus(await deletion({ password, confirmation: "DELETE" }), 200), { deleted: true, cleanupStatus: "completed" });
    expectGroupEvents(first, second);
    expectGroupStatus(await groupInfo(group, creator), 401);
    const current = expectGroupStatus(await groupInfo(group, first), 200);
    assert.equal(current.role, "owner");
    assert.equal(current.revision, 5);
    assert.equal(rosterMember(current, first).mutedUntil, null);
    assert.deepEqual(current.members.map(({ id }) => id).sort(), [first.id, second.id].sort());
    const oldCopy = expectGroupStatus(await request(`/api/threads/${group.threads.get(second.id)}/messages`, { person: second }), 200);
    assert.ok(oldCopy.some(({ clientMessageId, content }) => clientMessageId === oldMessage.clientMessageId && content === oldMessage.content));
    assert.equal(expectGroupStatus(await send(group, first, {}), 201).messages[0].metadata.senderUserId, first.id);
  } finally {
    if (group) await query("DELETE FROM chat_groups WHERE id=?", [group.groupId]);
    await query("DELETE FROM chat_groups WHERE creator_user_id=?", [creator.id]);
    await query("DELETE FROM users WHERE id=?", [creator.id]);
    await query("DELETE FROM storage_cleanup_operations WHERE user_id=?", [creator.id]);
  }
});

integration("group profile writes serialize stale revisions and emit no event when a projection fails", async () => {
  const group = await createManagedGroup();
  const patch = (baseRevision, details) => changeGroup(group, "", "PATCH", { baseRevision, ...details });
  const attempts = await Promise.all([patch(1, { title: "并发群名" }), patch(1, { announcement: "并发公告" })]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  expectGroupStatus(attempts.find(({ status }) => status === 409), 409, "GROUP_STATE_CHANGED");
  const winner = attempts.find(({ status }) => status === 200).data;
  assert.equal(winner.revision, 2);
  assert.deepEqual(expectGroupStatus(await groupInfo(group), 200), winner);
  expectGroupEvents(owner, first, second);
  await query(`CREATE FUNCTION group_fixture_fail_profile_projection() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${second.id}' AND NEW.title = '群资料投影故障夹具' THEN RAISE EXCEPTION 'isolated group profile fixture'; END IF;
    RETURN NEW;
  END $$`);
  await query("CREATE TRIGGER group_fixture_fail_profile_projection BEFORE UPDATE ON chat_threads FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_profile_projection()");
  try {
    expectGroupStatus(await patch(2, { title: "群资料投影故障夹具", announcement: "事务未提交" }), 500);
    expectGroupEvents();
    assert.deepEqual(expectGroupStatus(await groupInfo(group), 200), winner);
    const projections = await query("SELECT title,group_management_revision FROM chat_threads WHERE group_id=?", [group.groupId]);
    assert.equal(projections.length, 3);
    assert.ok(projections.every(row => row.title === winner.title && Number(row.group_management_revision) === 2));
  } finally {
    await query("DROP TRIGGER group_fixture_fail_profile_projection ON chat_threads");
    await query("DROP FUNCTION group_fixture_fail_profile_projection()");
  }
});

integration("parallel invitations cannot exceed the 50 active member limit", async () => {
  const extra = Array.from({ length: 48 }, () => ({ id: crypto.randomUUID() }));
  const ids = extra.map(({ id }) => id);
  try {
    await insertExtraGroupUsers(ids);
    await makeExtraGroupUsersFriends(ids);
    const group = await createManagedGroup(createBody({ memberUserIds: [first.id, second.id, ...ids.slice(0, 46)] }));
    const invite = (baseRevision, person) => changeGroup(group, "/members", "POST", { baseRevision, memberUserIds: [person.id] });
    assert.equal(expectGroupStatus(await groupInfo(group), 200).members.length, 49);
    const candidates = extra.slice(-2);
    const outcomes = await Promise.all(candidates.map(person => invite(1, person)));
    assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 409]);
    const winningIndex = outcomes.findIndex(({ status }) => status === 200);
    const winner = outcomes[winningIndex].data;
    const waiting = candidates[1 - winningIndex];
    assert.equal(winner.members.length, 50);
    assert.equal(winner.revision, 2);
    expectGroupStatus(outcomes[1 - winningIndex], 409, "GROUP_STATE_CHANGED");
    expectGroupEvents(owner, first, second, ...extra.slice(0, 46), candidates[winningIndex]);
    expectGroupStatus(await invite(2, waiting), 409, "GROUP_MEMBER_LIMIT");
    expectGroupEvents();
    const [count] = await query("SELECT count(*)::int AS total FROM chat_group_members WHERE group_id=? AND left_at IS NULL", [group.groupId]);
    assert.equal(count.total, 50);
    assert.equal((await groupWithThreads(group.thread)).threads.has(waiting.id), false);
  } finally {
    await query("DELETE FROM chat_groups WHERE creator_user_id=?", [owner.id]);
    await query("DELETE FROM users WHERE id=ANY(?::text[])", [ids]);
  }
});

integration("recipient storage failure rolls back every message copy and unread counter", async () => {
  const group = await create();
  await query(`CREATE FUNCTION group_fixture_fail_copy() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${second.id}' THEN RAISE EXCEPTION 'isolated group fixture'; END IF; RETURN NEW; END $$`);
  await query("CREATE TRIGGER group_fixture_fail_copy BEFORE INSERT ON chat_messages FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_copy()");
  try {
    assert.equal((await send(group, owner, {})).status, 500);
    assert.equal((await query("SELECT count(*)::int AS total FROM chat_messages WHERE thread_id=ANY(?::text[])", [[...group.threads.values()]]))[0].total, 0);
    assert.ok((await query("SELECT unread_count FROM chat_threads WHERE group_id=?", [group.groupId])).every(row => Number(row.unread_count) === 0));
  } finally {
    await query("DROP TRIGGER group_fixture_fail_copy ON chat_messages");
    await query("DROP FUNCTION group_fixture_fail_copy()");
  }
});

integration("only the original author can recall and all group copies are withdrawn together", async () => {
  const group = await create();
  const sent = await send(group, owner, {});
  const message = sent.data.messages[0];
  const [mirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), message.clientMessageId]);
  assert.equal((await request(`/api/threads/${group.threads.get(first.id)}/messages/${mirror.id}/recall`, { person: first, body: {} })).status, 403);
  realtime = [];
  const recalled = await request(`/api/threads/${group.thread.id}/messages/${message.id}/recall`, { body: {} });
  assert.equal(recalled.status, 200);
  const rows = await query("SELECT content,recalled_at,metadata FROM chat_messages WHERE client_message_id=?", [message.clientMessageId]);
  assert.equal(rows.length, 3);
  assert.ok(rows.every(row => row.recalled_at && row.content === "" && row.metadata.recalledByUserId === owner.id));
  assert.equal(new Set(rows.map(row => new Date(row.recalled_at).toISOString())).size, 1);
  assert.equal(realtime.filter(item => item.event.type === "thread.message.updated").length, 3);
  assert.ok(realtime.some(item => item.userId === owner.id && item.event.message.id === message.id));
});

const moderatedRecall = (message, person, body = { mode: "moderation" }) =>
  request(`/api/threads/${message.threadId}/messages/${message.id}/recall`, { body, person });
async function groupCopy(group, person, message) {
  const copy = (await readGroupMessages(group, person)).find(item => item.clientMessageId === message.clientMessageId);
  assert.ok(copy, `Missing test copy for ${person.id}`);
  return copy;
}

integration("departed senders can recall their own group messages within the existing window", async () => {
  const group = await createManagedGroup();
  const recent = expectGroupStatus(await send(group, first, { content: "离群前的本人消息" }), 201).messages[0];
  const expired = expectGroupStatus(await send(group, first, {}), 201).messages[0];
  const fromOwner = expectGroupStatus(await send(group, owner, {}), 201).messages[0];
  const ownerCopy = await groupCopy(group, first, fromOwner);
  await query("UPDATE chat_messages SET created_at=clock_timestamp()-INTERVAL '61 seconds' WHERE client_message_id=?", [expired.clientMessageId]);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  expectGroupStatus(await send(group, first, {}), 403);
  expectGroupStatus(await moderatedRecall(ownerCopy, first), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  expectGroupStatus(await moderatedRecall(ownerCopy, first, {}), 403);
  expectGroupStatus(await moderatedRecall(expired, first, {}), 409);
  realtime = [];
  const recalled = expectGroupStatus(await moderatedRecall(recent, first, {}), 200).message;
  assert.ok(recalled.recalledAt);
  assert.deepEqual(recalled.metadata, { senderUserId: first.id });
  for (const person of [first, owner, second]) {
    const copy = await groupCopy(group, person, recent);
    assert.equal(copy.recalledAt, recalled.recalledAt);
    assert.equal(copy.content, "");
  }
  assert.equal(realtime.filter(({ event }) => event.type === "thread.message.updated").length, 3);
});

integration("group moderation checks current actor and target roles and never changes the sender recall window", async () => {
  const group = await createManagedGroup();
  const ownerMessage = expectGroupStatus(await send(group, owner, {}), 201).messages[0];
  const firstMessage = expectGroupStatus(await send(group, first, {}), 201).messages[0];
  const secondMessage = expectGroupStatus(await send(group, second, {}), 201).messages[0];
  const firstCopyOfOwner = await groupCopy(group, first, ownerMessage);
  const firstCopyOfSecond = await groupCopy(group, first, secondMessage);
  const ownerCopyOfFirst = await groupCopy(group, owner, firstMessage);
  realtime = [];
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, outsider), 404);
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, null), 401);
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first, { mode: "admin" }), 400);
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first, { mode: "moderation", moderatorId: owner.id }), 400);
  expectGroupStatus(await moderatedRecall(ownerMessage, owner), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  assert.equal(realtime.length, 0);
  const { thread: direct } = await ensureFriendThreadForUser(owner.id, first.id);
  expectGroupStatus(await moderatedRecall({ threadId: direct.id, id: ownerMessage.id }, owner), 400, "GROUP_MODERATED_RECALL_UNSUPPORTED");

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "PATCH", { baseRevision: 2, role: "admin" }), 200);
  realtime = [];
  expectGroupStatus(await moderatedRecall(firstCopyOfOwner, first), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  assert.equal(realtime.length, 0);
  const bootstrap = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  assert.equal(bootstrap.chatGroupModeratedRecallEnabled, true);
  assert.equal(bootstrap.threads.find(({ id }) => id === firstCopyOfOwner.threadId).groupRole, "admin");
  assert.equal(group.thread.groupRole, "owner");
  const recalledAdmin = expectGroupStatus(await moderatedRecall(ownerCopyOfFirst, owner), 200).message;
  assert.equal(recalledAdmin.metadata.groupModeratedRecall, true);

  expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "PATCH", { baseRevision: 3, role: "member" }), 200);
  await query("UPDATE chat_messages SET created_at=clock_timestamp()-INTERVAL '2 minutes' WHERE client_message_id=?", [secondMessage.clientMessageId]);
  expectGroupStatus(await moderatedRecall(secondMessage, second, {}), 409);
  expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first, {}), 403);
  const adminRecalled = expectGroupStatus(await moderatedRecall(firstCopyOfSecond, first), 200).message;
  assert.equal(adminRecalled.metadata.groupModeratedRecall, true);
  assert.equal(adminRecalled.metadata.recalledByUserId, undefined);

  const tooOld = expectGroupStatus(await send(group, second, {}), 201).messages[0];
  const tooOldCopy = await groupCopy(group, first, tooOld);
  await query("UPDATE chat_messages SET created_at=clock_timestamp()-INTERVAL '25 hours' WHERE client_message_id=?", [tooOld.clientMessageId]);
  realtime = [];
  expectGroupStatus(await moderatedRecall(tooOldCopy, first), 409, "GROUP_MODERATED_RECALL_EXPIRED");
  assert.equal(realtime.length, 0);
  const after = expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200);
  assert.equal(after.chatGroupModeratedRecallEnabled, true);
  assert.equal(after.threads.find(({ id }) => id === firstCopyOfOwner.threadId).groupRole, "admin");

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "DELETE", { baseRevision: 4 }), 200);
  expectGroupStatus(await moderatedRecall(tooOldCopy, first), 403, "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED");
  const departed = expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200)
    .threads.find(({ id }) => id === firstCopyOfOwner.threadId);
  assert.equal(departed.groupMembershipStatus, "removed");
  assert.equal(departed.groupRole, undefined);
});

integration("sender and group moderation recall race returns one authoritative receipt and moderator identity", async () => {
  const group = await createManagedGroup();
  const original = expectGroupStatus(await send(group, second, {}), 201).messages[0];
  const managerCopy = await groupCopy(group, owner, original);
  realtime = [];
  const [senderResult, managerResult] = await Promise.all([
    moderatedRecall(original, second, {}),
    moderatedRecall(managerCopy, owner),
  ]);
  const { message: senderReceipt } = expectGroupStatus(senderResult, 200);
  const { message: managerReceipt } = expectGroupStatus(managerResult, 200);
  assert.ok(senderReceipt.recalledAt);
  assert.equal(managerReceipt.recalledAt, senderReceipt.recalledAt);
  assert.deepEqual(managerReceipt.metadata, senderReceipt.metadata);
  const moderated = senderReceipt.metadata.groupModeratedRecall === true;
  const copies = await query("SELECT metadata,recalled_at FROM chat_messages WHERE client_message_id=?", [original.clientMessageId]);
  assert.equal(copies.length, 3);
  assert.ok(copies.every(({ metadata, recalled_at }) => recalled_at.toISOString() === senderReceipt.recalledAt &&
    (metadata.groupModeratedRecall === true) === moderated && metadata.recalledByUserId === (moderated ? owner.id : second.id)));
  assert.equal(realtime.length, 3);
  assert.ok(realtime.every(({ event }) => event.type === "thread.message.updated"));
});

integration("group moderation withdraws former members' copies and previews including recipients with locally deleted originals", async () => {
  const group = await createManagedGroup();
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  const uploaded = expectGroupStatus(await upload(group.threads.get(second.id), "file", "moderation.txt", "text/plain",
    Buffer.from("Moderated attachment fixture"), second), 201);
  const name = groupMember(expectGroupStatus(await groupInfo(group), 200), first).name;
  const content = `原文只显示到撤回前 @${name}`;
  const original = expectGroupStatus(await send(group, second, {
    content, attachmentIds: [uploaded.id], mentions: [mentionSpan(content, name, first)],
  }), 201).messages[0];
  const ownerCopy = await groupCopy(group, owner, original);
  const adminCopy = await groupCopy(group, first, original);
  assert.equal((await groupState(group, first)).unreadMentionCount, 1);
  for (const person of [owner, first, second]) expectGroupStatus(await request(uploaded.downloadPath, { person }), 200);
  expectGroupStatus(await request(`/api/threads/${ownerCopy.threadId}/messages/${ownerCopy.id}`, { method: "DELETE" }), 200);

  const reply = expectGroupStatus(await send(group, first, { content: "保留这段独立回复", replyToMessageId: adminCopy.id }), 201).messages[0];
  const ownerReply = await groupCopy(group, owner, reply);
  assert.deepEqual(ownerReply.metadata.replyTo, { unavailable: true });
  // Older API versions put the original preview in a reply with no local ID.
  await query("UPDATE chat_messages SET metadata=jsonb_set(metadata, '{replyTo}', ?::jsonb) WHERE id=?",
    [JSON.stringify({ messageId: null, senderName: original.senderName, content }), ownerReply.id]);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, second), 200);
  await query("UPDATE chat_messages SET created_at=clock_timestamp()-INTERVAL '2 minutes' WHERE client_message_id=?",
    [original.clientMessageId]);
  const beforeRecall = expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200);

  realtime = [];
  const recalled = expectGroupStatus(await moderatedRecall(adminCopy, first), 200).message;
  assert.equal(recalled.content, "");
  assert.ok(recalled.recalledAt);
  assert.deepEqual(recalled.metadata, { senderUserId: second.id, groupModeratedRecall: true });
  assert.equal((await groupState(group, first)).unreadMentionCount, 0);
  assert.deepEqual(realtime.filter(({ event }) => event.type === "threads.changed").map(({ userId }) => userId), [first.id]);
  assert.ok(!realtime.some(({ event }) => event.message?.id === ownerCopy.id));

  const bootstrap = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  const history = expectGroupStatus(await request(`/api/threads/${adminCopy.threadId}/messages/history`, { person: first }), 200);
  const sync = expectGroupStatus(await request(
    `/api/app/sync?history=windowed&updatedAfter=${encodeURIComponent(beforeRecall.serverTime)}`, { person: first }), 200);
  for (const messages of [bootstrap.messagesByThread[adminCopy.threadId], history.items, sync.updatedMessagesByThread[adminCopy.threadId]]) {
    const copy = messages.find(({ id }) => id === adminCopy.id);
    assert.equal(copy.content, "");
    assert.equal(copy.recalledAt, recalled.recalledAt);
    assert.deepEqual(copy.metadata, recalled.metadata);
  }

  const originals = await query("SELECT user_id,content,recalled_at,deleted_at,metadata FROM chat_messages WHERE client_message_id=?", [original.clientMessageId]);
  assert.equal(originals.length, 3);
  for (const row of originals) {
    assert.equal(row.content, "");
    assert.equal(row.recalled_at.toISOString(), recalled.recalledAt);
    assert.equal(row.metadata.recalledByUserId, first.id);
    assert.equal(row.metadata.groupModeratedRecall, true);
    assert.equal(row.metadata.groupMentions, undefined);
    assert.equal(row.metadata.mentionedCurrentUser, undefined);
    assert.equal(Boolean(row.deleted_at), row.user_id === owner.id);
  }
  for (const person of [owner, first, second]) {
    expectGroupStatus(await request(uploaded.downloadPath, { person }), 404);
    const copy = await groupCopy(group, person, reply);
    assert.equal(copy.content, "保留这段独立回复");
    assert.equal(copy.metadata.replyTo.content, "");
    assert.equal(copy.metadata.replyTo.recalledAt, recalled.recalledAt);
    assert.ok(realtime.some(({ event, userId }) => userId === person.id && event.type === "thread.message.updated"
      && event.message.id === copy.id && event.message.metadata.replyTo.content === ""));
  }

  realtime = [];
  assert.deepEqual(expectGroupStatus(await moderatedRecall(adminCopy, first), 200).message, recalled);
  assert.equal(realtime.length, 0);
});

integration("moderating a group merged forward withdraws its detail and copied content but leaves original sources available", async () => {
  const source = await createManagedGroup();
  const target = await createManagedGroup(createBody({ title: "撤回合并转发测试群" }));
  const uploaded = expectGroupStatus(await upload(source.threads.get(second.id), "file", "original.txt", "text/plain",
    Buffer.from("Merged-forward original fixture"), second), 201);
  const file = expectGroupStatus(await send(source, second, { attachmentIds: [uploaded.id] }), 201).messages[0];
  const text = expectGroupStatus(await send(source, second, {}), 201).messages[0];
  const forwarded = expectGroupStatus(await forwardMerged(file.threadId, [file.id, text.id], target.threads.get(second.id), { person: second }), 201).messages[0];
  const copy = await groupCopy(target, owner, forwarded);
  const detail = expectGroupStatus(await readMerged(copy), 200);
  const [clone] = detail.items[0].attachments;
  assert.notEqual(clone.id, uploaded.id);
  assert.equal((await request(clone.downloadPath)).status, 200);
  expectGroupStatus(await moderatedRecall(copy, owner), 200);
  expectGroupStatus(await readMerged(copy), 404);
  expectGroupStatus(await readMerged(forwarded, second), 404);
  expectGroupStatus(await request(clone.downloadPath), 404);
  expectGroupStatus(await request(uploaded.downloadPath), 200);
  assert.deepEqual((await groupCopy(source, second, file)).metadata.attachments, file.metadata.attachments);
});

integration("reply snapshots for someone who joined after the original contain no quote content or author", async () => {
  const group = await createManagedGroup();
  const original = expectGroupStatus(await send(group, first, { content: "入群前正文" }), 201).messages[0];
  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  expectGroupStatus(await changeGroup(group, "/members", "POST", { baseRevision: 1, memberUserIds: [outsider.id] }), 200);
  const updatedGroup = await groupWithThreads(group.thread);
  const reply = expectGroupStatus(await send(updatedGroup, first, { replyToMessageId: original.id }), 201).messages[0];
  const newcomer = await groupCopy(updatedGroup, outsider, reply);
  assert.deepEqual(newcomer.metadata.replyTo, { unavailable: true });
  const [row] = await query("SELECT metadata FROM chat_messages WHERE id=?", [newcomer.id]);
  assert.deepEqual(row.metadata.replyTo, { unavailable: true });
  const ownerCopy = await groupCopy(updatedGroup, owner, original);
  expectGroupStatus(await moderatedRecall(ownerCopy, owner), 200);
  assert.deepEqual((await groupCopy(updatedGroup, outsider, reply)).metadata.replyTo, { unavailable: true });
});

integration("group moderation rolls back every original copy and visible attachment on quote update failure", async () => {
  const group = await createManagedGroup();
  const uploaded = expectGroupStatus(await upload(group.threads.get(second.id), "file", "moderation-rollback.txt", "text/plain",
    Buffer.from("Moderation rollback fixture"), second), 201);
  const original = expectGroupStatus(await send(group, second, {
    content: "撤回写入失败前的原文", attachmentIds: [uploaded.id],
  }), 201).messages[0];
  const ownerCopy = await groupCopy(group, owner, original);
  const reply = expectGroupStatus(await send(group, owner, { replyToMessageId: ownerCopy.id }), 201).messages[0];

  await query(`CREATE FUNCTION group_fixture_fail_moderated_quote_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${first.id}' AND NEW.metadata->'replyTo'->>'recalledAt' IS NOT NULL
    THEN RAISE EXCEPTION 'isolated moderation quote update failure'; END IF;
    RETURN NEW;
    END $$`);
  await query(`CREATE TRIGGER group_fixture_fail_moderated_quote_update BEFORE UPDATE ON chat_messages
    FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_moderated_quote_update()`);
  realtime = [];
  try {
    expectGroupStatus(await moderatedRecall(ownerCopy, owner), 500);
    assert.equal(realtime.length, 0);
    for (const person of [owner, first, second]) {
      assert.equal((await groupCopy(group, person, original)).content, original.content);
      assert.equal((await groupCopy(group, person, reply)).metadata.replyTo.content, original.content);
      expectGroupStatus(await request(uploaded.downloadPath, { person }), 200);
    }
  } finally {
    await query("DROP TRIGGER group_fixture_fail_moderated_quote_update ON chat_messages");
    await query("DROP FUNCTION group_fixture_fail_moderated_quote_update()");
  }
  expectGroupStatus(await moderatedRecall(ownerCopy, owner), 200);
  expectGroupStatus(await request(uploaded.downloadPath), 404);
});

integration("group attachment sharing requires the uploader and exact conversation then grants only delivered recipients", async () => {
  const group = await create();
  const uploaded = await request(`/api/threads/${group.thread.id}/attachments/upload`, { body: Buffer.from("Only this group may read the fixture."), headers: {
    "Content-Type": "application/octet-stream", "Idempotency-Key": crypto.randomUUID(), "X-Miaoxun-Filename": "group-fixture.txt", "X-Miaoxun-Attachment-Kind": "file", "X-Miaoxun-Attachment-Mime": "text/plain",
  } });
  assert.equal(uploaded.status, 201);
  const attachment = uploaded.data;
  assert.equal((await send(group, first, { attachmentIds: [attachment.id] })).status, 404);
  const otherGroup = await create({ title: "另一个隔离群" });
  assert.equal((await send(otherGroup, owner, { attachmentIds: [attachment.id] })).status, 404);
  const sent = await send(group, owner, { attachmentIds: [attachment.id] });
  assert.equal(sent.status, 201);
  for (const person of [owner, first, second]) {
    const readable = await request(attachment.downloadPath, { person });
    assert.equal(readable.status, 200);
    assert.equal(readable.content.toString(), "Only this group may read the fixture.");
  }
  assert.equal((await request(attachment.downloadPath, { person: outsider })).status, 404);
  assert.equal((await request(`/api/threads/${group.thread.id}/messages/${sent.data.messages[0].id}/recall`, { body: {} })).status, 200);
  assert.equal((await request(attachment.downloadPath, { person: first })).status, 404);
});

integration("group messages reject Agent context, workspace discussion and unsupported reply identity", async () => {
  const group = await create();
  const workspaceContext = { id: crypto.randomUUID(), currentRound: 1, revision: 1 };
  for (const extra of [
    { contextRefs: [{ kind: "station-diary", id: crypto.randomUUID() }] },
    { workspaceContext },
    { butlerContextReset: true },
  ]) assert.equal((await send(group, owner, extra)).status, 400);
  assert.equal((await send(group, owner, { replyToMessageId: crypto.randomUUID() })).status, 404);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_messages WHERE thread_id=ANY(?::text[])", [[...group.threads.values()]]))[0].total, 0);
});

integration("group reply identities point to each recipient's local target copy", async () => {
  const group = await create();
  const firstMessage = (await send(group, owner, { content: "这条消息会被引用" })).data.messages[0];
  const [firstMirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), firstMessage.clientMessageId]);
  const reply = await send(group, first, { content: "引用同一条群消息", replyToMessageId: firstMirror.id });
  assert.equal(reply.status, 201);
  const rows = await query("SELECT * FROM chat_messages WHERE client_message_id=?", [reply.data.messages[0].clientMessageId]);
  for (const row of rows) {
    const [target] = await query("SELECT id,thread_id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [row.thread_id, firstMessage.clientMessageId]);
    assert.equal(row.metadata.replyTo.messageId, target.id);
    assert.equal(row.metadata.replyTo.content, "这条消息会被引用");
  }
});

integration("recalling a group message erases every reply snapshot and broadcasts each changed local reply", async () => {
  const group = await create();
  const original = (await send(group, owner, { content: "这段原文撤回后不能留在引用中" })).data.messages[0];
  const [mirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), original.clientMessageId]);
  const reply = (await send(group, first, { content: "保留回复本身", replyToMessageId: mirror.id })).data.messages[0];
  const [{ cursor }] = await query("SELECT clock_timestamp() AS cursor");
  realtime = [];
  const recalled = await request(`/api/threads/${group.thread.id}/messages/${original.id}/recall`, { body: {} });
  assert.equal(recalled.status, 200);
  const replies = await query("SELECT * FROM chat_messages WHERE client_message_id=?", [reply.clientMessageId]);
  assert.equal(replies.length, 3);
  for (const row of replies) {
    assert.equal(row.content, "保留回复本身");
    assert.equal(row.metadata.replyTo.content, "");
    assert.equal(row.metadata.replyTo.recalledAt, recalled.data.message.recalledAt);
    const event = realtime.find(item => item.userId === row.user_id && item.event.message.id === row.id);
    assert.equal(event?.event.type, "thread.message.updated");
    assert.equal(event?.event.message.metadata.replyTo.content, "");
    const loaded = await request(`/api/threads/${row.thread_id}/messages`, { person: people.find(person => person.id === row.user_id) });
    assert.equal(loaded.status, 200);
    assert.ok(!JSON.stringify(loaded).includes("这段原文撤回后不能留在引用中"));
  }
  assert.equal(realtime.length, 6);
  assert.ok((await query("SELECT updated_at FROM chat_threads WHERE group_id=?", [group.groupId])).every(row => row.updated_at >= cursor));
  realtime = [];
  assert.equal((await request(`/api/threads/${group.thread.id}/messages/${original.id}/recall`, { body: {} })).status, 200);
  assert.equal(realtime.length, 0);
});

integration("a concurrent group reply and recall cannot persist a quoted original after recall", async () => {
  const group = await create();
  for (let index = 0; index < 6; index += 1) {
    const original = (await send(group, owner, { content: `并发撤回原文 ${index}` })).data.messages[0];
    const [mirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), original.clientMessageId]);
    const [recalled, reply] = await Promise.all([
      request(`/api/threads/${group.thread.id}/messages/${original.id}/recall`, { body: {} }),
      send(group, first, { content: "并发回复", replyToMessageId: mirror.id }),
    ]);
    assert.equal(recalled.status, 200);
    assert.ok([201, 404].includes(reply.status), JSON.stringify(reply));
    const quoted = await query("SELECT m.metadata FROM chat_messages m JOIN chat_threads t ON t.id=m.thread_id WHERE t.group_id=? AND m.metadata->'replyTo' IS NOT NULL", [group.groupId]);
    assert.ok(quoted.every(row => row.metadata.replyTo.content === "" && row.metadata.replyTo.recalledAt));
  }
});

integration("reply snapshot storage failure rolls back a group recall and every mirror", async () => {
  const group = await create();
  const original = (await send(group, owner, { content: "撤回事务不能部分提交" })).data.messages[0];
  const [mirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [group.threads.get(first.id), original.clientMessageId]);
  await send(group, first, { content: "引用内容", replyToMessageId: mirror.id });
  await query(`CREATE FUNCTION group_fixture_fail_quote_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.user_id = '${second.id}' AND NEW.metadata->'replyTo'->>'recalledAt' IS NOT NULL THEN RAISE EXCEPTION 'isolated quote update fixture'; END IF; RETURN NEW; END $$`);
  await query("CREATE TRIGGER group_fixture_fail_quote_update BEFORE UPDATE ON chat_messages FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_quote_update()");
  realtime = [];
  try {
    assert.equal((await request(`/api/threads/${group.thread.id}/messages/${original.id}/recall`, { body: {} })).status, 500);
    const copies = await query("SELECT content,recalled_at FROM chat_messages WHERE client_message_id=?", [original.clientMessageId]);
    assert.equal(copies.length, 3);
    assert.ok(copies.every(row => row.content === "撤回事务不能部分提交" && row.recalled_at === null));
    assert.equal(realtime.length, 0);
  } finally {
    await query("DROP TRIGGER group_fixture_fail_quote_update ON chat_messages");
    await query("DROP FUNCTION group_fixture_fail_quote_update()");
  }
});

integration("recall keeps an unrelated group's message and quote when another author reuses the client ID", async () => {
  const group = await create();
  const original = (await send(group, owner, { content: "只撤回这个群的原文" })).data.messages[0];
  const other = await create({ title: "引用隔离验证群" });
  const separate = (await send(other, first, { content: "另一个作者的独立原文", clientMessageId: original.clientMessageId })).data.messages[0];
  const [otherMirror] = await query("SELECT id FROM chat_messages WHERE thread_id=? AND client_message_id=?", [other.threads.get(second.id), separate.clientMessageId]);
  const separateReply = (await send(other, second, { content: "独立引用保留", replyToMessageId: otherMirror.id })).data.messages[0];
  assert.equal((await request(`/api/threads/${group.thread.id}/messages/${original.id}/recall`, { body: {} })).status, 200);
  const originals = await query("SELECT m.* FROM chat_messages m JOIN chat_threads t ON t.id=m.thread_id WHERE t.group_id=? AND m.client_message_id=?", [other.groupId, separate.clientMessageId]);
  assert.equal(originals.length, 3);
  assert.ok(originals.every(row => row.content === "另一个作者的独立原文" && !row.recalled_at));
  const replies = await query("SELECT metadata FROM chat_messages WHERE client_message_id=?", [separateReply.clientMessageId]);
  assert.equal(replies.length, 3);
  assert.ok(replies.every(row => row.metadata.replyTo.content === "另一个作者的独立原文" && !row.metadata.replyTo.recalledAt));
});

const editGroupNickname = (group, person, baseRevision, nickname) =>
  changeGroup(group, "/nickname", "PATCH", { nickname, baseRevision }, person);
const groupMember = (details, person) => details.members.find(({ id }) => id === person.id);
const mentionSpan = (content, name, person) => {
  const label = `@${name}`;
  const start = content.indexOf(label);
  assert.ok(start >= 0, content);
  return { userId: person.id, start, end: start + label.length };
};
const conversationPath = (group, person) => `/api/threads/${group.threads.get(person.id)}`;
const groupState = async (group, person) =>
  expectGroupStatus(await request(`${conversationPath(group, person)}/state`, { person }), 200);
const readGroupMessages = async (group, person) =>
  expectGroupStatus(await request(`${conversationPath(group, person)}/messages`, { person }), 200);
const firstUnreadMention = async (group, person) =>
  expectGroupStatus(await request(`${conversationPath(group, person)}/unread-mentions/first`, { person }), 200);

const mentionTarget = message => ({
  messageId: message.id,
  unreadSequence: message.unreadSequence,
});

integration("group nicknames apply only to the member's own group and use revisioned writes", async () => {
  const group = await createManagedGroup();
  const otherGroup = await createManagedGroup(createBody({ title: "第二个群聊" }));
  const profile = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  const current = expectGroupStatus(await groupInfo(group, first), 200);
  const before = groupMember(current, first);
  assert.equal(profile.chatGroupMentionsEnabled, true);
  assert.equal(expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200)
    .chatGroupMentionsEnabled, true);
  assert.equal(before.nickname, null);
  assert.equal(before.name, before.profileName);

  expectGroupStatus(await editGroupNickname(group, null, 1, "未登录"), 401);
  expectGroupStatus(await editGroupNickname(group, outsider, 1, "非成员"), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await changeGroup(group, "/nickname", "PATCH", {
    baseRevision: 1, nickname: "其他成员", userId: first.id,
  }), 400);
  for (const nickname of ["a\nb", "a\u0000b", "a\u202Eb", "🏀".repeat(16), "\uD800"]) {
    expectGroupStatus(await editGroupNickname(group, first, 1, nickname), 400, "GROUP_NICKNAME_INVALID");
  }
  expectGroupEvents();

  const renamed = expectGroupStatus(await editGroupNickname(group, first, 1, "  小乔🐈  "), 200);
  assert.equal(renamed.revision, 2);
  assert.deepEqual(groupMember(renamed, first), { ...before, nickname: "小乔🐈", name: "小乔🐈" });
  expectGroupEvents(owner, first, second);
  assert.equal(groupMember(expectGroupStatus(await groupInfo(group, second), 200), first).name, "小乔🐈");
  assert.deepEqual(groupMember(expectGroupStatus(await groupInfo(otherGroup, first), 200), first), before);
  assert.equal((await query("SELECT nickname FROM user_profiles WHERE user_id=?", [first.id]))[0].nickname, before.profileName);
  await query("UPDATE profile_visibility SET show_ai_id=false WHERE user_id=?", [first.id]);
  const ownDetails = expectGroupStatus(await groupInfo(group, first), 200);
  const peerDetails = expectGroupStatus(await groupInfo(group, second), 200);
  assert.equal(groupMember(ownDetails, first).aiId, first.aiId);
  assert.equal(groupMember(peerDetails, first).aiId, "");
  assert.equal(groupMember(peerDetails, first).name, "小乔🐈");
  await query("UPDATE profile_visibility SET show_ai_id=true WHERE user_id=?", [first.id]);

  const noChange = expectGroupStatus(await editGroupNickname(group, first, 2, "小乔🐈"), 200);
  assert.equal(noChange.revision, 2);
  expectGroupStatus(await editGroupNickname(group, first, 1, "过期修改"), 409, "GROUP_STATE_CHANGED");
  expectGroupEvents();

  const writes = await Promise.all([
    editGroupNickname(group, first, 2, ""),
    editGroupNickname(group, second, 2, "另一位成员"),
  ]);
  assert.deepEqual(writes.map(({ status }) => status).sort(), [200, 409]);
  const persisted = expectGroupStatus(await groupInfo(group, owner), 200);
  assert.equal(persisted.revision, 3);
  const cleared = expectGroupStatus(await editGroupNickname(group, first, 3, "   "), 200);
  assert.deepEqual(groupMember(cleared, first), before);
  expectGroupStatus(await editGroupNickname(group, first, cleared.revision, "重入保留"), 200);
  const latest = expectGroupStatus(await groupInfo(group, owner), 200).revision;
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  expectGroupStatus(await editGroupNickname(group, first, latest, "离群不可编辑"), 404, "GROUP_NOT_FOUND");
  const rejoined = expectGroupStatus(await changeGroup(group, "/members", "POST", {
    baseRevision: latest + 1, memberUserIds: [first.id],
  }), 200);
  assert.equal(groupMember(rejoined, first).nickname, "重入保留");
  assert.deepEqual((await groupWithThreads(group.thread)).threads, group.threads);
});

integration("group mentions bind UTF-16 ranges to selected member IDs and flag only the recipient copy", async () => {
  const group = await createManagedGroup();
  const other = await createManagedGroup(createBody({ title: "昵称隔离群" }));
  const senderName = "群内作者";
  const sharedName = "小林 🐈";
  expectGroupStatus(await editGroupNickname(group, owner, 1, senderName), 200);
  expectGroupStatus(await editGroupNickname(group, first, 2, sharedName), 200);
  expectGroupStatus(await editGroupNickname(group, second, 3, sharedName), 200);

  const content = `🎉 请 @${sharedName} 看一下，@ 虽然是普通文本，但 @${sharedName} 再确认一次`;
  const firstSpan = mentionSpan(content, sharedName, second);
  const lastStart = content.lastIndexOf(`@${sharedName}`);
  const mentions = [firstSpan, { ...firstSpan, start: lastStart, end: lastStart + sharedName.length + 1 }];
  assert.equal(mentions[0].start, 5);
  realtime = [];
  const receipt = expectGroupStatus(await send(group, owner, { content: `  ${content}  `, mentions }), 201).messages[0];
  assert.equal(receipt.content, content);
  assert.equal(receipt.senderName, senderName);
  assert.deepEqual(receipt.metadata.groupMentions, mentions);
  assert.equal(receipt.metadata.mentionedCurrentUser, undefined);
  assert.equal((await groupState(group, second)).unreadMentionCount, 1);
  for (const person of [owner, first, second]) {
    const message = (await readGroupMessages(group, person)).find(item => item.clientMessageId === receipt.clientMessageId);
    assert.equal(message.senderName, senderName);
    assert.deepEqual(message.metadata.groupMentions, mentions);
    assert.equal(message.metadata.mentionedCurrentUser, person === second ? true : undefined);
  }
  const deliveries = realtime.filter(({ event }) => event.type === "thread.message");
  assert.deepEqual(deliveries.map(({ userId, event }) => ({
    userId, type: event.type, mentioned: event.message.metadata.mentionedCurrentUser,
  })).sort((left, right) => left.userId.localeCompare(right.userId)), [
    { userId: first.id, type: "thread.message", mentioned: undefined },
    { userId: second.id, type: "thread.message", mentioned: true },
  ].sort((left, right) => left.userId.localeCompare(right.userId)));
  assert.deepEqual(realtime.filter(({ event }) => event.type === "threads.changed").map(({ userId }) => userId),
    [second.id]);
  const ordinary = expectGroupStatus(await send(group, owner, { content }), 201).messages[0];
  assert.equal(ordinary.metadata.groupMentions, undefined);
  const plainMirror = (await readGroupMessages(group, second)).find(item => item.clientMessageId === ordinary.clientMessageId);
  assert.equal(plainMirror.metadata.mentionedCurrentUser, undefined);

  const elsewhere = expectGroupStatus(await send(other, owner, {}), 201).messages[0];
  assert.equal(elsewhere.senderName, groupMember(expectGroupStatus(await groupInfo(other), 200), owner).profileName);
  assert.notEqual(elsewhere.senderName, senderName);
});

integration("malformed, stale, disabled and nonmember mentions fail without copies or realtime", async () => {
  const group = await createManagedGroup();
  const state = expectGroupStatus(await groupInfo(group), 200);
  const name = groupMember(state, first).name;
  const content = `👋 @${name}`;
  const valid = mentionSpan(content, name, first);
  realtime = [];
  for (const [mentions, status] of [
    [[{ ...valid, start: 1 }], 400],
    [[{ ...valid, end: content.length + 1 }], 400],
    [[{ ...valid, start: valid.end }], 400],
    [[{ ...valid, userId: owner.id }], 400],
    [[valid, valid], 400],
    [Array.from({ length: 21 }, () => valid), 400],
    [[{ ...valid, userId: outsider.id }], 409],
  ]) {
    expectGroupStatus(await send(group, owner, { content, mentions }), status, "GROUP_MENTION_INVALID");
  }
  expectGroupStatus(await editGroupNickname(group, first, 1, "后来改过的名字"), 200);
  expectGroupStatus(await send(group, owner, { content, mentions: [valid] }), 409, "GROUP_MENTION_INVALID");
  await query("UPDATE users SET status='disabled' WHERE id=?", [first.id]);
  const updated = expectGroupStatus(await groupInfo(group), 200);
  assert.equal(groupMember(updated, first).mentionable, false);
  const currentContent = "@后来改过的名字";
  const currentMention = mentionSpan(currentContent, "后来改过的名字", first);
  expectGroupStatus(await send(group, owner, { content: currentContent, mentions: [currentMention] }), 409, "GROUP_MENTION_INVALID");
  await query("UPDATE users SET status='active' WHERE id=?", [first.id]);
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "DELETE", { baseRevision: 2 }), 200);
  realtime = [];
  expectGroupStatus(await send(group, owner, { content: currentContent, mentions: [currentMention] }), 409, "GROUP_MENTION_INVALID");
  expectGroupStatus(await send(group, first, { content, mentions: [valid] }), 403);

  const { thread: direct } = await ensureFriendThreadForUser(owner.id, second.id);
  const [agent] = await query(`INSERT INTO chat_threads (id,user_id,title,status_text,avatar_text,kind,agent_id)
    VALUES (?,?,'mention fixture','fixture','测','agent','miaoxun-butler') RETURNING id`, [crypto.randomUUID(), owner.id]);
  const body = { content, mentions: [valid], clientMessageId: crypto.randomUUID() };
  for (const thread of [direct, agent]) {
    expectGroupStatus(await request(`/api/threads/${thread.id}/messages`, { body }), 400, "GROUP_MENTION_UNSUPPORTED");
  }
  assert.deepEqual(await readGroupMessages(group, owner), []);
  assert.deepEqual(await query("SELECT id FROM chat_messages WHERE client_message_id=?", [body.clientMessageId]), []);
  expectGroupEvents();
});

integration("group mention retries after a rename preserve the original receipt, and forwarding or replies do not re-mention", async () => {
  const group = await createManagedGroup();
  const target = await createManagedGroup(createBody({ title: "转发接收群" }));
  const name = groupMember(expectGroupStatus(await groupInfo(group), 200), first).name;
  const content = `你好 @${name}`;
  const mentions = [mentionSpan(content, name, first)];
  const body = { content, mentions, clientMessageId: crypto.randomUUID() };
  const original = expectGroupStatus(await send(group, owner, body), 201).messages[0];
  const [firstCopy] = await readGroupMessages(group, first);
  const plain = expectGroupStatus(await send(group, owner, { content: "原样转发测试" }), 201).messages[0];
  expectGroupStatus(await editGroupNickname(group, first, 1, "新昵称"), 200);
  expectGroupStatus(await editGroupNickname(group, owner, 2, "发送者改名"), 200);
  realtime = [];
  const retried = expectGroupStatus(await send(group, owner, body), 200).messages[0];
  assert.deepEqual(retried, original);
  expectGroupStatus(await send(group, owner, { ...body, mentions: [] }), 409);
  expectGroupStatus(await send(group, owner, { ...body, clientMessageId: crypto.randomUUID() }), 409, "GROUP_MENTION_INVALID");
  const oldFingerprint = expectGroupStatus(await send(group, owner, {
    content: plain.content, clientMessageId: plain.clientMessageId, mentions: [],
  }), 200).messages[0];
  assert.deepEqual(oldFingerprint, plain);
  expectGroupEvents();

  const forwarded = expectGroupStatus(await forward(original, target.thread.id), 201).messages[0];
  assert.equal(forwarded.content, content);
  for (const person of [owner, first, second]) {
    const mirror = (await readGroupMessages(target, person))[0];
    assert.equal(mirror.content, content);
    assert.equal(mirror.metadata.groupMentions, undefined);
    assert.equal(mirror.metadata.mentionedCurrentUser, undefined);
  }
  const merged = expectGroupStatus(await forwardMerged(group.thread.id, [original.id, plain.id], target.thread.id), 201).messages[0];
  const { items } = expectGroupStatus(await readMerged(merged), 200);
  assert.ok(items.some(item => item.content === content));
  assert.ok(items.every(item => item.groupMentions === undefined && item.mentionedCurrentUser === undefined &&
    item.metadata === undefined));
  realtime = [];

  const reply = expectGroupStatus(await send(group, first, { content: "正常回复", replyToMessageId: firstCopy.id }), 201).messages[0];
  assert.equal(reply.metadata.replyTo.content, content);
  for (const { event } of realtime) {
    assert.equal(event.message.metadata.groupMentions, undefined);
    assert.equal(event.message.metadata.mentionedCurrentUser, undefined);
  }
  realtime = [];
  const recalled = expectGroupStatus(await request(`${conversationPath(group, owner)}/messages/${original.id}/recall`, { body: {} }), 200);
  assert.equal(recalled.message.metadata.groupMentions, undefined);
  assert.equal(recalled.message.metadata.mentionedCurrentUser, undefined);
  const copies = await query("SELECT metadata,content,recalled_at FROM chat_messages WHERE client_message_id=?", [body.clientMessageId]);
  assert.equal(copies.length, 3);
  assert.ok(copies.every(copy => copy.recalled_at && copy.content === "" &&
    copy.metadata.groupMentions === undefined && copy.metadata.mentionedCurrentUser === undefined));
  const updatedMessages = realtime.filter(({ event }) => event.type === "thread.message.updated");
  assert.equal(updatedMessages.length, 6);
  assert.ok(updatedMessages.every(({ event }) => event.message.metadata.groupMentions === undefined &&
    event.message.metadata.mentionedCurrentUser === undefined));
  assert.deepEqual(realtime.filter(({ event }) => event.type === "threads.changed").map(({ userId }) => userId),
    [first.id]);
});

integration("unread group mention counts survive the history window and follow the personal read, hide, delete and recall state", async () => {
  const group = await createManagedGroup();
  const name = groupMember(expectGroupStatus(await groupInfo(group), 200), first).name;
  const text = `@${name}，请查看`;
  const mention = { content: text, mentions: [mentionSpan(text, name, first)] };
  const firstMention = expectGroupStatus(await send(group, owner, mention), 201).messages[0];
  const [firstCopy] = await readGroupMessages(group, first);
  expectGroupStatus(await send(group, second, { content: "两条提及之间的普通消息" }), 201);
  const secondMention = expectGroupStatus(await send(group, owner, mention), 201).messages[0];
  const [secondCopy] = (await readGroupMessages(group, first)).filter(item => item.clientMessageId === secondMention.clientMessageId);
  for (let index = 0; index < 41; index += 1) {
    const sender = index % 2 === 0 ? owner : second;
    expectGroupStatus(await send(group, sender, { content: `窗口内普通消息 ${index}` }), 201);
  }

  const bootstrap = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  const threadId = group.threads.get(first.id);
  assert.equal(bootstrap.chatGroupUnreadMentionNavigationEnabled, true);
  assert.equal(bootstrap.threads.find(({ id }) => id === threadId).unreadMentionCount, 2);
  assert.equal(bootstrap.messagesByThread[threadId].length, 40);
  assert.ok(bootstrap.messagesByThread[threadId].every(message => !message.metadata.mentionedCurrentUser));
  const synced = expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200);
  assert.equal(synced.chatGroupUnreadMentionNavigationEnabled, true);
  assert.equal(synced.threads.find(({ id }) => id === threadId).unreadMentionCount, 2);
  assert.equal((await groupState(group, owner)).unreadMentionCount, 0);
  assert.equal((await groupState(group, second)).unreadMentionCount, 0);

  const path = conversationPath(group, first);
  const beforeLookup = await groupState(group, first);
  realtime = [];
  const firstTarget = await firstUnreadMention(group, first);
  assert.deepEqual(firstTarget, { historyRevision: beforeLookup.historyRevision, target: mentionTarget(firstCopy) });
  assert.notEqual(firstTarget.target.messageId, firstMention.id);
  const around = expectGroupStatus(await request(`${path}/messages/history?around=${firstTarget.target.messageId}`,
    { person: first }), 200);
  assert.ok(around.items.some(message => message.id === firstCopy.id));
  assert.deepEqual(await groupState(group, first), beforeLookup);
  expectGroupEvents();

  let state = expectGroupStatus(await request(`${path}/read`, {
    person: first, body: { readThrough: firstCopy.unreadSequence },
  }), 200);
  assert.equal(state.unreadMentionCount, 1);
  assert.equal((await groupState(group, first)).unreadMentionCount, 1);
  assert.deepEqual(await firstUnreadMention(group, first),
    { historyRevision: state.historyRevision, target: mentionTarget(secondCopy) });
  state = expectGroupStatus(await request(`${path}/hide`, {
    person: first, body: { baseRevision: state.preferencesRevision },
  }), 200);
  assert.equal(state.unreadMentionCount, 0);
  assert.deepEqual(await firstUnreadMention(group, first), { historyRevision: state.historyRevision, target: null });
  expectGroupStatus(await send(group, owner, {}), 201);
  assert.equal((await groupState(group, first)).unreadMentionCount, 1);
  assert.deepEqual(await firstUnreadMention(group, first),
    { historyRevision: state.historyRevision, target: mentionTarget(secondCopy) });
  expectGroupStatus(await request(`${path}/messages/${secondCopy.id}`, { person: first, method: "DELETE" }), 200);
  assert.equal((await groupState(group, first)).unreadMentionCount, 0);
  assert.deepEqual(await firstUnreadMention(group, first), { historyRevision: state.historyRevision, target: null });
  const last = expectGroupStatus(await send(group, owner, mention), 201).messages[0];
  assert.equal((await groupState(group, first)).unreadMentionCount, 1);
  assert.deepEqual((await firstUnreadMention(group, first)).target, mentionTarget(await groupCopy(group, first, last)));
  expectGroupStatus(await request(`${conversationPath(group, owner)}/messages/${last.id}/recall`, { body: {} }), 200);
  assert.equal((await groupState(group, first)).unreadMentionCount, 0);
  assert.deepEqual(await firstUnreadMention(group, first), { historyRevision: state.historyRevision, target: null });
  expectGroupStatus(await send(group, owner, mention), 201);
  state = await groupState(group, first);
  assert.equal(state.unreadMentionCount, 1);
  state = expectGroupStatus(await request(`${path}/clear-history`, {
    person: first, body: { baseRevision: state.preferencesRevision },
  }), 200);
  assert.equal(state.unreadMentionCount, 0);
  assert.deepEqual(await firstUnreadMention(group, first),
    { historyRevision: beforeLookup.historyRevision + 1, target: null });
  assert.equal((await readGroupMessages(group, first)).length, 0);
  assert.ok((await readGroupMessages(group, second)).some(item => item.clientMessageId === firstMention.clientMessageId));
});

integration("unread mention target stays in the caller's group history including after departure", async () => {
  const group = await createManagedGroup();
  const name = groupMember(expectGroupStatus(await groupInfo(group), 200), first).name;
  const content = `@${name}，请查看`;
  const original = expectGroupStatus(await send(group, owner, {
    content, mentions: [mentionSpan(content, name, first)],
  }), 201).messages[0];
  const memberCopy = await groupCopy(group, first, original);
  const path = `${conversationPath(group, first)}/unread-mentions/first`;
  expectGroupStatus(await request(path, { person: null }), 401);
  for (const person of [owner, second, outsider]) expectGroupStatus(await request(path, { person }), 404);
  expectGroupStatus(await request(`/api/threads/${crypto.randomUUID()}/unread-mentions/first`), 404);
  const direct = await ensureFriendThreadForUser(owner.id, first.id);
  expectGroupStatus(await request(`/api/threads/${direct.thread.id}/unread-mentions/first`), 404);
  assert.deepEqual((await firstUnreadMention(group, owner)).target, null);
  assert.deepEqual((await firstUnreadMention(group, second)).target, null);

  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  const departed = await firstUnreadMention(group, first);
  assert.deepEqual(departed.target, mentionTarget(memberCopy));
  const around = expectGroupStatus(await request(
    `${conversationPath(group, first)}/messages/history?around=${departed.target.messageId}`, { person: first },
  ), 200);
  assert.ok(around.items.some(message => message.id === memberCopy.id));
});

integration("a group owner can mention everyone using a selected span alongside a member mention", async () => {
  const group = await createManagedGroup();
  const target = await createManagedGroup(createBody({ title: "全体提及转发目标" }));
  const name = groupMember(expectGroupStatus(await groupInfo(group), 200), first).name;
  const content = `🚩 @全体成员 和 @${name}`;
  const mentions = [mentionSpan(content, "全体成员", { id: "all" }), mentionSpan(content, name, first)];
  realtime = [];

  for (const path of ["/api/app/bootstrap?history=windowed", "/api/app/sync?history=windowed"]) {
    assert.equal(expectGroupStatus(await request(path, { person: first }), 200).chatGroupMentionAllEnabled, true);
  }
  const original = expectGroupStatus(await send(group, owner, { content: `  ${content}  `, mentions }), 201).messages[0];
  assert.equal(original.content, content);
  assert.deepEqual(original.metadata.groupMentions, mentions);
  assert.equal(original.metadata.mentionedCurrentUser, undefined);
  assert.equal((await groupState(group, owner)).unreadMentionCount, 0);
  for (const peer of [first, second]) {
    const [copy] = await readGroupMessages(group, peer);
    assert.deepEqual(copy.metadata.groupMentions, mentions);
    assert.equal(copy.metadata.mentionedCurrentUser, true);
    assert.equal((await groupState(group, peer)).unreadMentionCount, 1);
    const delivery = realtime.find(({ userId, event }) => userId === peer.id && event.type === "thread.message");
    assert.equal(delivery.event.message.metadata.mentionedCurrentUser, true);
    assert.ok(realtime.some(({ userId, event }) => userId === peer.id && event.type === "threads.changed"));
  }
  assert.equal(realtime.filter(({ event }) => event.type === "threads.changed").length, 2);

  const forwarded = expectGroupStatus(await forward(original, target.thread.id), 201).messages[0];
  assert.equal(forwarded.content, content);
  const [forwardedCopy] = await readGroupMessages(target, second);
  assert.equal(forwardedCopy.metadata.groupMentions, undefined);
  assert.equal(forwardedCopy.metadata.mentionedCurrentUser, undefined);
  assert.equal((await groupState(target, second)).unreadMentionCount, 0);

  realtime = [];
  const recalled = expectGroupStatus(await request(`${conversationPath(group, owner)}/messages/${original.id}/recall`, { body: {} }), 200);
  assert.equal(recalled.message.metadata.groupMentions, undefined);
  for (const peer of [first, second]) {
    const [copy] = await readGroupMessages(group, peer);
    assert.ok(copy.recalledAt);
    assert.equal(copy.metadata.groupMentions, undefined);
    assert.equal(copy.metadata.mentionedCurrentUser, undefined);
    assert.equal((await groupState(group, peer)).unreadMentionCount, 0);
    assert.ok(realtime.some(({ userId, event }) => userId === peer.id && event.type === "threads.changed"));
  }
});

integration("group-wide mentions use current manager permissions and exclude inactive and departed members", async () => {
  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  const group = await createManagedGroup(createBody({
    memberUserIds: [first.id, second.id, outsider.id],
  }));
  const content = "Hello @All members";
  const body = {
    content,
    mentions: [mentionSpan(content, "All members", { id: "all" })],
    clientMessageId: crypto.randomUUID(),
  };
  expectGroupStatus(await send(group, first, body), 403, "GROUP_MENTION_ALL_PERMISSION_REQUIRED");
  expectGroupEvents();
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, outsider), 200);
  await query("UPDATE users SET status='disabled' WHERE id=?", [second.id]);
  realtime = [];

  const original = expectGroupStatus(await send(group, first, body), 201).messages[0];
  const copies = await query("SELECT user_id, metadata FROM chat_messages WHERE client_message_id=?", [body.clientMessageId]);
  assert.deepEqual(copies.map(copy => copy.user_id).sort(), [owner.id, first.id].sort());
  assert.ok(copies.every(copy => copy.metadata.mentionedCurrentUser === (copy.user_id === first.id ? undefined : true)));
  assert.deepEqual([...new Set(realtime.map(({ userId }) => userId))], [owner.id]);

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 3, role: "member" }), 200);
  realtime = [];
  assert.deepEqual(expectGroupStatus(await send(group, first, body), 200).messages[0], original);
  expectGroupStatus(await send(group, first, { ...body, mentions: [] }), 409);
  expectGroupStatus(await send(group, first, { ...body, clientMessageId: crypto.randomUUID() }), 403, "GROUP_MENTION_ALL_PERMISSION_REQUIRED");
  expectGroupStatus(await send(group, outsider, { ...body, clientMessageId: crypto.randomUUID() }), 403);
  expectGroupEvents();
  const ordinary = expectGroupStatus(await send(group, first, { content }), 201).messages[0];
  assert.equal(ordinary.metadata.groupMentions, undefined);
  assert.equal((await groupState(group, owner)).unreadMentionCount, 1);
});

integration("invalid and non-group broadcast mentions never create message copies", async () => {
  const group = await createManagedGroup();
  const content = "@全体成员 @全体成员";
  const mention = mentionSpan(content, "全体成员", { id: "all" });
  const secondStart = content.lastIndexOf("@");
  const clientMessageId = crypto.randomUUID();
  for (const mentions of [
    [{ ...mention, end: mention.end - 1 }],
    [mention, { ...mention, start: secondStart, end: content.length }],
    [{ ...mention, userId: "ALL" }],
  ]) {
    expectGroupStatus(await send(group, owner, { content, mentions, clientMessageId }), 400, "GROUP_MENTION_INVALID");
  }

  const { thread: direct } = await ensureFriendThreadForUser(owner.id, second.id);
  const [agent] = await query(`INSERT INTO chat_threads (id,user_id,title,status_text,avatar_text,kind,agent_id)
    VALUES (?,?,'broadcast fixture','fixture','测','agent','miaoxun-butler') RETURNING id`, [crypto.randomUUID(), owner.id]);
  for (const thread of [direct, agent]) {
    const body = { content, mentions: [mention], clientMessageId };
    expectGroupStatus(await request(`/api/threads/${thread.id}/messages`, { body }), 400, "GROUP_MENTION_UNSUPPORTED");
  }
  assert.deepEqual(await query("SELECT id FROM chat_messages WHERE client_message_id=?", [clientMessageId]), []);
  expectGroupEvents();
});

const groupPinPath = (group, person) => `${conversationPath(group, person)}/group-pin`;
const getGroupPin = (group, person = owner) => request(groupPinPath(group, person), { person });
const putGroupPin = (group, person, messageId, baseRevision, duration = "indefinite") =>
  request(groupPinPath(group, person), { person, method: "PUT", body: { messageId, duration, baseRevision } });
const deleteGroupPin = (group, person, baseRevision) =>
  request(groupPinPath(group, person), { person, method: "DELETE", body: { baseRevision } });

function groupPinState(result, revision, pin) {
  const { serverTime, ...state } = expectGroupStatus(result, 200);
  assert.ok(Number.isFinite(Date.parse(serverTime)));
  assert.equal(state.revision, revision);
  if (pin === null) assert.equal(state.pin, null);
  return state;
}

integration("group pins use current manager roles, account-local ids and atomic revisions", async () => {
  const group = await createManagedGroup();
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  const original = expectGroupStatus(await send(group, second, { content: "   第一条\n\n实际内容  " }), 201).messages[0];
  const adminCopy = await groupCopy(group, first, original);
  const ownerCopy = await groupCopy(group, owner, original);
  const replacement = expectGroupStatus(await send(group, owner, { content: "替换候选" }), 201).messages[0];
  const otherGroup = await createManagedGroup(createBody({ title: "其他群的引用目标" }));
  const unrelated = expectGroupStatus(await send(otherGroup, owner, { clientMessageId: original.clientMessageId }), 201).messages[0];
  realtime = [];

  for (const path of ["/api/app/bootstrap?history=windowed", "/api/app/sync?history=windowed"]) {
    assert.equal(expectGroupStatus(await request(path, { person: second }), 200).chatGroupMessagePinEnabled, true);
  }
  groupPinState(await getGroupPin(group, second), 0, null);
  expectGroupStatus(await request(groupPinPath(group, owner), { person: null }), 401);
  expectGroupStatus(await request(groupPinPath(group, owner), { person: outsider }), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await putGroupPin(group, second, original.id, 0), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await deleteGroupPin(group, second, 0), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await putGroupPin(group, owner, adminCopy.id, 0), 404, "GROUP_PIN_MESSAGE_NOT_FOUND");
  expectGroupStatus(await putGroupPin(group, owner, unrelated.id, 0), 404, "GROUP_PIN_MESSAGE_NOT_FOUND");
  expectGroupStatus(await putGroupPin(group, owner, ownerCopy.id, 0, "48h"), 400);
  expectGroupEvents();

  const initial = groupPinState(await putGroupPin(group, first, adminCopy.id, 0, "24h"), 1).pin;
  assert.deepEqual(Object.keys(initial).sort(), ["expiresAt", "messageId", "pinnedAt", "preview", "senderName"]);
  assert.equal(initial.messageId, adminCopy.id);
  assert.equal(initial.senderName, original.senderName);
  assert.equal(initial.preview, "第一条 实际内容");
  assert.equal(Date.parse(initial.expiresAt) - Date.parse(initial.pinnedAt), 24 * 60 * 60 * 1000);
  assert.ok(realtime.every(({ event }) => Object.keys(event).length === 1));
  expectGroupEvents(owner, first, second);
  assert.deepEqual(groupPinState(await getGroupPin(group, owner), 1).pin, { ...initial, messageId: ownerCopy.id });
  assert.deepEqual(groupPinState(await getGroupPin(group, second), 1).pin, { ...initial, messageId: original.id });
  groupPinState(await getGroupPin(otherGroup), 0, null);

  assert.deepEqual(groupPinState(await putGroupPin(group, owner, ownerCopy.id, 1, "24h"), 1).pin,
    { ...initial, messageId: ownerCopy.id });
  expectGroupStatus(await putGroupPin(group, owner, ownerCopy.id, 0, "24h"), 409, "GROUP_PIN_CHANGED");
  expectGroupEvents();

  const writes = await Promise.all([
    putGroupPin(group, owner, replacement.id, 1, "7d"),
    deleteGroupPin(group, first, 1),
  ]);
  assert.deepEqual(writes.map(({ status }) => status).sort(), [200, 409]);
  const success = groupPinState(writes.find(({ status }) => status === 200), 2);
  expectGroupStatus(writes.find(({ status }) => status === 409), 409, "GROUP_PIN_CHANGED");
  expectGroupEvents(owner, first, second);
  assert.deepEqual(groupPinState(await getGroupPin(group), 2), success);
  if (success.pin) {
    assert.equal(success.pin.messageId, replacement.id);
    assert.equal(Date.parse(success.pin.expiresAt) - Date.parse(success.pin.pinnedAt), 7 * 24 * 60 * 60 * 1000);
  }

  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 2, role: "member" }), 200);
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, second), 200);
  realtime = [];
  expectGroupStatus(await getGroupPin(group, second), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await putGroupPin(group, first, adminCopy.id, 2), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await deleteGroupPin(group, first, 2), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupEvents();
  const next = groupPinState(await putGroupPin(group, owner, ownerCopy.id, 2), 3);
  assert.equal(next.pin.expiresAt, null);
  assert.equal(next.pin.messageId, ownerCopy.id);
  expectGroupEvents(owner, first);
  groupPinState(await deleteGroupPin(group, owner, 3), 4, null);
  expectGroupEvents(owner, first);
  groupPinState(await deleteGroupPin(group, owner, 4), 4, null);
  expectGroupEvents();
});

integration("older group pins respect history windows, local removal and group recall", async () => {
  const group = await createManagedGroup();
  const original = expectGroupStatus(await send(group, second, { content: "最近 40 条之外的置顶原文" }), 201).messages[0];
  const ownerCopy = await groupCopy(group, owner, original);
  const firstCopy = await groupCopy(group, first, original);
  for (let index = 0; index < 41; index += 1) {
    const sender = index % 2 === 0 ? owner : second;
    expectGroupStatus(await send(group, sender, { content: `窗口内消息 ${index + 1}` }), 201);
  }
  realtime = [];
  groupPinState(await putGroupPin(group, owner, ownerCopy.id, 0), 1);
  expectGroupEvents(owner, first, second);

  const bootstrap = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  const threadId = group.threads.get(first.id);
  assert.equal(bootstrap.messagesByThread[threadId].length, 40);
  assert.ok(!bootstrap.messagesByThread[threadId].some(({ id }) => id === firstCopy.id));
  const path = conversationPath(group, first);
  const historyAround = (messageId) => request(`${path}/messages/history?around=${messageId}`, { person: first });
  const { pin } = groupPinState(await getGroupPin(group, first), 1);
  assert.equal(pin.messageId, firstCopy.id);
  assert.equal(pin.preview, original.content);
  const history = expectGroupStatus(await historyAround(pin.messageId), 200);
  assert.ok(history.hasNewer);
  assert.ok(history.items.some(({ id }) => id === firstCopy.id));
  expectGroupStatus(await historyAround(ownerCopy.id), 404);

  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  const details = expectGroupStatus(await changeGroup(group, "/members", "POST", {
    baseRevision: 1, memberUserIds: [outsider.id],
  }), 200);
  const expanded = await groupWithThreads(group.thread);
  assert.deepEqual(groupPinState(await getGroupPin(expanded, outsider), 1, null), { revision: 1, pin: null });
  expectGroupStatus(await changeGroup(group, `/members/${outsider.id}`, "PATCH", {
    baseRevision: details.revision, role: "admin",
  }), 200);
  assert.deepEqual(groupPinState(await getGroupPin(expanded, outsider), 1, null),
    { revision: 1, pin: null, canClearHiddenPin: true });

  expectGroupStatus(await request(`${path}/messages/${firstCopy.id}`, { person: first, method: "DELETE" }), 200);
  assert.deepEqual(groupPinState(await getGroupPin(group, first), 1, null), { revision: 1, pin: null });
  expectGroupStatus(await historyAround(firstCopy.id), 404);
  assert.equal(groupPinState(await getGroupPin(group, second), 1).pin.messageId, original.id);
  const senderPath = conversationPath(group, second);
  const senderState = await groupState(group, second);
  expectGroupStatus(await request(`${senderPath}/clear-history`, {
    person: second, body: { baseRevision: senderState.preferencesRevision },
  }), 200);
  assert.deepEqual(groupPinState(await getGroupPin(group, second), 1, null), { revision: 1, pin: null });
  assert.equal(groupPinState(await getGroupPin(group), 1).pin.messageId, ownerCopy.id);

  realtime = [];
  expectGroupStatus(await moderatedRecall(ownerCopy, owner), 200);
  assert.deepEqual(realtime.filter(({ event }) => event.type === "threads.changed").map(({ userId }) => userId).sort(),
    [owner, first, second, outsider].map(({ id }) => id).sort());
  for (const person of [owner, first, second, outsider]) {
    assert.deepEqual(groupPinState(await getGroupPin(expanded, person), 2, null), { revision: 2, pin: null });
  }
  expectGroupStatus(await putGroupPin(group, owner, ownerCopy.id, 2), 404, "GROUP_PIN_MESSAGE_NOT_FOUND");
  expectGroupStatus(await request(`${conversationPath(group, owner)}/messages/history?around=${ownerCopy.id}`), 404);
});

integration("expiring group pins retain their revision and reject attempts to pin cleared messages", async () => {
  const group = await createManagedGroup();
  const original = expectGroupStatus(await send(group, owner, {}), 201).messages[0];
  const initial = groupPinState(await putGroupPin(group, owner, original.id, 0, "7d"), 1);
  assert.equal(Date.parse(initial.pin.expiresAt) - Date.parse(initial.pin.pinnedAt), 7 * 24 * 60 * 60 * 1000);
  await query(`UPDATE chat_group_message_pins
    SET pinned_at = statement_timestamp() - INTERVAL '8 days', expires_at = statement_timestamp() - INTERVAL '1 day'
    WHERE group_id = ?`, [group.groupId]);
  groupPinState(await getGroupPin(group), 1, null);
  groupPinState(await getGroupPin(group, first), 1, null);
  expectGroupStatus(await putGroupPin(group, owner, original.id, 0), 409, "GROUP_PIN_CHANGED");
  const replacement = groupPinState(await putGroupPin(group, owner, original.id, 1, "7d"), 2);

  const ownerState = await groupState(group, owner);
  expectGroupStatus(await request(`${conversationPath(group, owner)}/clear-history`, {
    body: { baseRevision: ownerState.preferencesRevision },
  }), 200);
  assert.deepEqual(groupPinState(await getGroupPin(group), 2, null), {
    revision: 2, pin: null, canClearHiddenPin: true, hiddenPinExpiresAt: replacement.pin.expiresAt,
  });
  assert.ok(groupPinState(await getGroupPin(group, first), 2).pin);
  expectGroupStatus(await putGroupPin(group, owner, original.id, 2), 404, "GROUP_PIN_MESSAGE_NOT_FOUND");
  groupPinState(await deleteGroupPin(group, owner, 2), 3, null);
  groupPinState(await getGroupPin(group, first), 3, null);
});

integration("group pin changes rolled back at commit never notify participants", async () => {
  const group = await createManagedGroup();
  const original = expectGroupStatus(await send(group, owner, {}), 201).messages[0];
  realtime = [];
  await query(`CREATE FUNCTION group_fixture_fail_pin_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.group_id = '${group.groupId}' THEN RAISE EXCEPTION 'isolated pin commit fixture'; END IF;
    RETURN NEW; END $$`);
  await query(`CREATE CONSTRAINT TRIGGER group_fixture_fail_pin_commit
    AFTER INSERT ON chat_group_message_pins DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_pin_commit()`);
  try {
    expectGroupStatus(await putGroupPin(group, owner, original.id, 0), 500);
    groupPinState(await getGroupPin(group, second), 0, null);
    expectGroupEvents();
  } finally {
    await query("DROP TRIGGER group_fixture_fail_pin_commit ON chat_group_message_pins");
    await query("DROP FUNCTION group_fixture_fail_pin_commit()");
  }
  groupPinState(await putGroupPin(group, owner, original.id, 0), 1);
  expectGroupEvents(owner, first, second);
  assert.ok(groupPinState(await getGroupPin(group, second), 1).pin);
});

const groupAnnouncementPath = group => groupPath(group) + "/announcement";
const getGroupAnnouncement = (group, person = owner) => request(groupAnnouncementPath(group), { person });
const readGroupAnnouncement = (group, person, version) =>
  request(groupAnnouncementPath(group) + "/read", { person, body: { version } });
const publishGroupAnnouncement = (group, baseRevision, announcement, person = owner) =>
  changeGroup(group, "", "PATCH", { baseRevision, announcement }, person);

function announcementState(result, version, content, { needsConfirmation = false, confirmed = false, confirmation } = {}) {
  const state = expectGroupStatus(result, 200);
  const { updatedAt, ...fields } = state;
  assert.deepEqual(fields, { version, content, needsConfirmation, confirmed, ...(confirmation ? { confirmation } : {}) });
  if (version === 0) assert.equal(updatedAt, null);
  else assert.ok(Number.isFinite(Date.parse(updatedAt)));
  return state;
}

async function announcementThread(group, person, { version, unread, updatedAfter } = {}) {
  const path = updatedAfter
    ? `/api/app/sync?history=windowed&updatedAfter=${encodeURIComponent(updatedAfter)}`
    : "/api/app/bootstrap?history=windowed";
  const data = expectGroupStatus(await request(path, { person }), 200);
  assert.equal(data.chatGroupAnnouncementReadEnabled, true);
  const thread = data.threads.find(({ id }) => id === group.threads.get(person.id));
  assert.ok(thread, "the account-scoped group thread is present");
  assert.equal(thread.groupAnnouncementVersion, version);
  assert.equal(thread.groupAnnouncementUnread, unread);
  return { thread, serverTime: data.serverTime };
}

integration("group announcements project a new revision without changing chat reads and only expose confirmation counts to managers", async () => {
  const group = await createManagedGroup();
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", {
    baseRevision: 1, role: "admin",
  }), 200);
  const memberBase = await announcementThread(group, second, { version: 0, unread: false });
  await announcementThread(group, owner, { version: 0, unread: false });
  announcementState(await getGroupAnnouncement(group), 0, "");
  expectGroupStatus(await getGroupAnnouncement(group, null), 401);
  expectGroupStatus(await getGroupAnnouncement(group, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await readGroupAnnouncement(group, outsider, 0), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await publishGroupAnnouncement(group, 2, "普通成员不能发布", second), 403, "GROUP_PERMISSION_REQUIRED");

  realtime = [];
  const text = "群公告第一版，需确认";
  const published = expectGroupStatus(await publishGroupAnnouncement(group, 2, text, first), 200);
  assert.equal(published.announcement, text);
  assert.equal(published.announcementUnread, false);
  assert.equal(expectGroupStatus(await groupInfo(group, second), 200).announcementUnread, true);
  expectGroupEvents(owner, first, second);
  const author = announcementState(await getGroupAnnouncement(group, first), 1, text, {
    confirmed: true, confirmation: { confirmedCount: 1, memberCount: 3 },
  });
  announcementState(await getGroupAnnouncement(group, owner), 1, text, {
    needsConfirmation: true, confirmation: { confirmedCount: 1, memberCount: 3 },
  });
  const member = announcementState(await getGroupAnnouncement(group, second), 1, text, { needsConfirmation: true });
  assert.equal(member.updatedAt, author.updatedAt);
  await announcementThread(group, second, { version: 1, unread: true, updatedAfter: memberBase.serverTime });
  await announcementThread(group, first, { version: 1, unread: false });
  expectGroupEvents();

  expectGroupStatus(await send(group, owner, { content: "这是一条聊天消息" }), 201);
  const previous = await groupState(group, second);
  expectGroupStatus(await request(`${conversationPath(group, second)}/read`, {
    person: second, body: { readThrough: previous.unreadSequence },
  }), 200);
  const { serverTime } = await announcementThread(group, second, { version: 1, unread: true });
  assert.equal((await groupState(group, second)).readSequence, previous.unreadSequence);
  realtime = [];

  const concurrentReads = await Promise.all([
    readGroupAnnouncement(group, second, 1),
    readGroupAnnouncement(group, second, 1),
  ]);
  for (const result of concurrentReads) announcementState(result, 1, text, { confirmed: true });
  expectGroupEvents(owner, first, second);
  await announcementThread(group, second, { version: 1, unread: false, updatedAfter: serverTime });
  announcementState(await getGroupAnnouncement(group, first), 1, text, {
    confirmed: true, confirmation: { confirmedCount: 2, memberCount: 3 },
  });
  announcementState(await readGroupAnnouncement(group, second, 1), 1, text, { confirmed: true });
  expectGroupEvents();

  const titleOnly = expectGroupStatus(await changeGroup(group, "", "PATCH", {
    baseRevision: published.revision, title: "群资料标题修改", announcement: text,
  }), 200);
  expectGroupEvents(owner, first, second);
  assert.deepEqual(await getGroupAnnouncement(group, first), {
    status: 200,
    data: { ...author, confirmation: { confirmedCount: 2, memberCount: 3 } },
  });
  await announcementThread(group, second, { version: 1, unread: false });
  expectGroupStatus(await publishGroupAnnouncement(group, titleOnly.revision, text, first), 200);
  expectGroupEvents();
});

integration("group announcement confirmation rejects stale versions across edits, joins, departure and clearing", async () => {
  const group = await createManagedGroup();
  const v1 = expectGroupStatus(await publishGroupAnnouncement(group, 1, "旧公告内容"), 200);
  const staleVsEdit = await Promise.all([
    readGroupAnnouncement(group, first, 1),
    publishGroupAnnouncement(group, v1.revision, "替换后的公告"),
  ]);
  assert.ok([200, 409].includes(staleVsEdit[0].status));
  const v2 = expectGroupStatus(staleVsEdit[1], 200);
  realtime = [];
  announcementState(await getGroupAnnouncement(group, first), 2, "替换后的公告", { needsConfirmation: true });
  expectGroupStatus(await readGroupAnnouncement(group, first, 1), 409, "GROUP_ANNOUNCEMENT_CHANGED");
  expectGroupEvents();

  const departed = expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  expectGroupStatus(await getGroupAnnouncement(group, first), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await readGroupAnnouncement(group, first, 2), 404, "GROUP_NOT_FOUND");
  const departedBootstrap = expectGroupStatus(await request("/api/app/bootstrap?history=windowed", { person: first }), 200);
  assert.notEqual(departedBootstrap.threads.find(({ id }) => id === group.threads.get(first.id)).groupAnnouncementUnread, true);

  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  const invited = expectGroupStatus(await changeGroup(group, "/members", "POST", {
    baseRevision: departed.groupManagementRevision, memberUserIds: [first.id, outsider.id],
  }), 200);
  for (const person of [first, outsider]) {
    announcementState(await getGroupAnnouncement(group, person), 2, "替换后的公告", { needsConfirmation: true });
  }
  await query("UPDATE users SET status='disabled' WHERE id=?", [second.id]);
  announcementState(await getGroupAnnouncement(group, owner), 2, "替换后的公告", {
    confirmed: true, confirmation: { confirmedCount: 1, memberCount: 3 },
  });

  realtime = [];
  const cleared = expectGroupStatus(await publishGroupAnnouncement(group, invited.revision, " "), 200);
  assert.equal(cleared.announcement, "");
  const expanded = await groupWithThreads(group.thread);
  await announcementThread(expanded, outsider, { version: 3, unread: false });
  announcementState(await getGroupAnnouncement(group, outsider), 3, "");
  expectGroupStatus(await readGroupAnnouncement(group, outsider, 2), 409, "GROUP_ANNOUNCEMENT_CHANGED");
  announcementState(await readGroupAnnouncement(group, outsider, 3), 3, "");
  assert.ok(realtime.every(({ userId }) => userId !== second.id));
  assert.ok(cleared.revision > v2.revision);
});

integration("group announcement publication and confirmation rolled back at commit send no realtime events", async () => {
  const group = await createManagedGroup();
  await query(`CREATE FUNCTION group_fixture_fail_announcement_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.group_id = '${group.groupId}' AND NEW.announcement_read_version <> OLD.announcement_read_version THEN
      RAISE EXCEPTION 'isolated announcement commit fixture';
    END IF; RETURN NEW; END $$`);
  const addTrigger = () => query(`CREATE CONSTRAINT TRIGGER group_fixture_fail_announcement_commit
    AFTER UPDATE ON chat_group_members DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION group_fixture_fail_announcement_commit()`);
  const dropTrigger = () => query("DROP TRIGGER group_fixture_fail_announcement_commit ON chat_group_members");
  try {
    await addTrigger();
    expectGroupStatus(await publishGroupAnnouncement(group, 1, "提交失败的群公告"), 500);
    announcementState(await getGroupAnnouncement(group, second), 0, "");
    assert.equal(expectGroupStatus(await groupInfo(group), 200).revision, 1);
    expectGroupEvents();
    await dropTrigger();

    expectGroupStatus(await publishGroupAnnouncement(group, 1, "已经发布的群公告"), 200);
    expectGroupEvents(owner, first, second);
    await addTrigger();
    expectGroupStatus(await readGroupAnnouncement(group, second, 1), 500);
    announcementState(await getGroupAnnouncement(group, second), 1, "已经发布的群公告", { needsConfirmation: true });
    await announcementThread(group, second, { version: 1, unread: true });
    expectGroupEvents();
  } finally {
    await query("DROP TRIGGER IF EXISTS group_fixture_fail_announcement_commit ON chat_group_members");
    await query("DROP FUNCTION group_fixture_fail_announcement_commit()");
  }
  announcementState(await readGroupAnnouncement(group, second, 1), 1, "已经发布的群公告", { confirmed: true });
  expectGroupEvents(owner, second);
});

integration("group member mute enforces manager scope, group revision and private state", async () => {
  const group = await createManagedGroup();
  const read = (person, path = "sync?history=windowed") => request(`/api/app/${path}`, { person });
  const threadIn = (payload, person) => payload.threads.find(({ id }) => id === group.threads.get(person.id));
  const { thread: direct } = await ensureFriendThreadForUser(second.id, owner.id);
  const initial = expectGroupStatus(await read(second), 200);
  assert.equal(initial.chatGroupMemberMuteEnabled, true);
  assert.equal(threadIn(initial, second).groupMutedUntil, null);
  assert.equal(Object.hasOwn(initial.threads.find(({ id }) => id === direct.id), "groupMutedUntil"), false);

  expectGroupStatus(await changeMemberMute(group, second, 1, "10m", null), 401);
  expectGroupStatus(await changeMemberMute(group, second, 1, "10m", outsider), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await changeMemberMute(group, second, 1, "10m", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeMemberMute(group, owner, 1, "10m"), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeMemberMute(group, outsider, 1, "10m"), 404, "GROUP_MEMBER_NOT_FOUND");
  expectGroupStatus(await changeMemberMute(group, second, 1, "15m"), 400);
  assert.equal(expectGroupStatus(await groupInfo(group), 200).revision, 1);
  expectGroupEvents();

  const promoted = expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", {
    baseRevision: 1, role: "admin",
  }), 200);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await changeMemberMute(group, first, promoted.revision, "10m", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeMemberMute(group, owner, promoted.revision, "10m", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await changeMemberMute(group, second, 1, "10m", first), 409, "GROUP_STATE_CHANGED");
  expectGroupEvents();

  const [{ now: beforeMute }] = await query("SELECT clock_timestamp() AS now");
  const muted = expectGroupStatus(await changeMemberMute(group, second, promoted.revision, "10m", first), 200);
  const [{ now: afterMute }] = await query("SELECT clock_timestamp() AS now");
  assert.equal(muted.revision, promoted.revision + 1);
  const mutedUntil = rosterMember(muted, second).mutedUntil;
  assert.ok(Date.parse(mutedUntil) >= Number(beforeMute) + 600_000);
  assert.ok(Date.parse(mutedUntil) <= Number(afterMute) + 600_000);
  expectGroupEvents(owner, first, second);

  const mutedAdmin = expectGroupStatus(await changeMemberMute(group, first, muted.revision, "1h"), 200);
  assert.ok(rosterMember(mutedAdmin, first).mutedUntil);
  expectGroupEvents(owner, first, second);
  const managerView = expectGroupStatus(await groupInfo(group, first), 200);
  const memberView = expectGroupStatus(await groupInfo(group, second), 200);
  assert.equal(rosterMember(managerView, second).mutedUntil, mutedUntil);
  assert.equal(rosterMember(memberView, second).mutedUntil, mutedUntil);
  assert.equal(Object.hasOwn(rosterMember(memberView, first), "mutedUntil"), false);
  assert.equal(Object.hasOwn(rosterMember(memberView, owner), "mutedUntil"), false);
  assert.equal(Object.hasOwn(expectGroupStatus(await changeGroup(group, "/members", "GET", undefined, second), 200)
    .find(({ id }) => id === first.id), "mutedUntil"), false);

  const boot = expectGroupStatus(await read(second, "bootstrap?history=windowed"), 200);
  const sync = expectGroupStatus(await read(second, `sync?history=windowed&updatedAfter=${encodeURIComponent(initial.serverTime)}`), 200);
  assert.equal(boot.chatGroupMemberMuteEnabled, true);
  assert.equal(sync.chatGroupMemberMuteEnabled, true);
  for (const payload of [boot, sync]) {
    assert.equal(threadIn(payload, second).groupMutedUntil, mutedUntil);
    assert.equal(threadIn(payload, second).groupManagementRevision, mutedAdmin.revision);
  }
  const ownerView = expectGroupStatus(await read(owner), 200);
  assert.equal(threadIn(ownerView, owner).groupMutedUntil, null);

  const elevated = expectGroupStatus(await changeGroup(group, `/members/${second.id}`, "PATCH", {
    baseRevision: mutedAdmin.revision, role: "admin",
  }), 200);
  assert.equal(rosterMember(elevated, second).mutedUntil, mutedUntil);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await changeMemberMute(group, second, elevated.revision, "clear", first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupEvents();

  const transferred = expectGroupStatus(await changeGroup(group, "/ownership", "POST", {
    baseRevision: elevated.revision, userId: second.id,
  }), 200);
  assert.equal(transferred.revision, elevated.revision + 1);
  assert.equal(Object.hasOwn(rosterMember(transferred, second), "mutedUntil"), false);
  expectGroupEvents(owner, first, second);
  const newOwner = expectGroupStatus(await groupInfo(group, second), 200);
  assert.equal(rosterMember(newOwner, second).mutedUntil, null);
  assert.equal(threadIn(expectGroupStatus(await read(second), 200), second).groupMutedUntil, null);
  expectGroupStatus(await send(group, second, {}), 201);
});

integration("a muted member keeps history and committed receipts while new group writes are rejected", async () => {
  const group = await createManagedGroup();
  const source = await createManagedGroup();
  const targetThread = group.threads.get(first.id);
  const sourceThread = source.threads.get(first.id);
  const sourceOne = expectGroupStatus(await send(source, first, { content: "第一条转发来源" }), 201).messages[0];
  const sourceTwo = expectGroupStatus(await send(source, first, { content: "第二条转发来源" }), 201).messages[0];

  const media = Buffer.from("隔离禁言前已发送的资料");
  const uploadMedia = (key = crypto.randomUUID()) => request(`/api/threads/${targetThread}/attachments/upload`, {
    person: first, body: media,
    headers: {
      "Content-Type": "application/octet-stream",
      "Idempotency-Key": key,
      "X-Miaoxun-Filename": "shared.txt",
      "X-Miaoxun-Attachment-Kind": "file",
      "X-Miaoxun-Attachment-Mime": "text/plain",
    },
  });
  const uploadKey = crypto.randomUUID();
  const attachment = expectGroupStatus(await uploadMedia(uploadKey), 201);
  const sendBody = { content: "已有文件消息", clientMessageId: crypto.randomUUID(), attachmentIds: [attachment.id] };
  const sent = expectGroupStatus(await send(group, first, sendBody), 201).messages[0];
  const single = (clientMessageId = crypto.randomUUID()) =>
    forward(sourceOne, targetThread, { person: first, clientMessageId });
  const merged = (clientMessageId = crypto.randomUUID()) =>
    forwardMerged(sourceThread, [sourceOne.id, sourceTwo.id], targetThread, { person: first, clientMessageId });
  const singleKey = crypto.randomUUID();
  const mergedKey = crypto.randomUUID();
  const forwarded = expectGroupStatus(await single(singleKey), 201).messages[0];
  const combined = expectGroupStatus(await merged(mergedKey), 201).messages[0];
  realtime = [];

  const mute = expectGroupStatus(await changeMemberMute(group, first, 1, "24h"), 200);
  const mutedUntil = rosterMember(mute, first).mutedUntil;
  expectGroupEvents(owner, first, second);
  const snapshot = async () => ({
    messages: await query(`SELECT m.id, m.client_message_id FROM chat_messages m
      JOIN chat_threads t ON t.id=m.thread_id WHERE t.group_id=? ORDER BY m.id`, [group.groupId]),
    threads: await query("SELECT id, unread_count, updated_at FROM chat_threads WHERE group_id=? ORDER BY id", [group.groupId]),
    attachments: await query("SELECT id FROM chat_attachments WHERE thread_id=? ORDER BY id", [targetThread]),
  });
  const before = await snapshot();
  const structured = () => request(`/api/threads/${targetThread}/attachments`, {
    person: first, headers: { "Idempotency-Key": crypto.randomUUID() },
    body: { kind: "location", latitude: 0, longitude: 0 },
  });
  const newBody = { content: "解除禁言后重试", clientMessageId: crypto.randomUUID() };
  const rejected = await Promise.all([send(group, first, newBody), single(), merged(), uploadMedia(), structured()]);
  for (const result of rejected) {
    expectGroupStatus(result, 403, "GROUP_MEMBER_MUTED");
    assert.deepEqual(result.error.details, {
      code: "GROUP_MEMBER_MUTED", mutedUntil, groupManagementRevision: mute.revision,
    });
  }
  assert.equal(expectGroupStatus(await send(group, first, sendBody), 200).messages[0].id, sent.id);
  assert.equal(expectGroupStatus(await single(singleKey), 200).messages[0].id, forwarded.id);
  assert.equal(expectGroupStatus(await merged(mergedKey), 200).messages[0].id, combined.id);
  assert.equal(expectGroupStatus(await uploadMedia(uploadKey), 201).id, attachment.id);
  expectGroupStatus(await send(group, first, { ...sendBody, content: "更改已提交标识" }), 409);
  const history = expectGroupStatus(await request(`/api/threads/${targetThread}/messages`, { person: first }), 200);
  assert.ok(history.some(({ id, content }) => id === sent.id && content === sent.content));
  const oldAttachment = await request(attachment.downloadPath, { person: first });
  assert.equal(oldAttachment.status, 200);
  assert.deepEqual(oldAttachment.content, media);
  assert.deepEqual(await snapshot(), before);
  expectGroupEvents();

  // Sending to another group is independent, even when the source is the muted group.
  expectGroupStatus(await forward(sent, sourceThread, { person: first }), 201);
  const received = expectGroupStatus(await send(group, second, { content: "禁言期间依然接收" }), 201).messages[0];
  assert.ok(expectGroupStatus(await request(`/api/threads/${targetThread}/messages`, { person: first }), 200)
    .some(({ clientMessageId }) => clientMessageId === received.clientMessageId));
  realtime = [];

  const cleared = expectGroupStatus(await changeMemberMute(group, first, mute.revision, "clear"), 200);
  assert.equal(rosterMember(cleared, first).mutedUntil, null);
  assert.equal(cleared.revision, mute.revision + 1);
  expectGroupEvents(owner, first, second);
  const unchanged = expectGroupStatus(await changeMemberMute(group, first, cleared.revision, "clear"), 200);
  assert.equal(unchanged.revision, cleared.revision);
  expectGroupEvents();
  expectGroupStatus(await send(group, first, newBody), 201);
});

integration("group member mute expires on the database clock and is cleared by leaving and rejoining", async () => {
  const group = await createManagedGroup();
  const muted = expectGroupStatus(await changeMemberMute(group, first, 1, "7d"), 200);
  assert.ok(rosterMember(muted, first).mutedUntil);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await send(group, first, {}), 403, "GROUP_MEMBER_MUTED");

  await query(`UPDATE chat_group_members SET muted_until=clock_timestamp() - INTERVAL '1 second'
    WHERE group_id=? AND user_id=?`, [group.groupId, first.id]);
  const expired = expectGroupStatus(await groupInfo(group, first), 200);
  assert.equal(rosterMember(expired, first).mutedUntil, null);
  assert.equal(expired.revision, muted.revision);
  const renewedMessage = expectGroupStatus(await send(group, first, {}), 201).messages[0];
  assert.ok(renewedMessage.id);
  realtime = [];

  const remuted = expectGroupStatus(await changeMemberMute(group, first, expired.revision, "10m"), 200);
  expectGroupEvents(owner, first, second);
  const left = expectGroupStatus(await changeGroup(group, "/membership", "DELETE", undefined, first), 200);
  assert.equal(left.groupManagementRevision, remuted.revision + 1);
  expectGroupEvents(owner, first, second);
  expectGroupStatus(await changeMemberMute(group, first, left.groupManagementRevision, "clear"), 404, "GROUP_MEMBER_NOT_FOUND");
  expectGroupStatus(await changeMemberMute(group, second, left.groupManagementRevision, "10m", first), 404, "GROUP_NOT_FOUND");
  const [{ muted_until: stored }] = await query("SELECT muted_until FROM chat_group_members WHERE group_id=? AND user_id=?", [group.groupId, first.id]);
  assert.equal(stored, null);
  await assert.rejects(query(`UPDATE chat_group_members SET muted_until=clock_timestamp() + INTERVAL '1 hour'
    WHERE group_id=? AND user_id=?`, [group.groupId, first.id]), { constraint: "chat_group_members_mute_active_membership" });
  expectGroupEvents();

  const rejoined = expectGroupStatus(await changeGroup(group, "/members", "POST", {
    baseRevision: left.groupManagementRevision, memberUserIds: [first.id],
  }), 200);
  assert.equal(rosterMember(rejoined, first).mutedUntil, null);
  expectGroupEvents(owner, first, second);
  assert.equal((await groupWithThreads(group.thread)).threads.get(first.id), group.threads.get(first.id));
  expectGroupStatus(await send(group, first, {}), 201);
});

async function waitForBlockedTransaction(blocker) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const [blocked] = await query(`SELECT pid FROM pg_stat_activity
      WHERE datname=current_database() AND ?=ANY(pg_blocking_pids(pid))`, [blocker]);
    if (blocked) return blocked.pid;
    await delay(10);
  }
  assert.fail("expected an API transaction to wait for the test's database lock");
}

integration("group member mute publishes after commit and serializes a concurrent fresh send", async () => {
  const group = await createManagedGroup();
  const trigger = "group_fixture_mute_write";
  const lockKey = 41938027;
  await query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.group_id = '${group.groupId}' AND NEW.muted_until IS DISTINCT FROM OLD.muted_until THEN
      IF NEW.muted_until > clock_timestamp() + INTERVAL '1 hour' THEN
        RAISE EXCEPTION 'isolated mute commit fixture';
      END IF;
      PERFORM pg_advisory_xact_lock(${lockKey});
    END IF;
    RETURN NEW;
  END $$`);
  const client = await (await getPool()).connect();
  const projectedThreads = () => query(`SELECT id, group_management_revision, updated_at
    FROM chat_threads WHERE group_id=? ORDER BY id`, [group.groupId]);
  try {
    await query(`CREATE CONSTRAINT TRIGGER ${trigger}
      AFTER UPDATE ON chat_group_members DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION ${trigger}()`);
    // A long duration forces a commit-time error. A short duration waits on our advisory lock.
    const before = await projectedThreads();
    expectGroupStatus(await changeMemberMute(group, first, 1, "24h"), 500);
    const unchanged = expectGroupStatus(await groupInfo(group), 200);
    assert.equal(unchanged.revision, 1);
    assert.equal(rosterMember(unchanged, first).mutedUntil, null);
    assert.deepEqual(await projectedThreads(), before);
    expectGroupEvents();

    const { rows: [{ pid }] } = await client.query("SELECT pg_backend_pid() AS pid");
    await client.query("SELECT pg_advisory_lock($1)", [lockKey]);
    const pending = [changeMemberMute(group, first, 1, "10m")];
    try {
      const mutating = await waitForBlockedTransaction(pid);
      pending.push(send(group, first, { content: "正在提交的禁言应事先阻断" }));
      await waitForBlockedTransaction(mutating);
      const during = expectGroupStatus(await groupInfo(group), 200);
      assert.equal(during.revision, 1);
      assert.equal(rosterMember(during, first).mutedUntil, null);
      expectGroupEvents();
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [lockKey]);
      await Promise.allSettled(pending);
    }
    const [mutation, sendResult] = await Promise.all(pending);
    const updated = expectGroupStatus(mutation, 200);
    assert.equal(updated.revision, 2);
    expectGroupStatus(sendResult, 403, "GROUP_MEMBER_MUTED");
    assert.equal(sendResult.error.details.mutedUntil, rosterMember(updated, first).mutedUntil);
    assert.deepEqual(await query(`SELECT m.id FROM chat_messages m JOIN chat_threads t ON t.id=m.thread_id
      WHERE t.group_id=?`, [group.groupId]), []);
    expectGroupEvents(owner, first, second);
  } finally {
    client.release();
    await query(`DROP TRIGGER IF EXISTS ${trigger} ON chat_group_members`);
    await query(`DROP FUNCTION ${trigger}()`);
  }
});


integration("incremental group sync picks up an implicit unmute after a prolonged recipient row lock", async () => {
  const group = await createManagedGroup();
  const muted = expectGroupStatus(await changeMemberMute(group, first, 1, "10m"), 200);
  const threadId = group.threads.get(first.id);
  const readSync = async updatedAfter => expectGroupStatus(await request(
    `/api/app/sync?history=windowed${updatedAfter ? `&updatedAfter=${encodeURIComponent(updatedAfter)}` : ""}`,
    { person: first },
  ), 200);

  const client = await (await getPool()).connect();
  const { rows: [{ pid }] } = await client.query("SELECT pg_backend_pid() AS pid");
  let pending;
  let cursor;
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM chat_threads WHERE id=$1 FOR NO KEY UPDATE", [threadId]);
    pending = changeGroup(group, "/ownership", "POST", { baseRevision: muted.revision, userId: first.id });
    await waitForBlockedTransaction(pid);
    // Advance past the existing five-second management timestamp overlap.
    await delay(5150);
    const during = await readSync();
    assert.equal(during.threads.find(({ id }) => id === threadId).groupMutedUntil, rosterMember(muted, first).mutedUntil);
    cursor = during.serverTime;
  } finally {
    await client.query("ROLLBACK");
    client.release();
    if (pending) await Promise.allSettled([pending]);
  }

  const transferred = expectGroupStatus(await pending, 200);
  const after = await readSync(cursor);
  const thread = after.threads.find(({ id }) => id === threadId);
  assert.ok(thread, "the next incremental sync must include the updated group projection");
  assert.equal(thread.groupRole, "owner");
  assert.equal(thread.groupManagementRevision, transferred.revision);
  assert.equal(thread.groupMutedUntil, null);
});

integration("ordinary sends cap each conversation and preserve concurrent retries at the limit", async () => {
  const group = await createManagedGroup();
  await friendDirection(owner, outsider);
  await friendDirection(outsider, owner);
  const { thread: direct } = await ensureFriendThreadForUser(owner.id, outsider.id);

  for (const threadId of [group.threads.get(owner.id), direct.id]) {
    const path = `/api/threads/${threadId}/messages`;
    const sendMessage = body => request(path, { body });
    for (let count = 0; count < 29; count += 1) {
      expectGroupStatus(await sendMessage({ content: `Before the limit ${count}`, clientMessageId: crypto.randomUUID() }), 201);
    }
    const lastMessage = { content: "Last admitted message", clientMessageId: crypto.randomUUID() };
    const simultaneous = await Promise.all([sendMessage(lastMessage), sendMessage(lastMessage)]);
    assert.deepEqual(simultaneous.map(result => result.status).sort(), [200, 201]);
    assert.equal(simultaneous[0].data.messages[0].id, simultaneous[1].data.messages[0].id);
    const denied = await sendMessage({ content: "Blocked message", clientMessageId: crypto.randomUUID() });
    expectGroupStatus(denied, 429, "RATE_LIMITED");
    assert.equal(denied.error.details.limit, 30);
    const retry = expectGroupStatus(await sendMessage(lastMessage), 200);
    assert.equal(retry.messages[0].id, simultaneous[0].data.messages[0].id);
  }
});

integration("ordinary sends share the hourly quota across conversations", async t => {
  const peers = Array.from({ length: 21 }, () => crypto.randomUUID());
  t.after(() => query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [peers]));
  await insertExtraGroupUsers(peers);
  await makeExtraGroupUsersFriends(peers, otherApplicant);

  const sendTo = async (peerId) => {
    const { thread } = await ensureFriendThreadForUser(otherApplicant.id, peerId);
    return (content) => request(`/api/threads/${thread.id}/messages`, {
      person: otherApplicant,
      body: { content, clientMessageId: crypto.randomUUID() },
    });
  };
  for (const peerId of peers.slice(0, 20)) {
    const sendMessage = await sendTo(peerId);
    for (let message = 0; message < 30; message += 1) {
      expectGroupStatus(await sendMessage(`Hourly quota message ${message}`), 201);
    }
  }

  const sendAfterQuota = await sendTo(peers[20]);
  const denied = await sendAfterQuota("New conversation above the hourly quota");
  expectGroupStatus(denied, 429, "RATE_LIMITED");
  assert.equal(denied.error.details.action, "chat.message.send.user");
  assert.equal(denied.error.details.limit, 600);
  assert.ok(denied.error.details.retryAfterSeconds > 0);
});

integration("owner-only group disband is revisioned, closes joins and retains each member's history", async () => {
  const creation = createBody();
  const group = await createManagedGroup(creation);
  const change = (baseRevision, person = owner) => changeGroup(group, "/disband", "DELETE", { baseRevision }, person);
  expectGroupStatus(await changeGroup(group, `/members/${first.id}`, "PATCH", { baseRevision: 1, role: "admin" }), 200);
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  const before = expectGroupStatus(await send(group, owner, { content: "解散前保留的历史" }), 201).messages[0];
  const snapshot = expectGroupStatus(await request("/api/app/sync?history=windowed", { person: first }), 200);
  realtime = [];
  groupJoinQueueEvents = [];

  assert.equal(expectGroupStatus(await groupInfo(group), 200).canDisband, true);
  assert.equal(expectGroupStatus(await groupInfo(group, first), 200).canDisband, false);
  expectGroupStatus(await change(2, null), 401);
  expectGroupStatus(await change(2, first), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await change(2, second), 403, "GROUP_PERMISSION_REQUIRED");
  expectGroupStatus(await change(2, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await change(1), 409, "GROUP_STATE_CHANGED");
  expectGroupStatus(await changeGroup(group, "/membership", "DELETE"), 409, "GROUP_OWNER_TRANSFER_REQUIRED");
  expectGroupEvents();
  assert.equal(noticeEvents.length, 0);
  expectGroupStatus(await previewJoin(outsider, code), 200);

  assert.deepEqual(expectGroupStatus(await change(2), 200), { ok: true, groupManagementRevision: 3 });
  expectGroupEvents(owner, first, second);
  assert.deepEqual(groupJoinQueueEvents.map(event => event.userId).sort(), [owner.id, first.id].sort());
  assert.equal(noticeEvents.length, 4);
  assert.equal(noticeEvents.find(notice => notice.userId === outsider.id)?.kind, "group.join.rejected");
  assert.equal((await listNotificationsForUser(outsider.id)).find(notice => notice.targetId === pending.id)?.payload.groupDisbanded, true);
  const { requests } = expectGroupStatus(await listOwnJoins(outsider), 200);
  assert.equal(requests.find(candidate => candidate.id === pending.id)?.status, "rejected");
  const [closed] = await query("SELECT owner_user_id FROM chat_groups WHERE id=?", [group.groupId]);
  assert.equal(closed.owner_user_id, null);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_group_join_codes WHERE group_id=?", [group.groupId]))[0].total, 0);
  expectGroupStatus(await previewJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await requestJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  expectGroupStatus(await decideJoin(group, pending.id, "approve"), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await changeGroup(group, "/members", "POST", { baseRevision: 3, memberUserIds: [outsider.id] }), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await change(3), 404, "GROUP_NOT_FOUND");

  for (const person of [owner, first, second]) {
    const notice = (await listNotificationsForUser(person.id)).find(item => item.targetId === group.groupId);
    assert.equal(notice?.kind, "group.disbanded");
    expectGroupStatus(await groupInfo(group, person), 404, "GROUP_NOT_FOUND");
    expectGroupStatus(await send(group, person, {}), 403);
    const sync = expectGroupStatus(await request(`/api/app/sync?history=windowed&updatedAfter=${encodeURIComponent(snapshot.serverTime)}`, { person }), 200);
    const thread = sync.threads.find(({ id }) => id === group.threads.get(person.id));
    assert.equal(thread?.groupMembershipStatus, "left");
    assert.equal(thread.groupManagementRevision, 3);
    assert.equal(thread.status, "群聊已解散");
    const history = expectGroupStatus(await request(`/api/threads/${thread.id}/messages`, { person }), 200);
    assert.deepEqual(history.map(({ clientMessageId }) => clientMessageId), [before.clientMessageId]);
  }
  const replay = await createGroupChat({ userId: owner.id, ...creation });
  assert.equal(replay.created, false);
  assert.equal(replay.thread.id, group.thread.id);
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_group_members WHERE group_id=? AND left_at IS NULL", [group.groupId]))[0].total, 0);
  expectGroupEvents();
});

integration("group disband and join approval serialize without resurrecting the group", async () => {
  const group = await createManagedGroup();
  const { code } = expectGroupStatus(await issueJoinCode(group), 201);
  const pending = joinReceipt(await requestJoin(outsider, code), 201, "pending");
  const [disband, approve] = await Promise.all([
    changeGroup(group, "/disband", "DELETE", { baseRevision: 1 }),
    decideJoin(group, pending.id, "approve"),
  ]);
  if (disband.status === 200) {
    expectGroupStatus(approve, 404, "GROUP_NOT_FOUND");
  } else {
    expectGroupStatus(approve, 200);
    expectGroupStatus(disband, 409, "GROUP_STATE_CHANGED");
    expectGroupStatus(await changeGroup(group, "/disband", "DELETE", { baseRevision: 2 }), 200);
  }
  expectGroupStatus(await groupInfo(group, outsider), 404, "GROUP_NOT_FOUND");
  expectGroupStatus(await requestJoin(otherApplicant, code), 404, "GROUP_JOIN_CODE_INVALID");
  assert.equal((await query("SELECT count(*)::int AS total FROM chat_group_members WHERE group_id=? AND left_at IS NULL", [group.groupId]))[0].total, 0);
});
