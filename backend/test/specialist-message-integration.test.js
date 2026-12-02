import assert from "node:assert/strict";
import crypto from "node:crypto";
import test, { before, after, beforeEach } from "node:test";
import express from "express";
import { query, closeDatabase } from "../src/db.js";
import { authenticate, hashToken } from "../src/auth.js";
import { getAgent } from "../../agents/registry.js";
import { createSpecialistMessageService } from "../src/specialist-message-service.js";
import { runAgent } from "../src/agent-runtime.js";
import { config } from "../src/config.js";
import { createAgentWorkspaceService } from "../src/agent-workspace-service.js";
import { createAgentWorkspaceRunner } from "../src/agent-workspace-runner.js";
import { claimWorkspaceNode, recoverInterruptedWorkspaceNodes, reserveWorkspaceModelCall } from "../src/agent-workspace-repository.js";
import { HttpError } from "../src/http-error.js";
import { createWorkspaceCapabilityExecutor } from "../src/agent-workspace-capabilities.js";
import { submitAlbumMessageTask } from "../src/ai-message-task-service.js";
import { messageSchema } from "../src/schemas.js";
import { messageRequestFingerprint } from "../src/message-request.js";
import { registerMessageRoutes } from "../src/routes/message-routes.js";
import { registerAgentWorkspaceRoutes } from "../src/routes/agent-workspace-routes.js";
import { registerAlbumChangePreviewRoutes } from "../src/routes/album-change-preview-routes.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { projectMediaRetrievalSearchResponse } from "../../shared/media-retrieval-public-contract.js";

import { seedPublishedAgentConsent, cleanupPublishedAgentConsent } from "./helpers/agent-publishing-fixture.js";

const enabled = process.env.RUN_SPECIALIST_MESSAGE_INTEGRATION === "1";
const integration = (name, run) => test(name, { skip: !enabled && "Requires a migrated disposable loopback *_migration_test PostgreSQL database" }, run);
const albumModel = "fixture/album-multimodal";
const owners = [];
const publicationFixtures = [];
let server, origin, fixture, runtime, invocations, modelCalls;
const modelResult = decision => ({ reply: JSON.stringify(decision), provider: "isolated-specialist-test", latencyMs: 1,
  tokenUsage: { prompt: 2, completion: 3, total: 5 } });
const invokeRuntime = async options => { invocations++; return runtime(options); };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { resolve, promise }; };
const body = (content = "请把这些文字整理成摘要：开会后完成报告。") => ({ content, clientMessageId: crypto.randomUUID() });
const code = response => response.error?.details?.code;

before(async () => {
  if (!enabled) return;
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.match(decodeURIComponent(url.pathname), /_migration_test$/);
  assert.match((await query("SELECT current_database() AS name"))[0].name, /_migration_test$/);
  const app = express(); app.use(express.json());
  const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  registerMessageRoutes(app, { authenticate, asyncHandler,
    getOnlineUserIds: () => [], sendRealtimeToUser() {}, runAgentRuntime: invokeRuntime });
  registerAgentWorkspaceRoutes(app, { authenticate, asyncHandler });
  registerAlbumChangePreviewRoutes(app, { authenticate, asyncHandler });
  app.use(createRequestErrorHandler({ production: true, logger: { error() {} } }));
  await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (!enabled) return;
  await new Promise(resolve => server.close(resolve));
  await cleanupPublishedAgentConsent({ userIds: owners });
  await query("DELETE FROM agent_runs WHERE agent_id='media-retrieval' AND user_id=ANY(?::text[])", [owners]);
  await query("DELETE FROM users WHERE id = ANY(?::text[])", [owners]);
  for (const publication of publicationFixtures.reverse()) await publication.cleanup();
  await closeDatabase();
});
async function makeOwner(agentId = "file-preprocessor") {
  const userId = crypto.randomUUID(), token = crypto.randomBytes(32).toString("hex"), threadId = crypto.randomUUID();
  owners.push(userId);
  const agent = await getAgent(agentId);
  await query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES (?,?,'test-only',?,?)",
    [userId, `${userId}@example.invalid`, `Specialist ${userId}`, String(crypto.randomInt(100000000000, 999999999999))]);
  await query("INSERT INTO user_profiles(user_id,nickname,avatar_text) VALUES (?,'private-profile-not-model','Q')", [userId]);
  await query("INSERT INTO user_agents(user_id,agent_id,enabled,granted_scopes) VALUES (?,?,true,?::jsonb)", [userId, agentId, JSON.stringify(agent.permissions)]);
  await query("INSERT INTO chat_threads(id,user_id,title,agent_id,kind) VALUES (?,?,'Specialist fixture',?,'agent')", [threadId, userId, agentId]);
  await query("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,clock_timestamp()+INTERVAL '1 hour')", [crypto.randomUUID(), userId, hashToken(token)]);
  publicationFixtures.push(await seedPublishedAgentConsent({ userId, agentKeys: [agentId] }));
  return { userId, token, threadId, agent };
}
beforeEach(async () => {
  if (!enabled) return;
  fixture = await makeOwner(); invocations = 0; modelCalls = 0;
  runtime = async options => { assert.equal(options.mode, "dispatch"); await options.beforeModelCall(); modelCalls++;
    return modelResult({ type: "reply", reply: "可以讨论整理思路。" }); };
});
async function send(input, owner = fixture, threadId = owner.threadId, contract = "6",
  albumContract = owner.agent.key === "album-manager" ? "1" : null, albumChangesContract = null) {
  const response = await fetch(`${origin}/api/threads/${threadId}/messages`, { method: "POST", headers: {
    Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json", "X-Miaoxun-AI-Contract": "1", "X-Miaoxun-Chat-Content": "1",
    ...(contract === null ? {} : { "X-Miaoxun-Agent-Workspace": contract }),
    ...(albumContract === null ? {} : { "X-Miaoxun-Album-Chat": albumContract }),
    ...(albumChangesContract === null ? {} : { "X-Miaoxun-Album-Changes": albumChangesContract }),
  }, body: JSON.stringify(input) });
  return { status: response.status, ...await response.json() };
}
async function get(path, owner = fixture) {
  const response = await fetch(`${origin}${path}`, { headers: { Authorization: `Bearer ${owner.token}`,
    "X-Miaoxun-AI-Contract": "1", "X-Miaoxun-Agent-Workspace": "6", "X-Miaoxun-Workspace-Contributions": "4" } });
  return { status: response.status, cacheControl: response.headers.get("cache-control"), ...await response.json() };
}
const inputRows = () => query("SELECT * FROM chat_messages WHERE user_id=? AND sender_type='user' ORDER BY created_at,id", [fixture.userId]);
const workspaces = () => query("SELECT * FROM agent_workspaces WHERE user_id=? ORDER BY created_at,id", [fixture.userId]);

async function readAlbumChange(ref, owner, suffix = "", value, header = "1") {
  const response = await fetch(`${origin}/api/album-change-previews/${ref.id}${suffix}`, {
    method: value ? "POST" : "GET",
    headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json", "X-Miaoxun-Album-Changes": header },
    ...(value ? { body: JSON.stringify(value) } : {}),
  });
  return { status: response.status, cache: response.headers.get("cache-control"), ...await response.json() };
}

