import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { aiClientContracts, aiContractHeader, agentWorkspaceContractHeader, albumChatContractHeader } from "../src/ai-client-contract.js";

export const albumAssistantE2EHeaders = Object.freeze({
  "X-Miaoxun-Retrieval-Contract": "2",
  [aiContractHeader]: String(aiClientContracts.aiTasks),
  [agentWorkspaceContractHeader]: String(aiClientContracts.agentWorkspaces),
  [albumChatContractHeader]: String(aiClientContracts.albumChat),
});

const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function assertSavedAlbumReply(reply, threadId) {
  assert.ok(reply && reply.senderType === "agent", "Expected the saved Agent reply");
  assert.match(reply.id, uuidPattern);
  assert.equal(reply.threadId, threadId);
  assert.ok(!reply.deletedAt && !reply.recalledAt, "The saved reply is no longer available");
  assert.ok(reply.content.trim(), "The saved Album AI reply must not be empty");
  assert.deepEqual(reply.metadata?.agentDispatch, { version: 1, kind: "workspace" },
    "A reply or clarification must not be treated as an executed search");
  assert.equal(reply.metadata?.agentWorkspace, undefined, "The search should stay in the conversation");
  const outcome = reply.metadata?.albumAssistant?.outcome;
  assert.ok(["pending", "found", "empty", "error"].includes(outcome), "Missing Album AI search outcome");
  assert.deepEqual(reply.metadata.albumAssistant, { outcome }, "Only the public search outcome should cross into chat");
  return outcome;
}

function albumDispatch(response, threadId) {
  assert.ok(Array.isArray(response.messages), "The professional message must return its saved messages");
  const inputs = response.messages.filter(message => message.senderType === "user");
  const replies = response.messages.filter(message => message.senderType === "agent");
  assert.equal(inputs.length, 1, "The response must identify the exact user input");
  assert.equal(replies.length, 1, "The response must contain one saved Agent reply");
  const input = inputs[0], reply = replies[0];
  assert.match(input.id, uuidPattern);
  assert.equal(input.threadId, threadId);
  assert.ok(!input.deletedAt && !input.recalledAt, "The saved search input is no longer available");
  return { input, reply, outcome: assertSavedAlbumReply(reply, threadId) };
}

function assertAlbumSearchResults(results) {
  assert.ok(Array.isArray(results) && results.length > 0, "A found reply must open real media");
  assert.equal(new Set(results.map(result => result.mediaAssetId)).size, results.length);
  for (const result of results) {
    assert.deepEqual(Object.keys(result).sort(),
      ["kind", "matchReasons", "matchedFrameTimestampMs", "mediaAssetId", "scoreBucket", "summary"]);
    assert.match(result.mediaAssetId, uuidPattern);
    assert.ok(["image", "video"].includes(result.kind));
    assert.ok(result.kind === "image" ? result.matchedFrameTimestampMs === null
      : Number.isSafeInteger(result.matchedFrameTimestampMs) && result.matchedFrameTimestampMs >= 0);
    assert.ok(typeof result.summary === "string" && Array.isArray(result.matchReasons));
    assert.ok(["high", "medium", "low"].includes(result.scoreBucket));
  }
}

// Poll only the existing saved message. A failed or unknown search stops
// without sending another request, and an empty reply must never deliver media.
export async function sendAlbumMessageAndWait({ api, token, threadId, content,
  clientMessageId = crypto.randomUUID(), timeoutMs = 20 * 60 * 1000, pollMs = 2000,
  expectedOutcome = "found", pause = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now }) {
  assert.ok(["found", "empty"].includes(expectedOutcome), "Unknown expected album outcome");
  const route = `/api/threads/${threadId}/messages`;
  const body = { content, clientMessageId };
  const accepted = await api(route, { token, method: "POST", expected: 201, body });
  const dispatched = albumDispatch(accepted, threadId);
  assert.equal(dispatched.input.clientMessageId, clientMessageId);
  assert.equal(dispatched.input.content, content);
  const deadline = now() + timeoutMs;
  let { reply, outcome } = dispatched;
  while (outcome === "pending") {
    assert.ok(now() < deadline, "The Album AI reply did not finish before the QA deadline");
    const messages = await api(route, { token });
    assert.ok(Array.isArray(messages), "Expected the authenticated conversation history");
    const updated = messages.find(message => message.id === reply.id);
    if (updated) {
      outcome = assertSavedAlbumReply(updated, threadId);
      reply = updated;
    }
    if (outcome === "pending") await pause(Math.max(0, Math.min(pollMs, deadline - now())));
  }
  assert.equal(outcome, expectedOutcome, `Unexpected Album AI search outcome: ${outcome}`);
  const resultsRoute = `${route}/${reply.id}/media-results`;
  const results = await api(resultsRoute, { token });
  if (outcome === "found") assertAlbumSearchResults(results);
  else assert.deepEqual(results, [], "An empty search must not deliver media");
  const replay = await api(route, { token, method: "POST", expected: 200, body });
  const repeated = albumDispatch(replay, threadId);
  assert.deepEqual(repeated.input, dispatched.input);
  assert.deepEqual(repeated.reply, reply, "Replay must return the terminal reply with the original message ID");
  return { ...replay, reply, outcome, results, resultsRoute };
}

