import assert from "node:assert/strict";
import test from "node:test";
import { registerAppRoutes } from "../src/routes/app-routes.js";
import { registerSocialRoutes } from "../src/routes/social-routes.js";

test("cold-start bootstrap projects conversation history through the public message contract", async () => {
  const routes = new Map();
  const app = Object.fromEntries(
    ["get", "post", "patch", "delete"].map((method) => [
      method,
      (path, ...handlers) => routes.set(`${method} ${path}`, handlers.at(-1)),
    ]),
  );
  const stored = {
    id: "message-id",
    threadId: "thread-id",
    userId: "private-user-id",
    senderType: "agent",
    senderName: "妙管家",
    content: "好的。",
    historyRevision: 1,
    createdAt: "2026-10-14T00:00:00.000Z",
    metadata: {
      provider: "private-provider",
      tokenUsage: { total: 24 },
      taskId: "private-task-id",
      requestFingerprint: "private-fingerprint",
      butlerClarification: {
        inputMessageId: "private-input-id",
        contextRefs: [
          {
            kind: "station-album",
            id: "album-id",
            version: "hash",
            title: "旅行",
          },
        ],
        source: {
          currentPage: "second-floor.albums",
          module: "private-module",
        },
      },
    },
  };
  registerAppRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: (handler) => handler,
    getOnlineUserIds: () => [],
    sendPresenceChanged: () => undefined,
    getPublishedCatalog: async () => ({ products: [], entitlements: [], catalogRevision: "test-revision", catalogStatus: "ready" }),
    getBootstrap: async () => ({
      source: "postgresql",
      threads: [{ id: "thread-id", historyRevision: 1 }],
      messagesByThread: { "thread-id": [{ ...stored, id: "old-message-id", historyRevision: 0 }, stored] },
    }),
    chatMessageText: { translate: true, transcribe: false },
  });

  let payload;
  await routes.get("get /api/app/bootstrap")(
    { user: { id: "user-id" } },
    {
      json: (value) => {
        payload = value;
      },
    },
  );

  assert.equal(payload.data.messagesByThread["thread-id"].length, 1);
  const [message] = payload.data.messagesByThread["thread-id"];
  assert.deepEqual(payload.data.chatMessageText, { translate: true, transcribe: false });
  assert.equal(payload.data.chatTypingEnabled, true);
  assert.equal(payload.data.chatMergedForwardEnabled, true);
  assert.equal(payload.data.chatThreadManagementEnabled, true);
  assert.equal(payload.data.chatHistoryFiltersEnabled, true);
  assert.equal(payload.data.chatImageHistoryEnabled, true);
  assert.equal(payload.data.chatOriginalImageEnabled, true);
  assert.equal(payload.data.chatGroupManagementEnabled, true);
  assert.equal(message.id, stored.id);
  assert.equal(message.metadata.provider, undefined);
  assert.equal(message.metadata.tokenUsage, undefined);
  assert.equal(message.metadata.taskId, undefined);
  assert.equal(message.metadata.requestFingerprint, undefined);
  assert.deepEqual(message.metadata.butlerClarification, {
    contextRefs: [
      { kind: "station-album", id: "album-id", version: "hash", title: "旅行" },
    ],
    source: { currentPage: "second-floor.albums" },
  });
  assert.doesNotMatch(
    JSON.stringify(payload),
    /private-user-id|private-provider|private-task-id|private-input-id|private-module/,
  );
});

test("opening a friend conversation uses the same public message contract as history", async () => {
  const routes = new Map();
  const app = Object.fromEntries(
    ["get", "post", "patch", "delete"].map((method) => [
      method,
      (path, ...handlers) => routes.set(`${method} ${path}`, handlers.at(-1)),
    ]),
  );
  registerSocialRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: (handler) => handler,
    getOnlineUserIds: () => [],
    sendNotificationChanged: () => undefined,
    sendRelationshipsChanged: () => undefined,
    recordFriendThreadOpen: async () => undefined,
    openFriendThread: async () => ({
      thread: { id: "thread-id" },
      messages: [{
        id: "message-id", threadId: "thread-id", senderType: "user",
        senderName: "Friend", content: "Hello", userId: "private-owner",
        metadata: { senderUserId: "friend-id", source: "direct", requestFingerprint: "private-fingerprint" },
      }],
    }),
  });
  let payload;
  await routes.get("post /api/social/friends/:friendUserId/thread")(
    { user: { id: "user-id" }, params: { friendUserId: "friend-id" }, ip: "127.0.0.1", get: () => "" },
    { json: (value) => { payload = value; } },
  );
  assert.deepEqual(payload.data.thread, { id: "thread-id" });
  assert.deepEqual(payload.data.messages[0].metadata, { senderUserId: "friend-id" });
  assert.equal(payload.data.messages[0].content, "Hello");
  assert.doesNotMatch(JSON.stringify(payload), /private-owner|private-fingerprint|"source"/);
});