integration("album chat negotiates, previews and confirms one persistent rename via authenticated HTTP", async t => {
  fixture = await makeOwner("album-manager");
  const originalAvailability = config.albumChangesEnabled;
  config.albumChangesEnabled = true;
  t.after(() => { config.albumChangesEnabled = originalAvailability; });
  const albumId = crypto.randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title,description,visibility) VALUES (?,?,'Summer','Keep description','private')", [albumId, fixture.userId]);
  const album = async () => (await query("SELECT title,description,visibility FROM station_albums WHERE id=?", [albumId]))[0];
  const decision = { type: "album_rename_preview", albumTitle: "Summer", newTitle: "Road Trip" };
  runtime = async options => {
    await options.beforeModelCall(); modelCalls++;
    return modelResult(options.appContext.specialistDispatch.albumChangesEnabled
      ? decision : { type: "reply", reply: "Use the album editor." });
  };
  const post = (input, header) => send(input, fixture, fixture.threadId, "6", "1", header);
  const command = "Rename Summer to Road Trip";
  assert.equal((await post(body(command), "2")).status, 426);
  assert.equal(modelCalls, 0);
  const legacy = await post(body(command));
  assert.equal(legacy.data.messages.at(-1).metadata.albumChangePreview, undefined);
  const missingTitle = await post(body("Rename Summer"), "1");
  assert.equal(missingTitle.data.messages.at(-1).metadata.agentDispatch.kind, "clarify");
  const input = body(command);
  const issued = await post(input, "1");
  assert.equal(issued.status, 201, JSON.stringify(issued));
  const output = issued.data.messages.at(-1);
  const ref = output.metadata.albumChangePreview;
  assert.equal(ref.version, 1);
  assert.equal(output.metadata.agentDispatch.kind, "album_rename_preview");
  assert.deepEqual(Object.keys(ref).sort(), ["id", "version"]);
  assert.deepEqual((await post(input, "1")).data, issued.data);
  assert.equal(modelCalls, 3);
  assert.equal((await album()).title, "Summer");
  assert.equal((await workspaces()).length, 0);

  const ask = (...args) => readAlbumChange(ref, ...args);
  assert.equal((await ask(await makeOwner())).status, 404);
  assert.equal((await ask(fixture, "", undefined, "2")).status, 426);
  const pending = await ask(fixture);
  assert.equal(pending.status, 200, JSON.stringify(pending));
  assert.equal(pending.cache, "private, no-store");
  assert.equal(pending.data.outputMessageId, output.id);
  assert.deepEqual(pending.data.snapshot, { albumId, oldTitle: "Summer", newTitle: "Road Trip", visibility: "private" });
  const request = { revision: pending.data.revision, snapshotHash: pending.data.snapshotHash, idempotencyKey: crypto.randomUUID() };
  const receipts = await Promise.all([ask(fixture, "/confirm", request), ask(fixture, "/confirm", request)]);
  for (const receipt of receipts) {
    assert.equal(receipt.status, 200, JSON.stringify(receipt));
    assert.equal(receipt.data.status, "confirmed");
    assert.equal(receipt.data.snapshot, null);
    assert.deepEqual(receipt.data.result, { albumId });
  }
  assert.equal(modelCalls, 3);
  assert.deepEqual(await album(), { title: "Road Trip", description: "Keep description", visibility: "private" });
  const events = await query("SELECT event_type FROM usage_events WHERE user_id=? AND target_id=?", [fixture.userId, albumId]);
  assert.equal(events.length, 1);
});

integration("album chat resolves selected photos and literal changes before moving or adding tags", async t => {
  fixture = await makeOwner("album-manager");
  const originalAvailability = config.albumChangesEnabled;
  config.albumChangesEnabled = true;
  t.after(() => { config.albumChangesEnabled = originalAvailability; });
  const mediaId = crypto.randomUUID(), sourceId = crypto.randomUUID(), targetId = crypto.randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title,visibility) VALUES (?,?,'Original','private'),(?,?,'Destination','private')",
    [sourceId, fixture.userId, targetId, fixture.userId]);
  await query(`INSERT INTO station_media_assets(id,user_id,album_id,kind,mime_type,original_filename,status,storage_key,storage_provider,tags)
    VALUES(?,?,?,'image','image/jpeg','photo.jpg','uploaded','isolated/photo.jpg','local','["keep"]'::jsonb)`,
  [mediaId, fixture.userId, sourceId]);
  const read = async () => (await query(`SELECT album_id,tags,storage_key,content_revision_at::text AS revision
    FROM station_media_assets WHERE id=?`, [mediaId]))[0];
  const initial = await read();
  const photo = { kind: "station-photo", id: mediaId };
  const target = { kind: "station-album", id: targetId };
  let decision = { type: "album_move_photo_preview", targetAlbumTitle: "Destination" };
  runtime = async options => {
    assert.equal(options.appContext.specialistDispatch.albumChangesEnabled, true);
    await options.beforeModelCall(); modelCalls++;
    return modelResult(decision);
  };
  const sendChange = async (text, contextRefs) => {
    const result = await send({ ...body(text), contextRefs, agentContextReset: true }, fixture, fixture.threadId, "6", "1", "1");
    assert.equal(result.status, 201, JSON.stringify(result));
    return result.data.messages.at(-1).metadata;
  };
  const missingPhoto = await sendChange("Move to Destination", []);
  assert.deepEqual(missingPhoto.agentDispatch, { version: 1, kind: "clarify" });
  assert.equal(missingPhoto.albumChangePreview, undefined);
  const inventedTarget = await sendChange("Move it somewhere", [photo]);
  assert.equal(inventedTarget.agentDispatch.kind, "clarify");

  decision = { type: "album_move_photo_preview" };
  const move = await sendChange("Move this photo to the selected album", [photo, target]);
  assert.equal(move.agentDispatch.kind, decision.type);
  assert.deepEqual(Object.keys(move.albumChangePreview).sort(), ["id", "version"]);
  const confirm = async (ref, preview) => {
    const result = await readAlbumChange(ref, fixture, "/confirm", {
      revision: preview.revision, snapshotHash: preview.snapshotHash, idempotencyKey: crypto.randomUUID(),
    });
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.equal(result.data.status, "confirmed");
    return result.data.result;
  };
  const moving = await readAlbumChange(move.albumChangePreview, fixture);
  assert.equal(moving.status, 200, JSON.stringify(moving));
  assert.deepEqual(moving.data.snapshot, { mediaId, filename: "photo.jpg",
    sourceAlbum: { id: sourceId, title: "Original", visibility: "private" },
    targetAlbum: { id: targetId, title: "Destination", visibility: "private" } });
  assert.deepEqual(await read(), initial);
  assert.deepEqual(await confirm(move.albumChangePreview, moving.data), { mediaId, albumId: targetId });

  decision = { type: "album_append_tags_preview", tags: ["keep", "beach", "beach"] };
  const inventedTag = await sendChange("Keep what is there", [photo]);
  assert.equal(inventedTag.agentDispatch.kind, "clarify");
  const ambiguous = await sendChange("Add keep and beach", [photo, target]);
  assert.equal(ambiguous.agentDispatch.kind, "clarify");
  const appended = await sendChange("Add keep and beach", [photo]);
  assert.equal(appended.agentDispatch.kind, decision.type);
  const tagging = await readAlbumChange(appended.albumChangePreview, fixture);
  assert.equal(tagging.status, 200, JSON.stringify(tagging));
  assert.deepEqual(tagging.data.snapshot, { mediaId, filename: "photo.jpg", existingTags: ["keep"], addedTags: ["beach"], finalTags: ["keep", "beach"] });
  assert.deepEqual(await read(), { ...initial, album_id: targetId });
  assert.deepEqual(await confirm(appended.albumChangePreview, tagging.data), { mediaId });
  assert.deepEqual(await read(), { ...initial, album_id: targetId, tags: ["keep", "beach"] });
  assert.equal((await workspaces()).length, 0);
  assert.equal(modelCalls, 6);
});

