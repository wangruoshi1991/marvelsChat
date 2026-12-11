import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { listChatHistory } from "../src/chat-message-history.js";
import { searchChatMessages } from "../src/chat-message-search.js";
import { openChatSyncCursor, readChatSyncPage } from "../src/chat-sync-repository.js";
import { closeDatabase, query } from "../src/db.js";
import { createGroupChat, sendGroupMessage } from "../src/group-chat-repository.js";
import { ensureFriendThreadForUser, getThreadStateForUser, listThreadsForUser, markThreadReadForUser } from "../src/message-repository.js";
import { searchPublicProfiles } from "../src/search-repository.js";
import { listBlockedUsers, setUserBlock } from "../src/social-block-repository.js";
import { createFriendRequest } from "../src/social-repository.js";
import { getPublicProfileByAiId } from "../src/station-profile-repository.js";

test("a block hides both profiles, resets both cursors, and filters shared group history and deliveries", {
  skip: process.env.RUN_SOCIAL_FRIEND_REQUEST_POSTGRES !== "1",
}, async t => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const ids = Array.from({ length: 3 }, () => randomUUID());
  const [ownerId, blockedId, unaffectedId] = ids;
  let groupId;
  t.after(async () => {
    if (groupId) await query("DELETE FROM chat_groups WHERE id = ?", [groupId]);
    await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [ids]);
    await closeDatabase();
  });
  const aiIds = ["Yv83Ax000006", "Yv83Ax000007", "Yv83Ax000008"];
  for (const [index, id] of ids.entries()) {
    await query("INSERT INTO users (id,email,password_hash,display_name,ai_id,ai_id_random) VALUES (?,?,'test',?,?,?)",
      [id, `${id}@social.example.invalid`, `Block Fixture ${index}`, String(934000000000 + index), aiIds[index]]);
    await query("INSERT INTO user_profiles (user_id,nickname,avatar_text) VALUES (?,?,'妙')", [id, `Block Fixture ${index}`]);
    await query("INSERT INTO profile_visibility (user_id,show_ai_id) VALUES (?,TRUE)", [id]);
    if (id !== ownerId) {
      await query(`INSERT INTO social_relationships (id,follower_user_id,followed_user_id,relation_type)
        VALUES (?,?,?,'friend'),(?,?,?,'friend')`,
      [randomUUID(), ownerId, id, randomUUID(), id, ownerId]);
    }
  }
  const { thread: direct } = await ensureFriendThreadForUser(ownerId, blockedId);
  const group = await createGroupChat({ userId: ownerId, title: "Block Fixture",
    memberUserIds: [blockedId, unaffectedId], idempotencyKey: randomUUID() });
  groupId = group.thread.groupId;
  const threads = await query("SELECT id,user_id FROM chat_threads WHERE group_id = ?", [groupId]);
  const threadByUser = new Map(threads.map(row => [row.user_id, row.id]));
  const send = (userId, content, metadata = {}) => sendGroupMessage({
    userId, threadId: threadByUser.get(userId), content, metadata,
    clientMessageId: randomUUID(), requestFingerprint: randomUUID(),
  });
  const before = await send(blockedId, "original blocked text");
  const unaffectedCopy = before.deliveries.find(delivery => delivery.userId === unaffectedId).message;
  await send(unaffectedId, "reply other members may read", {
    replyTo: { messageId: unaffectedCopy.id, senderName: "Blocked member", content: "original blocked text" },
  });

  const ownerCursor = await openChatSyncCursor(ownerId);
  const blockedCursor = await openChatSyncCursor(blockedId);
  const unrelatedCursor = await openChatSyncCursor(unaffectedId);
  assert.equal((await searchPublicProfiles({ viewerUserId: ownerId, queryText: aiIds[1] }))[0].user.id, blockedId);
  assert.deepEqual(await setUserBlock({ userId: ownerId, targetUserId: blockedId, active: true }), { changed: true });
  assert.deepEqual(await setUserBlock({ userId: ownerId, targetUserId: blockedId, active: true }), { changed: false });
  assert.deepEqual((await listBlockedUsers(ownerId)).items.map(item => item.id), [blockedId]);
  assert.deepEqual((await listBlockedUsers(blockedId)).items, []);
  assert.deepEqual(await searchPublicProfiles({ viewerUserId: ownerId, queryText: aiIds[1] }), []);
  assert.equal(await getPublicProfileByAiId({ viewerUserId: blockedId, aiId: aiIds[0] }), null);
  assert.ok(!(await listThreadsForUser(ownerId)).some(thread => thread.id === direct.id));
  await assert.rejects(ensureFriendThreadForUser(ownerId, blockedId), { status: 404 });
  await assert.rejects(createFriendRequest({ requesterUserId: blockedId, targetUserId: ownerId }), { status: 404 });
  await assert.rejects(readChatSyncPage(ownerId, ownerCursor), { status: 409, details: { code: "CHAT_SYNC_CURSOR_RESET" } });
  await assert.rejects(readChatSyncPage(blockedId, blockedCursor), { status: 409, details: { code: "CHAT_SYNC_CURSOR_RESET" } });
  await readChatSyncPage(unaffectedId, unrelatedCursor);

  const ownerThreadId = threadByUser.get(ownerId);
  const history = () => listChatHistory({ userId: ownerId, threadId: ownerThreadId, limit: 40 });
  const ownerHistory = await history();
  assert.deepEqual(ownerHistory.items.map(message => message.content), ["reply other members may read"]);
  assert.deepEqual(ownerHistory.items[0].metadata.replyTo, { unavailable: true });
  const ownerGroup = (await listThreadsForUser(ownerId)).find(thread => thread.id === ownerThreadId);
  assert.equal(ownerGroup.unreadCount, 1);
  assert.equal(ownerGroup.unreadSequence - ownerGroup.readSequence, 2);
  assert.equal((await getThreadStateForUser(ownerId, ownerThreadId)).blockedUnreadCount, 1);
  const read = await markThreadReadForUser(ownerId, ownerThreadId, 1, 0);
  assert.equal(read.state.blockedUnreadCount, undefined);
  assert.equal(read.state.unreadSequence - read.state.readSequence, 1);
  const search = await searchChatMessages({ userId: ownerId, threadId: ownerThreadId, q: "original blocked text", limit: 40 });
  assert.deepEqual(search.items, []);
  const blockedDelivery = await send(blockedId, "no delivery to blocker");
  assert.deepEqual(blockedDelivery.deliveries.map(delivery => delivery.userId), [unaffectedId]);
  const ownDelivery = await send(ownerId, "no delivery to blocked account");
  assert.deepEqual(ownDelivery.deliveries.map(delivery => delivery.userId), [unaffectedId]);

  const cursorDuringBlock = await openChatSyncCursor(ownerId);
  assert.deepEqual(await setUserBlock({ userId: ownerId, targetUserId: blockedId, active: false }), { changed: true });
  await assert.rejects(readChatSyncPage(ownerId, cursorDuringBlock), { status: 409 });
  assert.equal((await ensureFriendThreadForUser(ownerId, blockedId)).thread.id, direct.id);
  assert.ok((await history()).items.some(message => message.content === "original blocked text"));
  assert.ok(!(await history()).items.some(message => message.content === "no delivery to blocker"));
});