async function main() {
  const { values } = parseArgs({ options: {
    base: { type: "string" }, bicycle: { type: "string" }, car: { type: "string" }, "allow-paid": { type: "boolean" }, cleanup: { type: "string" },
  } });
  assert.ok(values["allow-paid"], "--allow-paid is required");
  const base = String(values.base || "");
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/, "Only an isolated loopback QA API is supported");
  const password = "Album-QA-only-2026!";
  const ownerName = `相册对话验收${crypto.randomBytes(3).toString("hex")}`;
  const accounts = [];
  const report = { type: "isolated-database-real-model-public-media-e2e", passed: [] };
  async function api(route, { token, method = "GET", body, expected = 200, key } = {}) {
    const response = await fetch(base + route, { method, headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "Idempotency-Key": key } : {}), ...albumAssistantE2EHeaders,
    }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(300000) });
    const data = await response.json();
    assert.equal(response.status, expected, `${method} ${route.replace(/[a-f0-9-]{36}/g, "<id>")} status ${response.status} code ${data.error?.code || "none"}`);
    return data.data ?? data;
  }
  async function register(name) {
    const account = await api("/api/auth/register", { method: "POST", expected: 201,
      body: { contactType: "email", email: `${crypto.randomUUID()}@example.invalid`, displayName: name, password } });
    accounts.push(account);
    return account;
  }
  async function upload(account, bytes, kind, mimeType) {
    const token = account.session.token;
    const asset = await api("/api/station/media-assets", { token, method: "POST", expected: 201,
      body: { kind, originalFilename: kind === "video" ? "公开素材短片.mp4" : "公开素材.jpg", mimeType, byteSize: bytes.length } });
    const { upload: ticket } = await api(`/api/station/media-assets/${asset.id}/upload-url`, { token, method: "POST", body: { mimeType, byteSize: bytes.length } });
    const response = await fetch(ticket.url, { method: ticket.method, headers: ticket.headers, body: bytes });
    assert.ok(response.ok);
    await api(`/api/station/media-assets/${asset.id}/upload-complete`, { token, method: "POST", body: { storageKey: ticket.objectKey } });
    return { ...asset, storageKey: ticket.objectKey };
  }
  async function chat(account, threadId, content, clientMessageId = crypto.randomUUID(), expectedOutcome = "found") {
    return sendAlbumMessageAndWait({ api, token: account.session.token, threadId, content, clientMessageId, expectedOutcome });
  }

  async function cleanup(account) {
    await api("/api/me/agents/album-manager", { token: account.session.token, method: "PATCH", body: { enabled: false }, key: crypto.randomUUID() });
    // Revocation blocks new model dispatch; allow current worker transactions to release their locks.
    await new Promise(resolve => setTimeout(resolve, 3000));
    await api("/api/account", { token: account.session.token, method: "DELETE", body: { password, confirmation: "DELETE" } });
  }

  if (values.cleanup) {
    const saved = JSON.parse(await readFile(values.cleanup, "utf8"));
    assert.equal(saved.base, base);
    for (const account of saved.accounts) await cleanup(account);
    console.log(JSON.stringify({ cleanedAccounts: saved.accounts.length }));
    return;
  }

  const fixtureDir = await mkdtemp("/tmp/miaoxun-album-fixture-");
  try {
    const owner = await register(ownerName);
    const outsider = await register(`相册隔离验收${crypto.randomBytes(3).toString("hex")}`);
    await writeFile(path.join(fixtureDir, "session.json"), JSON.stringify({ base, accounts, ownerName, password }), { mode: 0o600 });
    const token = owner.session.token;
    const catalogue = await api("/api/agents", { token });
    const albumAgent = catalogue.find(agent => agent.key === "album-manager");
    assert.ok(albumAgent && Array.isArray(albumAgent.permissions));
    const grantedScopes = albumAgent.permissions;
    await api("/api/me/agents/album-manager", { token, method: "PATCH", expected: 409,
      body: { enabled: true, grantedScopes }, key: crypto.randomUUID() });
    const bicycleBytes = await readFile(values.bicycle);
    const carBytes = await readFile(values.car);
    const bikePath = path.join(fixtureDir, "bicycle.jpg");
    const carPath = path.join(fixtureDir, "car.jpg");
    const videoPath = path.join(fixtureDir, "public-slides.mp4");
    await writeFile(bikePath, bicycleBytes); await writeFile(carPath, carBytes);
    const generated = spawnSync("ffmpeg", ["-v", "error", "-loop", "1", "-t", "3", "-i", carPath, "-loop", "1", "-t", "3", "-i", bikePath,
      "-filter_complex", "[0:v]scale=768:512:force_original_aspect_ratio=decrease,pad=768:512:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=12[v0];[1:v]scale=768:512:force_original_aspect_ratio=decrease,pad=768:512:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=12[v1];[v0][v1]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", videoPath], { timeout: 60000, stdio: "ignore" });
    assert.equal(generated.status, 0);
    const bicycle = await upload(owner, bicycleBytes, "image", "image/jpeg");
    const car = await upload(owner, carBytes, "image", "image/jpeg");
    const video = await upload(owner, await readFile(videoPath), "video", "video/mp4");
    await api("/api/me/agents/album-manager", { token, method: "PATCH", body: { enabled: true, grantedScopes, albumAIConsentVersion: "media-retrieval-consent-v1" }, key: crypto.randomUUID() });
    report.passed.push("single-album-ai-consent-enables-agent-and-index");
    let indexed = false;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const status = await api("/api/station/media-retrieval/status", { token });
      assert.equal(status.availability.canStartRun, true);
      assert.equal(status.backfill.skippedAssets, 0, "Every fixture must index successfully; no partial success accepted for this E2E");
      if (status.backfill.indexedAssets === 3) { indexed = true; break; }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    assert.ok(indexed, "public photos/video must become ready");
    const album = await api("/api/station/albums", { token, method: "POST", expected: 201, body: { title: "公开测试相册" } });
    await api(`/api/station/media-assets/${bicycle.id}`, { token, method: "PATCH", body: { albumId: album.id, caption: "公开自行车素材" } });
    await api(`/api/station/media-assets/${bicycle.id}/upload-complete`, { token, method: "POST", body: { storageKey: bicycle.storageKey } });
    const bootstrap = await api("/api/app/bootstrap", { token });
    const threadId = bootstrap.threads.find(thread => thread.agentId === "album-manager").id;
    const clientMessageId = crypto.randomUUID();
    const found = await chat(owner, threadId, "帮我找自行车的照片", clientMessageId);
    assert.ok(found.results.some(result => result.mediaAssetId === bicycle.id));
    assert.ok(found.results.every(result => result.kind === "image" && result.mediaAssetId === bicycle.id));
    await api(found.resultsRoute, { token: outsider.session.token, expected: 404 });
    report.passed.push("account-wide-search-inline-image-replay-and-owner-isolation");
    const followup = await chat(owner, threadId, "帮我找出现自行车的视频");
    const hit = followup.results.find(result => result.mediaAssetId === video.id);
    assert.ok(hit && hit.matchedFrameTimestampMs >= 3000 && hit.matchedFrameTimestampMs < 6000);
    assert.notEqual(followup.reply.id, found.reply.id, "A new search must have its own reply");
    report.passed.push("inline-video-result-with-match-time");
    const fileRoute = `/api/station/media-assets/${bicycle.id}/file`;
    const preview = await fetch(base + fileRoute, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(preview.status, 200); assert.ok((await preview.arrayBuffer()).byteLength);
    const outsiderPreview = await fetch(base + fileRoute, { headers: { Authorization: `Bearer ${outsider.session.token}` } });
    assert.equal(outsiderPreview.status, 404);
    const negative = await chat(owner, threadId, "帮我找雨伞的照片", crypto.randomUUID(), "empty");
    assert.equal(negative.outcome, "empty");
    report.passed.push("authenticated-image-preview-and-inline-empty-search");
    await api("/api/me/agents/album-manager", { token, method: "PATCH", body: { enabled: true, grantedScopes }, key: crypto.randomUUID() });
    const finalStatus = await api("/api/station/media-retrieval/status", { token });
    assert.equal(finalStatus.enabled, true);
    assert.equal(finalStatus.quota.dailyRemaining, null);
    report.passed.push("existing-consent-reused-with-no-daily-or-money-ceiling");
    await writeFile(path.join(fixtureDir, "session.json"), JSON.stringify({ base, accounts, ownerName, password, threadId, bicycle, car, video }), { mode: 0o600 });
    console.log(JSON.stringify({ ...report, fixtureDir, qaLoginName: ownerName }, null, 2));
  } catch (error) {
    for (const account of accounts) {
      try { await cleanup(account); }
      catch { console.error("Isolated QA account cleanup failed; retain the disposable database for cleanup."); }
    }
    console.error(JSON.stringify({ ...report, fixtureDir, error: error.name, diagnostic: error.message }, null, 2));
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