integration("professional HTTP execution keeps its selected Agent and creates one direct workspace without a Butler grant", async () => {
  const input = body();
  runtime = async options => {
    assert.equal(options.agentId, "file-preprocessor"); assert.equal(options.mode, "dispatch"); assert.equal(options.tools, undefined);
    assert.deepEqual(options.messages, []); assert.equal(options.appContext.profile, undefined);
    assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: input.content }]);
    assert.deepEqual(options.appContext.specialistDispatch.capabilities.map(item => item.capability).sort(), ["file.summary", "text.summarize"]);
    await options.beforeModelCall(); modelCalls++; return modelResult({ type: "workspace", capability: "text.summarize" });
  };
  const result = await send({ ...input, clientContext: { profileSnapshot: { nickname: "forged-profile" }, enabledAgentIds: ["miaoxun-butler"] } });
  assert.equal(result.status, 201, JSON.stringify(result));
  const [workspace] = await workspaces(); assert.ok(workspace);
  assert.equal(workspace.goal, input.content);
  assert.deepEqual(result.data.messages.at(-1).metadata.agentDispatch, { version: 1, kind: "workspace" });
  assert.equal(result.data.messages.at(-1).metadata.agentWorkspace.id, workspace.id);
  const nodes = await query("SELECT agent_id,capability FROM agent_workspace_nodes WHERE workspace_id=?", [workspace.id]);
  assert.deepEqual(nodes, [{ agent_id: "file-preprocessor", capability: "text.summarize" }]);
  assert.equal((await query("SELECT id FROM ai_tasks WHERE user_id=?", [fixture.userId])).length, 0);
  const replay = await send(input); assert.equal(replay.status, 200); assert.deepEqual(replay.data.messages, result.data.messages);
  assert.equal(modelCalls, 1); assert.equal((await workspaces()).length, 1);
  assert.doesNotMatch(JSON.stringify(result.data.messages), /authorityCeiling|requestMessageIds|requestSnapshots|specialistMessage|forged-profile/);
});

integration("strict client contract, stable ID and mixed contexts reject before persistence", async () => {
  for (const contract of [null, "3", "4", "5"]) assert.equal((await send(body(), fixture, fixture.threadId, contract)).status, 426);
  assert.equal((await send({ content: "Missing stable key" })).status, 400);
  assert.equal((await send({ ...body(), butlerContextReset: false })).status, 400);
  assert.equal((await send({ ...body(), agentContextReset: false, butlerContextReset: true })).status, 400);
  const outsider = await makeOwner(); assert.equal((await send(body(), outsider, fixture.threadId)).status, 404);
  assert.equal((await inputRows()).length, 0); assert.equal(invocations, 0);
});

integration("specialist Agent threads reject attachment IDs before persistence or model dispatch", async () => {
  const input = { ...body("Please summarize the attached file"), attachmentIds: [crypto.randomUUID()] };
  const response = await send(input);
  assert.equal(response.status, 400, JSON.stringify(response));
  assert.equal(code(response), "AGENT_ATTACHMENT_REFERENCE_REQUIRED");
  assert.equal((await inputRows()).length, 0);
  assert.equal(invocations, 0);
  assert.equal(modelCalls, 0);
});

integration("ordinary reply preserves literal JSON and is marked as new dispatch content", async () => {
  const literal = JSON.stringify({ language: "zh", theme: "clean", title: "Raw example", summary: "Exact text", sections: [{ body: "Literal" }] });
  runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult({ type: "reply", reply: literal }); };
  const result = await send(body("解释这段 JSON")); assert.equal(result.status, 201);
  assert.equal(result.data.messages.at(-1).content, literal);
  assert.deepEqual(result.data.messages.at(-1).metadata.agentDispatch, { version: 1, kind: "reply" });
  assert.equal((await workspaces()).length, 0);
});

integration("only successful explicit clarification user turns enter a task; private chat and assistant replies stay private", async () => {
  const privateMessage = body("private-earlier-conversation"); await send(privateMessage);
  const first = body("请整理这次明确提供的文字");
  runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult({ type: "clarify", question: "private-assistant-invented-request 请补充原文。" }); };
  const clarification = await send(first); assert.equal(clarification.status, 201);
  assert.deepEqual(clarification.data.messages.at(-1).metadata.agentClarification, { contextRefs: [], source: { currentPage: "messages.agent" }, agentVersion: fixture.agent.version });
  const second = body("这次原文：会议决定完成报告。");
  runtime = async options => {
    assert.match(JSON.stringify(options.messages), /private-earlier-conversation/);
    assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: first.content }, { content: second.content }]);
    await options.beforeModelCall(); modelCalls++; return modelResult({ type: "workspace", capability: "text.summarize" });
  };
  assert.equal((await send(second)).status, 201);
  const [workspace] = await workspaces(); assert.equal(workspace.goal, `${first.content}\n\n${second.content}`);
  assert.doesNotMatch(JSON.stringify(workspace), /private-earlier-conversation|private-assistant-invented-request/);
});

integration("ordinary reply and an explicit reset each end a pending clarification chain", async () => {
  for (const reset of [false, true]) {
    runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "clarify", question: "请补充原文" }); };
    await send(body("Old pending request"));
    if (!reset) {
      runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "reply", reply: "这只是咨询。" }); };
      await send(body("只聊一下，不执行"));
    }
    const next = { ...body("Entirely new request"), ...(reset ? { agentContextReset: true } : {}) };
    runtime = async options => {
      assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: next.content }]);
      assert.equal(options.appContext.specialistDispatch.contextReset, reset);
      if (reset) assert.deepEqual(options.messages, []);
      await options.beforeModelCall(); return modelResult({ type: "reply", reply: "新需求已讨论" });
    };
    assert.equal((await send(next)).status, 201);
  }
});

for (const remove of ["deleted_at=clock_timestamp()", "recalled_at=clock_timestamp(),content=''"]) integration(`an explicit reset excludes old history even when its input has ${remove.split("=")[0]}`, async () => {
  runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "clarify", question: "Old clarification question" }); };
  assert.equal((await send(body("Old private story"))).status, 201);
  runtime = async options => { assert.deepEqual(options.messages, []); await options.beforeModelCall();
    return modelResult({ type: "reply", reply: "New request reply" }); };
  const reset = await send({ ...body("New independent request"), agentContextReset: true });
  assert.equal(reset.status, 201);
  await query(`UPDATE chat_messages SET ${remove} WHERE id=?`, [reset.data.messages[0].id]);
  runtime = async options => {
    assert.deepEqual(options.messages, [{ senderType: "agent", content: "New request reply" }]);
    assert.doesNotMatch(JSON.stringify(options), /Old private story|Old clarification question/);
    await options.beforeModelCall(); return modelResult({ type: "reply", reply: "Continuing new request" });
  };
  assert.equal((await send(body("Continue new request"))).status, 201);
});

integration("a reset history boundary keeps PostgreSQL microseconds when earlier messages share its millisecond", async () => {
  runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "clarify", question: "Old submillisecond question" }); };
  const old = await send(body("Old submillisecond story")); assert.equal(old.status, 201);
  runtime = async options => { assert.deepEqual(options.messages, []); await options.beforeModelCall();
    return modelResult({ type: "reply", reply: "New submillisecond reply" }); };
  const reset = await send({ ...body("New submillisecond request"), agentContextReset: true });
  assert.equal(reset.status, 201);
  for (const [message, timestamp] of [
    [old.data.messages[0], "2026-11-13T01:00:00.123100Z"], [old.data.messages[1], "2026-11-13T01:00:00.123200Z"],
    [reset.data.messages[0], "2026-11-13T01:00:00.123900Z"], [reset.data.messages[1], "2026-11-13T01:00:00.124000Z"],
  ]) await query("UPDATE chat_messages SET created_at=?::timestamptz WHERE id=?", [timestamp, message.id]);
  let providerHistory;
  runtime = async options => {
    providerHistory = options.messages;
    await options.beforeModelCall(); return modelResult({ type: "reply", reply: "Continue after precise boundary" });
  };
  const continued = await send(body("Continue new request"));
  assert.deepEqual(providerHistory, [{ senderType: "user", content: "New submillisecond request" }, { senderType: "agent", content: "New submillisecond reply" }]);
  assert.doesNotMatch(JSON.stringify(providerHistory), /Old submillisecond story|Old submillisecond question/);
  assert.equal(continued.status, 201);
});