test("incremental app sync includes both updated threads and account-local deletions", async () => {
  const routes = new Map();
  const app = Object.fromEntries(
    ["get", "post", "patch", "delete"].map((method) => [
      method,
      (path, ...handlers) => routes.set(`${method} ${path}`, handlers.at(-1)),
    ]),
  );
  const registered = [{ key: "demo-agent", published: true, identity: { key: "demo-agent" } }];
  const snapshotReads = [];
  let observedUpdatedAfter;
  registerAppRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: (handler) => handler,
    getOnlineUserIds: () => [],
    sendPresenceChanged: () => undefined,
    resolveRegisteredAgents: async () => registered,
    getAgentContext: async () => ({ ownedAgents: [{ id: "demo-agent", enabled: true }] }),
    listUpdatedThreadIds: async (_userId, updatedAfter) => {
      observedUpdatedAfter = updatedAfter;
      return ["updated-thread"];
    },
    listUserThreads: async () => {
      snapshotReads.push("threads");
      return [
        { id: "updated-thread", title: "已更新" },
        { id: "old-thread", title: "旧线程", historyRevision: 1 },
      ];
    },
    listUserMessages: async () => {
      snapshotReads.push("messages");
      return {
        "updated-thread": [{ id: "message-1", threadId: "updated-thread", senderType: "agent", senderName: "演示", content: "已更新", metadata: {} }],
        "old-thread": [{ id: "message-2", threadId: "old-thread", senderType: "user", senderName: "演示", content: "旧消息", historyRevision: 0, metadata: {} }],
      };
    },
    listDeletedUserMessages: async () => ({ "old-thread": ["deleted-message"] }),
    listUserNotifications: async () => [],
    getUnreadNotices: async () => 0,
    getPublishedCatalog: async () => ({ products: [{ id: "product-1" }], entitlements: [], catalogRevision: "revision-1", catalogStatus: "ready" }),
    chatMessageText: { translate: false, transcribe: true },
  });

  assert.equal(routes.has("get /api/app/sync"), true);
  let payload;
  await routes.get("get /api/app/sync")(
    { user: { id: "user-id" }, query: { updatedAfter: "2026-10-29T00:00:00.000Z" } },
    { json: (value) => { payload = value; } },
  );
  assert.equal(observedUpdatedAfter, "2026-10-29T00:00:00.000Z");
  assert.deepEqual(snapshotReads, ["messages", "threads"]);
  assert.equal(payload.data.chatBatchDeleteEnabled, true);
  assert.equal(payload.data.chatTypingEnabled, true);
  assert.equal(payload.data.chatMergedForwardEnabled, true);
  assert.equal(payload.data.chatThreadManagementEnabled, true);
  assert.equal(payload.data.chatHistoryFiltersEnabled, true);
  assert.equal(payload.data.chatImageHistoryEnabled, true);
  assert.equal(payload.data.chatOriginalImageEnabled, true);
  assert.equal(payload.data.chatGroupManagementEnabled, true);
  assert.deepEqual(payload.data.deletedMessageIdsByThread, { "old-thread": ["deleted-message"] });
  assert.deepEqual(payload.data.chatMessageText, { translate: false, transcribe: true });
  assert.deepEqual(payload.data.threads.map((thread) => thread.id), ["updated-thread", "old-thread"]);
  assert.deepEqual(Object.keys(payload.data.messagesByThread), ["updated-thread", "old-thread"]);
  assert.deepEqual(payload.data.messagesByThread["old-thread"], []);
  assert.deepEqual(payload.data.agents.registered.map((agent) => agent.key), ["demo-agent"]);
  assert.equal(payload.data.products[0].id, "product-1");
});

test("paged chat sync projects requested threads at the latest history revision", async () => {
  const routes = new Map();
  const app = Object.fromEntries(["get", "post", "patch", "delete"].map(method => [
    method, (path, ...handlers) => routes.set(`${method} ${path}`, handlers.at(-1)),
  ]));
  const thread = { id: "thread-id", historyRevision: 2 };
  const current = { id: "current", threadId: thread.id, historyRevision: 2, senderType: "user", content: "Current" };
  const stale = { ...current, id: "stale", historyRevision: 1, content: "Before clear" };
  registerAppRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: handler => handler,
    getOnlineUserIds: () => [],
    sendPresenceChanged: () => undefined,
    readOrdinaryChatSyncPage: async (userId, cursor) => {
      assert.equal(userId, "user-id");
      assert.equal(cursor, "presented-cursor");
      return {
        threadIds: [thread.id], nextCursor: "next-cursor", hasMore: true,
        messagesByThread: { [thread.id]: [stale, current] },
        updatedMessagesByThread: { [thread.id]: [stale] },
        deletedMessageIdsByThread: { [thread.id]: ["deleted"] },
      };
    },
    listUserThreads: async (userId, onlineUserIds, threadIds) => {
      assert.equal(userId, "user-id");
      assert.deepEqual(onlineUserIds, []);
      assert.deepEqual(threadIds, [thread.id]);
      return [thread];
    },
  });
  let response;
  const res = {
    set(name, value) {
      assert.equal(name, "Cache-Control");
      assert.equal(value, "private, no-store");
      return res;
    },
    json(value) { response = value.data; },
  };
  await routes.get("get /api/app/chat-sync")(
    { user: { id: "user-id" }, query: { cursor: "presented-cursor" } }, res,
  );
  assert.equal(response.nextCursor, "next-cursor");
  assert.equal(response.hasMore, true);
  assert.deepEqual(response.threads, [thread]);
  assert.deepEqual(response.messagesByThread[thread.id].map(({ id }) => id), ["current"]);
  assert.deepEqual(response.updatedMessagesByThread[thread.id], []);
  assert.deepEqual(response.deletedMessageIdsByThread, { [thread.id]: ["deleted"] });
  assert.equal("threadIds" in response, false);
});