integration("concurrent same-key retries dispatch once and a different pending message cannot join its clarification chain", async () => {
  const started = deferred(), release = deferred(), input = body();
  runtime = async options => { await options.beforeModelCall(); modelCalls++; started.resolve(); await release.promise;
    return modelResult({ type: "workspace", capability: "text.summarize" }); };
  const first = send(input); await started.promise;
  for (const retry of [input, body("A concurrent different request")]) {
    const pending = await send(retry); assert.equal(pending.status, 409); assert.equal(code(pending), "SPECIALIST_MESSAGE_PENDING");
  }
  assert.equal((await inputRows()).length, 1); assert.equal(invocations, 1);
  release.resolve(); assert.equal((await first).status, 201);
  assert.equal((await send(input)).status, 200); assert.equal(modelCalls, 1); assert.equal((await workspaces()).length, 1);
  assert.equal((await send({ ...input, content: "Changed input" })).status, 409);
});

integration("unknown calls have durable failure receipts; late model output cannot create a workspace", async () => {
  let timestamp = Date.now(); const started = deferred(), release = deferred(), input = body();
  runtime = async options => { await options.beforeModelCall(); modelCalls++; started.resolve(); await release.promise;
    return modelResult({ type: "workspace", capability: "text.summarize" }); };
  const service = createSpecialistMessageService({ runAgentRuntime: invokeRuntime, now: () => timestamp, processingTimeoutMs: 1000 });
  const args = { userId: fixture.userId, threadId: fixture.threadId, body: input };
  const first = service(args); const rejected = assert.rejects(first, error => error.details.code === "SPECIALIST_MESSAGE_INTERRUPTED");
  await started.promise; timestamp += 10000;
  await assert.rejects(service(args), error => error.details.code === "SPECIALIST_MESSAGE_INTERRUPTED");
  release.resolve(); await rejected;
  await assert.rejects(service(args), error => error.details.code === "SPECIALIST_MESSAGE_INTERRUPTED");
  // The HTTP path must use the same receipt, not generic stale-message repair.
  assert.equal(code(await send(input)), "SPECIALIST_MESSAGE_INTERRUPTED");
  assert.equal((await workspaces()).length, 0); assert.equal(modelCalls, 1); assert.equal(invocations, 1);
  assert.deepEqual(await query("SELECT status,error_message FROM agent_runs WHERE user_id=?", [fixture.userId]),
    [{ status: "error", error_message: "SPECIALIST_MESSAGE_INTERRUPTED" }]);
});

for (const stage of ["before", "after"]) integration(`a revoked specialist grant ${stage} the model gate prevents task creation and is rechecked on replay`, async () => {
  const input = body(); runtime = async options => {
    if (stage === "before") await query("UPDATE user_agents SET enabled=false WHERE user_id=?", [fixture.userId]);
    await options.beforeModelCall(); modelCalls++;
    if (stage === "after") await query("UPDATE user_agents SET enabled=false WHERE user_id=?", [fixture.userId]);
    return modelResult({ type: "workspace", capability: "text.summarize" });
  };
  assert.equal((await send(input)).status, 403); assert.equal((await workspaces()).length, 0);
  assert.equal(modelCalls, stage === "before" ? 0 : 1);
  assert.equal((await send(input)).status, 403); assert.equal(invocations, 1);
});

for (const stage of ["submission", "before", "after"]) integration(`a missing exact product entitlement at ${stage} blocks an enabled projection`, async () => {
  const revoke = () => query("UPDATE user_entitlements SET status='disabled' WHERE user_id=?", [fixture.userId]);
  if (stage === "submission") await revoke();
  runtime = async options => {
    if (stage === "before") await revoke();
    await options.beforeModelCall(); modelCalls++;
    if (stage === "after") await revoke();
    return modelResult({ type: "workspace", capability: "text.summarize" });
  };
  const response = await send(body());
  assert.equal(response.status, 403, JSON.stringify(response));
  assert.equal(code(response), "AGENT_PRODUCT_ENTITLEMENT_REQUIRED");
  assert.equal((await workspaces()).length, 0);
  assert.equal(modelCalls, stage === "after" ? 1 : 0);
  assert.equal(invocations, stage === "submission" ? 0 : 1);
  const [projection] = await query("SELECT enabled FROM user_agents WHERE user_id=? AND agent_id=?", [fixture.userId, fixture.agent.key]);
  assert.equal(projection.enabled, true, "A stale enabled projection cannot authorize execution");
});

integration("changing a prior clarification user turn blocks execution instead of silently rebasing its text", async () => {
  runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "clarify", question: "请补充格式" }); };
  const first = await send(body());
  await query("UPDATE chat_messages SET content='Tampered private text' WHERE id=?", [first.data.messages[0].id]);
  const result = await send(body("用列表")); assert.equal(result.status, 409); assert.equal(code(result), "SPECIALIST_CONTEXT_CHANGED");
  assert.equal((await inputRows()).length, 1); assert.equal(invocations, 1);
});

for (const stage of ["before", "after"]) integration(`a selected source recalled ${stage} the model gate blocks new work and cached replay`, async () => {
  const sourceId = crypto.randomUUID();
  await query("INSERT INTO chat_messages(id,user_id,thread_id,sender_type,sender_name,content) VALUES (?,?,?,'user','Fixture','Selected private source')",
    [sourceId, fixture.userId, fixture.threadId]);
  const input = { ...body(), contextRefs: [{ kind: "chat-message", id: sourceId }] };
  const revoke = () => query("UPDATE chat_messages SET recalled_at=clock_timestamp(),content='' WHERE id=?", [sourceId]);
  runtime = async options => {
    if (stage === "before") await revoke();
    await options.beforeModelCall(); modelCalls++;
    if (stage === "after") await revoke();
    return modelResult({ type: "workspace", capability: "text.summarize" });
  };
  assert.ok([404, 409].includes((await send(input)).status)); assert.equal((await workspaces()).length, 0);
  assert.equal(modelCalls, stage === "before" ? 0 : 1); assert.ok([404, 409].includes((await send(input)).status)); assert.equal(invocations, 1);
});

integration("Agent version changes cannot replay old receipts or silently retain an old clarification chain", async t => {
  const agent = await getAgent("file-preprocessor"), version = agent.version;
  t.after(() => { agent.version = version; });
  runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult({ type: "clarify", question: "请补充原文" }); };
  const input = body(); assert.equal((await send(input)).status, 201);
  agent.version = "99.0.0";
  assert.equal(code(await send(input)), "AGENT_PRODUCT_ENTITLEMENT_REQUIRED");
  assert.equal(code(await send(body("补充后的内容"))), "AGENT_PRODUCT_ENTITLEMENT_REQUIRED");
  assert.equal((await inputRows()).length, 1); assert.equal(invocations, 1);
  runtime = async options => { assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: "新的完整需求" }]);
    await options.beforeModelCall(); return modelResult({ type: "reply", reply: "重新讨论" }); };
  assert.equal(code(await send({ ...body("新的完整需求"), agentContextReset: true })), "AGENT_PRODUCT_ENTITLEMENT_REQUIRED");
  assert.equal(invocations, 1, "Resetting conversation context cannot grant consent to a new runtime version");
});

for (const changed of ["version", "capabilities", "product-consent"]) integration(`current exact consent starts a new request after ${changed} changed since the old clarification`, async () => {
  fixture = await makeOwner("comic-diary");
  const sourceId = crypto.randomUUID();
  await query("INSERT INTO station_diary_entries(id,user_id,title,body) VALUES (?,?,'Old selected diary','Old selected source')", [sourceId, fixture.userId]);
  runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult({ type: "clarify", question: "请补充故事结局" }); };
  const firstInput = { ...body("Old pending comic request"), contextRefs: [{ kind: "station-diary", id: sourceId }], clientContext: { currentPage: "old.selected.source" } };
  const first = await send(firstInput); assert.equal(first.status, 201, JSON.stringify(first));
  const [oldInput] = await query("SELECT metadata FROM chat_messages WHERE id=?", [first.data.messages[0].id]);
  const metadata = oldInput.metadata;
  if (changed === "version") metadata.specialistMessage.agentVersion = "0.1.5";
  if (changed === "capabilities") metadata.specialistMessage.authorityCeiling[0].description = "Previous declaration";
  if (changed === "product-consent") metadata.specialistMessage.contentAuthority.contractHash = "0".repeat(64);
  await query("UPDATE chat_messages SET metadata=?::jsonb WHERE id=?", [JSON.stringify(metadata), first.data.messages[0].id]);
  await query("UPDATE station_diary_entries SET deleted_at=clock_timestamp() WHERE id=?", [sourceId]);
  const next = body("New complete comic request");
  runtime = async options => {
    assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: next.content }]);
    assert.deepEqual(options.appContext.resolvedReferences, []);
    assert.equal(options.appContext.specialistDispatch.pendingContextMissing, false);
    assert.equal(options.appContext.specialistDispatch.contextReset, true);
    assert.deepEqual(options.messages, []);
    const plan = await fixture.agent.dispatch(options);
    assert.deepEqual(plan.history, []);
    assert.doesNotMatch(JSON.stringify(plan), /Old pending comic request|请补充故事结局|Old selected source/);
    await options.beforeModelCall(); modelCalls++; return modelResult({ type: "reply", reply: "按本次新需求讨论" });
  };
  const result = await send(next); assert.equal(result.status, 201, JSON.stringify(result));
  assert.deepEqual(result.data.messages.at(-1).metadata.agentDispatch, { version: 1, kind: "reply", contextResetReason: "agent_updated" });
  const [saved] = await query("SELECT metadata FROM chat_messages WHERE id=?", [result.data.messages[0].id]);
  assert.deepEqual(saved.metadata.specialistMessage.requestMessageIds, [result.data.messages[0].id]);
  assert.deepEqual(saved.metadata.specialistMessage.pendingContextRefs, []);
  assert.deepEqual(saved.metadata.specialistMessage.history, []);
  assert.deepEqual(saved.metadata.specialistMessage.source, { currentPage: "messages.agent" });
  const retried = await send(firstInput);
  assert.equal(retried.status, 409, JSON.stringify(retried));
  assert.equal(code(retried), changed === "product-consent" ? "CHAT_CONTENT_AUTHORITY_CHANGED" : "AI_AGENT_VERSION_CHANGED");
  assert.equal(modelCalls, 2); assert.equal(invocations, 2); assert.equal((await workspaces()).length, 0);
  runtime = async options => {
    assert.deepEqual(options.messages, [{ senderType: "user", content: next.content }, { senderType: "agent", content: "按本次新需求讨论" }]);
    assert.doesNotMatch(JSON.stringify(options), /Old pending comic request|请补充故事结局|Old selected source/);
    await options.beforeModelCall(); modelCalls++; return modelResult({ type: "reply", reply: "继续新需求" });
  };
  assert.equal((await send(body("Continue current request"))).status, 201);
  assert.equal(modelCalls, 3); assert.equal(invocations, 3);
});

integration("missing selected albums force clarification; an explicit reset removes the old selection and user chain", async () => {
  fixture = await makeOwner("album-manager");
  const albumId = crypto.randomUUID();
  await query("INSERT INTO station_albums(id,user_id,title) VALUES (?,?,'Only selected album')", [albumId, fixture.userId]);
  runtime = async options => { await options.beforeModelCall(); return modelResult({ type: "clarify", question: "要找哪种照片？" }); };
  const first = await send({ ...body("在选中相册找照片"), contextRefs: [{ kind: "station-album", id: albumId }] });
  assert.equal(first.status, 201);
  runtime = async options => { assert.equal(options.appContext.specialistDispatch.pendingContextMissing, true);
    await options.beforeModelCall(); return modelResult({ type: "workspace", capability: "media.select" }); };
  const missing = await send(body("旅行照片")); assert.equal(missing.status, 201);
  assert.equal(missing.data.messages.at(-1).metadata.agentDispatch.kind, "clarify");
  assert.equal(missing.data.messages.at(-1).metadata.agentClarification.contextRefs[0].id, albumId);
  assert.equal((await workspaces()).length, 0);
  runtime = async options => { assert.equal(options.appContext.specialistDispatch.pendingContextMissing, false);
    assert.equal(options.appContext.specialistDispatch.contextReset, true);
    assert.deepEqual(options.appContext.specialistDispatch.requestMessages, [{ content: "重新讨论相册的功能" }]);
    await options.beforeModelCall(); return modelResult({ type: "reply", reply: "可以讨论" }); };
  assert.equal((await send({ ...body("重新讨论相册的功能"), agentContextReset: true })).status, 201);
});

integration("invalid classifier responses and foreign capabilities have durable errors and never run another Agent", async () => {
  for (const decision of [{ type: "workspace", capability: "site.compose" }, { type: "workspace", capability: "text.summarize", agentId: "miaoxun-butler" },
    { type: "workspace", capability: "text.summarize", goal: "Invented private context" }]) {
    const input = body(); runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult(decision); };
    const result = await send(input); assert.equal(code(result), "SPECIALIST_DISPATCH_INVALID");
    const count = invocations; assert.equal(code(await send(input)), "SPECIALIST_DISPATCH_INVALID"); assert.equal(invocations, count);
  }
  assert.equal((await workspaces()).length, 0);
});

integration("workspace and response commit together; an output failure cannot leave a task running behind an error", async () => {
  const input = body();
  runtime = async options => { await options.beforeModelCall(); modelCalls++; return modelResult({ type: "workspace", capability: "text.summarize" }); };
  await query(`CREATE FUNCTION test_specialist_reply_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.metadata->'agentWorkspace' IS NOT NULL THEN RAISE EXCEPTION 'isolated output failure'; END IF; RETURN NEW; END; $$`);
  await query("CREATE TRIGGER test_specialist_reply_failure BEFORE INSERT ON chat_messages FOR EACH ROW EXECUTE FUNCTION test_specialist_reply_failure()");
  try {
    const result = await send(input); assert.equal(result.status, 503); assert.equal(code(result), "SPECIALIST_MESSAGE_FAILED");
    assert.equal((await workspaces()).length, 0);
    assert.equal(code(await send(input)), "SPECIALIST_MESSAGE_FAILED"); assert.equal(modelCalls, 1);
  } finally {
    await query("DROP TRIGGER test_specialist_reply_failure ON chat_messages"); await query("DROP FUNCTION test_specialist_reply_failure()");
  }
});

integration("new album messages return a pending chat reply while a legacy ai_task key keeps its original target", async () => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const legacyBody = messageSchema.parse(body("Legacy search request"));
  const legacy = await submitAlbumMessageTask({ user: { id: fixture.userId, displayName: "Fixture" }, thread: { id: fixture.threadId, agentId: fixture.agent.key },
    body: legacyBody, requestFingerprint: messageRequestFingerprint(legacyBody), replyMetadata: {},
    agentAccess: { agent: fixture.agent, grantedScopes: fixture.agent.permissions } });
  runtime = async () => assert.fail("A legacy key must not dispatch another model");
  const old = await send(legacyBody, fixture, fixture.threadId, "4"); assert.equal(old.status, 200);
  assert.equal(old.data.task.id, legacy.task.id); assert.equal((await workspaces()).length, 0);
  runtime = async options => { assert.equal(options.agentId, "album-manager"); assert.equal(options.tools, undefined);
    await options.beforeModelCall(); modelCalls++; return modelResult({ type: "workspace", capability: "media.select" }); };
  const fresh = await send(body("Find this week's photos")); assert.equal(fresh.status, 201, JSON.stringify(fresh));
  assert.equal((await workspaces()).length, 1);
  const workspace = (await workspaces())[0];
  assert.equal(workspace.input.albumChatDelivery, true);
  const output = fresh.data.messages.at(-1);
  assert.deepEqual(output.metadata.albumAssistant, { outcome: "pending" });
  assert.equal(output.metadata.agentWorkspace, undefined);
  assert.deepEqual((await get("/api/agent-workspaces")).data, []);
  assert.equal((await get(`/api/agent-workspaces/${workspace.id}`)).status, 404);
  const contributions = await get("/api/agent-workspaces/contributions/album-manager");
  assert.equal(contributions.status, 200, JSON.stringify(contributions));
  assert.deepEqual(contributions.data, { contributions: [], hasMore: false, nextCursor: null });
  assert.deepEqual((await get(`/api/threads/${fixture.threadId}/messages`)).data.at(-1), output);
  assert.deepEqual((await query("SELECT id FROM ai_tasks WHERE user_id=?", [fixture.userId])).map(row => row.id), [legacy.task.id]);
  assert.equal(modelCalls, 1);
});

integration("album chat negotiates delivery and can pause only new inline requests", async t => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const previousAdmission = config.albumChatAdmissionEnabled;
  t.after(() => { config.albumChatAdmissionEnabled = previousAdmission; });
  runtime = async options => {
    await options.beforeModelCall();
    modelCalls++;
    return modelResult({ type: "workspace", capability: "media.select" });
  };
  const old = body("找照片，旧客户端");
  config.albumChatAdmissionEnabled = false;
  const legacy = await send(old, fixture, fixture.threadId, "6", null);
  assert.equal(legacy.status, 201, JSON.stringify(legacy));
  const publicWorkspace = legacy.data.messages.at(-1).metadata.agentWorkspace;
  assert.ok(publicWorkspace.id);
  assert.equal((await get(`/api/agent-workspaces/${publicWorkspace.id}`)).status, 200);
  const rejected = body("找照片，新客户端");
  const unsupported = await send(rejected, fixture, fixture.threadId, "6", "2");
  assert.equal(unsupported.status, 426);
  assert.equal(code(unsupported), "ALBUM_CHAT_CLIENT_UPDATE_REQUIRED");
  const paused = await send(rejected);
  assert.equal(paused.status, 503);
  assert.equal(code(paused), "ALBUM_CHAT_TEMPORARILY_UNAVAILABLE");
  assert.equal((await inputRows()).length, 1);
  assert.equal(modelCalls, 1);
  config.albumChatAdmissionEnabled = true;
  const accepted = await send(rejected);
  assert.equal(accepted.status, 201, JSON.stringify(accepted));
  assert.deepEqual(accepted.data.messages.at(-1).metadata.albumAssistant, { outcome: "pending" });
  config.albumChatAdmissionEnabled = false;
  assert.deepEqual((await send(old)).data, legacy.data);
  const replay = await send(rejected, fixture, fixture.threadId, "6", null);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.data, accepted.data);
  assert.equal(modelCalls, 2);
});

for (const scenario of ["scoped-found", "account-found", "scoped-empty", "scoped-unknown"]) integration(`album chat delivers ${scenario} in the original reply`, async t => {
  const scoped = scenario.startsWith("scoped");
  const outcome = scenario.split("-")[1];
  // Earlier HTTP scenarios intentionally leave tasks queued to prove the
  // dispatch boundary. Remove only those test owners' fixtures before using
  // the global worker claim for this end-to-end case.
  await query("DELETE FROM agent_workspace_submissions WHERE user_id = ANY(?::text[])", [owners]);
  await query("DELETE FROM agent_workspaces WHERE user_id = ANY(?::text[])", [owners]);
  fixture = await makeOwner("album-manager");
  const albumId = crypto.randomUUID(), photoId = crypto.randomUUID(), runId = crypto.randomUUID();
  const otherAlbumId = crypto.randomUUID();
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  await query("INSERT INTO station_albums(id,user_id,title) VALUES(?,?,'Scoped fixture'),(?,?,'Outside fixture')",
    [albumId, fixture.userId, otherAlbumId, fixture.userId]);
  await query("INSERT INTO station_media_assets(id,user_id,album_id,kind,mime_type,original_filename,status) VALUES(?,?,?,'image','image/jpeg','scene.jpg','uploaded')",
    [photoId, fixture.userId, scoped ? albumId : otherAlbumId]);
  const previousModel = config.newApi;
  config.newApi = { ...previousModel, baseUrl: "https://scoped-qa.invalid/v1", apiKey: "test-only", albumModel, timeoutMs: 1000 };
  t.after(() => { config.newApi = previousModel; });
  runtime = runAgent;

  const text = value => ({ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: value }] });
  const toolArgs = { query: "蓝天骑行", albumId, kind: "image", limit: 1 };
  const outputs = [
    [text('{"type":"workspace","capability":"media.select"}')],
    [{ type: "function_call", call_id: "call_scope", name: "search_media", arguments: JSON.stringify(toolArgs) }],
  ];
  const localFetch = globalThis.fetch;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const destination = new URL(url);
    if (destination.origin === origin) return localFetch(url, options);
    assert.equal(destination.href, "https://scoped-qa.invalid/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, albumModel);
    assert.equal(payload.store, false);
    assert.doesNotMatch(options.body, /Outside fixture|private-profile-not-model/);
    const output = outputs[requests.push(payload) - 1];
    assert.ok(output, "Unexpected model call or re-dispatch");
    return new Response(`data: ${JSON.stringify({ type: "response.completed", response: {
      status: "completed", model: payload.model, output, usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
    } })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  });
  let searches = 0;
  const executor = createWorkspaceCapabilityExecutor({ retrievalService: {
    getMediaRetrievalStatus: async () => ({ enabled: true, availability: { canStartRun: true },
      backfill: { indexedAssets: 1, totalAssets: 1, skippedAssets: 0 } }),
    searchMediaRetrieval: async args => {
      searches++;
      assert.equal(args.userId, fixture.userId);
      for (const [key, value] of Object.entries(toolArgs)) assert.equal(args[key], key === "albumId" && !scoped ? undefined : value);
      if (outcome === "unknown") {
        await args.beforeModelCall();
        throw new HttpError(504, "Retrieval model result unknown", { code: "WORKSPACE_MODEL_RESULT_UNKNOWN" });
      }
      const [profile] = await query("SELECT index_epoch FROM media_retrieval_profiles WHERE user_id=?", [fixture.userId]);
      await query("INSERT INTO agent_runs(id,user_id,agent_id,status,run_type,lifecycle_status) VALUES(?,?,'media-retrieval','success','media-search','succeeded')", [runId, fixture.userId]);
      const searchResponse = projectMediaRetrievalSearchResponse({ agentRunId: runId, lifecycleStatus: "succeeded", method: "chinese-clip-image-v1",
        results: outcome === "found" ? [{ mediaAssetId: photoId, kind: "image", matchedFrameTimestampMs: null }] : [] });
      await query(`INSERT INTO agent_run_events(id,agent_run_id,user_id,sequence,lifecycle_status,event_type,payload,delivery_key)
        VALUES(?,?,?,1,'succeeded','completed',?::jsonb,?)`, [crypto.randomUUID(), runId, fixture.userId,
        JSON.stringify({ searchResponse, indexEpoch: profile.index_epoch }), crypto.randomUUID()]);
      return searchResponse;
    },
  } });
  const workspaceService = createAgentWorkspaceService({ executeCapability: executor,
    run: () => assert.fail("Scoped album requests must skip the coordinator") });
  const input = scoped
    ? { ...body("请在所选相册找蓝天下骑车的照片。"), contextRefs: [{ kind: "station-album", id: albumId }] }
    : body("帮我找蓝天下骑车的照片。");
  const submitted = await send(input);
  assert.equal(submitted.status, 201, JSON.stringify(submitted));
  const pending = submitted.data.messages.at(-1);
  assert.deepEqual(pending.metadata.albumAssistant, { outcome: "pending" });
  assert.equal(pending.metadata.agentWorkspace, undefined);
  assert.equal(requests.length, 1);
  const [workspace] = await workspaces();
  assert.equal(workspace.execution_mode, "direct");
  assert.deepEqual(workspace.context_refs.map(ref => ref.id), scoped ? [albumId] : []);
  const runner = createAgentWorkspaceRunner({ execute: workspaceService.executeWorkspaceNode, logger: { error() {} } });
  assert.equal(await runner.runOnce(), true);
  assert.equal(await runner.runOnce(), false);
  const [finished] = await workspaces();
  const refreshed = await get(`/api/threads/${fixture.threadId}/messages`);
  assert.equal(refreshed.status, 200, JSON.stringify(refreshed));
  assert.equal(refreshed.cacheControl, "private, no-store");
  assert.equal(refreshed.data.length, 2);
  const reply = refreshed.data.at(-1);
  assert.equal(reply.id, pending.id);
  assert.equal(reply.createdAt, pending.createdAt);
  assert.equal(reply.metadata.agentWorkspace, undefined);
  assert.deepEqual(reply.metadata.albumAssistant, { outcome: outcome === "unknown" ? "error" : outcome });
  assert.doesNotMatch(JSON.stringify(reply), new RegExp(`${workspace.id}|${runId}|妙页|协作`));
  assert.equal(finished.usage.coordinatorTurns, 0);
  if (outcome === "found") {
    assert.equal(finished.status, "succeeded");
    assert.deepEqual(finished.result.artifact.assets.map(asset => asset.id), [photoId]);
    assert.match(reply.content, /找到了匹配/);
    const media = await get(`/api/threads/${fixture.threadId}/messages/${reply.id}/media-results`);
    assert.equal(media.status, 200, JSON.stringify(media));
    assert.equal(media.cacheControl, "private, no-store");
    assert.deepEqual(media.data.map(asset => asset.mediaAssetId), [photoId]);
  } else {
    assert.equal(finished.status, outcome === "empty" ? "failed" : "interrupted");
    assert.equal(finished.error.code, outcome === "empty" ? "WORKSPACE_MEDIA_NOT_FOUND" : "WORKSPACE_MODEL_RESULT_UNKNOWN");
    assert.equal(finished.result, null);
    assert.match(reply.content, outcome === "empty" ? /没有找到匹配/ : /结果无法确认/);
  }
  assert.equal(searches, 1);
  assert.equal(Object.hasOwn(requests[0], "text"), false);
  assert.equal(Object.hasOwn(requests[0], "tools"), false);
  assert.match(requests[0].instructions, /严格JSON对象/);
  if (scoped) assert.match(requests[0].input.at(-1).content, /Scoped fixture/);
  else assert.doesNotMatch(requests[0].input.at(-1).content, /Scoped fixture/);
  assert.match(requests[0].instructions, /未选中相册时直接在账号范围检索/);
  const search = requests[1].tools.find(tool => tool.name === "search_media");
  assert.equal(Object.hasOwn(search.parameters.properties, "albumId"), scoped);
  assert.equal(requests[1].tools.some(tool => tool.name === "list_albums"), scoped);
  const [node] = await query("SELECT model_calls, model_receipts FROM agent_workspace_nodes WHERE workspace_id=?", [workspace.id]);
  assert.equal(node.model_calls, outcome === "unknown" ? 2 : 1);
  assert.deepEqual(node.model_receipts.map(receipt => receipt.status), outcome === "unknown" ? ["received", "unknown"] : ["received"]);
  const [toolReceipt] = node.model_receipts;
  assert.equal(toolReceipt.provider, "agent-responses-stream");
  assert.equal(toolReceipt.model, albumModel);
  assert.equal(toolReceipt.servedModel, albumModel);
  const replay = await send(input);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.data.messages.at(-1), reply);
  assert.equal(requests.length, 2);
  if (outcome === "found") {
    await query("UPDATE media_retrieval_profiles SET index_state='disabled' WHERE user_id=?", [fixture.userId]);
    assert.equal((await get(`/api/threads/${fixture.threadId}/messages/${reply.id}/media-results`)).status, 403);
  }
});

for (const deleted of [false, true]) integration(`worker recovery ${deleted ? "never recreates a deleted" : "settles the original"} album reply`, async () => {
  await query("DELETE FROM agent_workspace_submissions WHERE user_id = ANY(?::text[])", [owners]);
  await query("DELETE FROM agent_workspaces WHERE user_id = ANY(?::text[])", [owners]);
  fixture = await makeOwner("album-manager");
  runtime = async options => {
    await options.beforeModelCall();
    return modelResult({ type: "workspace", capability: "media.select" });
  };
  const input = body("找蓝天白云的图片");
  const submitted = await send(input);
  assert.equal(submitted.status, 201, JSON.stringify(submitted));
  const pending = submitted.data.messages.at(-1);
  const messagesPath = `/api/threads/${fixture.threadId}/messages`;
  const claim = await claimWorkspaceNode();
  assert.equal(claim.workspace.userId, fixture.userId);
  await reserveWorkspaceModelCall({ nodeId: claim.node.id, claimToken: claim.node.claimToken });
  if (deleted) {
    const deletion = await fetch(`${origin}${messagesPath}/${pending.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${fixture.token}` } });
    assert.equal(deletion.status, 200);
  }
  await query("UPDATE agent_workspace_nodes SET lease_until=clock_timestamp()-INTERVAL '1 second' WHERE id=?", [claim.node.id]);
  assert.equal(await recoverInterruptedWorkspaceNodes(), 1);
  assert.equal(await claimWorkspaceNode(), null);
  const refreshed = await get(messagesPath);
  const recovered = refreshed.data.find(message => message.id === pending.id);
  if (deleted) {
    assert.equal(recovered, undefined);
    assert.equal((await get(`${messagesPath}/${pending.id}/media-results`)).status, 404);
  } else {
    assert.deepEqual(recovered.metadata.albumAssistant, { outcome: "error" });
    assert.match(recovered.content, /中断/);
  }
  const [node] = await query("SELECT model_receipts FROM agent_workspace_nodes WHERE id=?", [claim.node.id]);
  assert.deepEqual(node.model_receipts.map(receipt => receipt.status), ["unknown"]);
  assert.equal((await send(input)).status, 200);
  assert.equal(invocations, 1);
});

integration("a received but unusable album Responses dispatch persists usage without replay or delivery", async t => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const previousModel = config.newApi;
  config.newApi = { ...previousModel, baseUrl: "https://scoped-qa.invalid/v1", apiKey: "test-only", albumModel, timeoutMs: 1000 };
  t.after(() => { config.newApi = previousModel; });
  runtime = runAgent;
  const localFetch = globalThis.fetch;
  let providerCalls = 0;
  const logs = t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).origin === origin) return localFetch(url, options);
    assert.equal(url, "https://scoped-qa.invalid/v1/responses");
    providerCalls++;
    return new Response(`data: ${JSON.stringify({ type: "response.incomplete", response: {
      status: "incomplete", model: albumModel, usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
      error: { code: "unexposed-fixture-code", message: "unexposed fixture detail" },
      incomplete_details: { reason: "max_output_tokens" },
    } })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  });
  const input = body("查找蓝天照片");
  const failed = await send(input);
  assert.equal(failed.status, 503);
  assert.equal(code(failed), "SPECIALIST_MESSAGE_FAILED");
  assert.doesNotMatch(JSON.stringify(failed), /unexposed fixture detail/);
  assert.equal(code(await send(input)), "SPECIALIST_MESSAGE_FAILED");
  assert.equal(providerCalls, 1);
  assert.equal((await workspaces()).length, 0);
  assert.equal(logs.mock.calls.length, 1);
  assert.deepEqual(JSON.parse(logs.mock.calls[0].arguments[0]), {
    type: "album_specialist_dispatch_failed", stage: "model", cause: "responses_terminal_failure", upstreamStatus: null,
    terminal: { kind: "incomplete", status: "incomplete", providerCode: "other", incompleteReason: "max_output_tokens" },
    servedModelMatched: true, tokenUsagePresent: true,
  });
  const runs = await query("SELECT status,provider,token_total FROM agent_runs WHERE user_id=? AND agent_id='album-manager'", [fixture.userId]);
  assert.deepEqual(runs.map(r => [r.status, r.provider, Number(r.token_total)]), [["error", "agent-responses-stream", 6]]);
});

integration("album stream interruption captures phase and HTTP status without retry or task creation", async t => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const previousModel = config.newApi;
  config.newApi = { ...previousModel, baseUrl: "https://scoped-qa.invalid/v1", apiKey: "test-only", albumModel, timeoutMs: 1000 };
  t.after(() => { config.newApi = previousModel; });
  runtime = runAgent;
  const localFetch = globalThis.fetch;
  let providerCalls = 0;
  const logs = t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).origin === origin) return localFetch(url, options);
    assert.equal(url, "https://scoped-qa.invalid/v1/responses");
    providerCalls++;
    return new Response(new ReadableStream({
      start(controller) {
        const cause = Object.assign(new Error("unexposed private socket detail"), { code: "UND_ERR_SOCKET" });
        controller.error(new TypeError("terminated", { cause }));
      },
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
  });
  const input = body("查找蓝天照片");
  const failed = await send(input);
  assert.equal(failed.status, 503);
  assert.equal(code(failed), "SPECIALIST_MESSAGE_FAILED");
  assert.equal(failed.error.message, "Internal Server Error");
  assert.doesNotMatch(JSON.stringify(failed), /unexposed private socket detail|UND_ERR_SOCKET/);
  const replay = await send(input);
  assert.equal(replay.status, 503);
  assert.equal(code(replay), "SPECIALIST_MESSAGE_FAILED");
  assert.equal(replay.error.message, failed.error.message);
  assert.equal(providerCalls, 1);
  assert.equal((await workspaces()).length, 0);
  assert.equal(logs.mock.calls.length, 1);
  assert.deepEqual(JSON.parse(logs.mock.calls[0].arguments[0]), {
    type: "album_specialist_dispatch_failed", stage: "model", cause: "responses_transport_failed", upstreamStatus: 200,
    terminal: null, transport: { phase: "stream-read", code: "UND_ERR_SOCKET" },
    servedModelMatched: false, tokenUsagePresent: false,
  });
});

integration("album request timeout before response headers returns one safe failed receipt without redispatch", async t => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const previousModel = config.newApi;
  config.newApi = { ...previousModel, baseUrl: "https://scoped-qa.invalid/v1", apiKey: "test-only", albumModel, timeoutMs: 1000 };
  t.after(() => { config.newApi = previousModel; });
  runtime = runAgent;
  const localFetch = globalThis.fetch;
  let providerCalls = 0;
  const logs = t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).origin === origin) return localFetch(url, options);
    assert.equal(url, "https://scoped-qa.invalid/v1/responses");
    providerCalls++;
    const cause = Object.assign(new Error("unexposed private gateway detail"), { code: "ETIMEDOUT" });
    throw new TypeError("fetch failed", { cause });
  });

  const input = body("查找蓝天照片");
  const failed = await send(input);
  const replay = await send(input);
  const expectedMessage = "相册助手等待 AI 服务响应超时，未创建检索任务。原消息已保留，可刷新会话查看。";
  for (const result of [failed, replay]) {
    assert.equal(result.status, 503);
    assert.equal(result.error.message, expectedMessage);
    assert.deepEqual(result.error.details, { code: "ALBUM_MODEL_REQUEST_TIMEOUT" });
    assert.doesNotMatch(JSON.stringify(result), /unexposed private gateway detail|ETIMEDOUT/);
  }
  assert.equal(providerCalls, 1);
  const inputs = await inputRows();
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].client_message_id, input.clientMessageId);
  assert.equal(inputs[0].metadata.specialistMessage.state, "failed");
  assert.deepEqual(inputs[0].metadata.specialistMessage.failure, {
    status: 503, code: "ALBUM_MODEL_REQUEST_TIMEOUT", message: expectedMessage,
  });
  const runs = await query("SELECT input_message_id,status,error_message,token_total FROM agent_runs WHERE user_id=? AND agent_id='album-manager'", [fixture.userId]);
  assert.deepEqual(runs, [{
    input_message_id: inputs[0].id, status: "error", error_message: "ALBUM_MODEL_REQUEST_TIMEOUT", token_total: null,
  }]);
  assert.equal((await workspaces()).length, 0);
  assert.equal(logs.mock.calls.length, 1);
  assert.deepEqual(JSON.parse(logs.mock.calls[0].arguments[0]), {
    type: "album_specialist_dispatch_failed", stage: "model", cause: "responses_transport_failed", upstreamStatus: null,
    terminal: null, transport: { phase: "request", code: "ETIMEDOUT" },
    servedModelMatched: false, tokenUsagePresent: false,
  });
});

integration("a completed album Responses dispatch rejects extra decision fields without replay or a workspace", async t => {
  fixture = await makeOwner("album-manager");
  await query("INSERT INTO media_retrieval_profiles(user_id,index_state,consent_version,consent_granted_at) VALUES (?,'enabled','media-retrieval-consent-v1',clock_timestamp())", [fixture.userId]);
  const previousModel = config.newApi;
  config.newApi = { ...previousModel, baseUrl: "https://scoped-qa.invalid/v1", apiKey: "test-only", albumModel, timeoutMs: 1000 };
  t.after(() => { config.newApi = previousModel; });
  runtime = runAgent;

  const localFetch = globalThis.fetch;
  let providerCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).origin === origin) return localFetch(url, options);
    assert.equal(url, "https://scoped-qa.invalid/v1/responses");
    providerCalls++;
    const request = JSON.parse(options.body);
    assert.equal(Object.hasOwn(request, "text"), false);
    const reply = JSON.stringify({ type: "workspace", capability: "media.select", goal: "Invented model goal" });
    const output = [{ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: reply }] }];
    return new Response(`data: ${JSON.stringify({ type: "response.completed", response: {
      status: "completed", model: albumModel, output, usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
    } })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  });

  const input = body("查找蓝天照片");
  const failed = await send(input);
  assert.equal(failed.status, 502);
  assert.equal(code(failed), "SPECIALIST_DISPATCH_INVALID");
  const replay = await send(input);
  assert.equal(replay.status, 502);
  assert.equal(code(replay), "SPECIALIST_DISPATCH_INVALID");
  assert.equal(invocations, 1);
  assert.equal(providerCalls, 1);
  assert.equal((await workspaces()).length, 0);
});

integration("linked workspace discussion is dispatched before the new specialist classifier", async () => {
  const result = await send({ ...body(), workspaceContext: { id: crypto.randomUUID(), revision: 1, currentRound: 1 } });
  assert.equal(result.status, 404); assert.equal(code(result), "WORKSPACE_NOT_FOUND");
  assert.equal((await inputRows()).length, 0); assert.equal(invocations, 0);
});
