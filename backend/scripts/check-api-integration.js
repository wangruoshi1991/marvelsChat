import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "Set DATABASE_URL to the migrated integration test database");
const databaseAddress = new URL(databaseUrl);
assert.ok(
  ["127.0.0.1", "localhost", "[::1]"].includes(databaseAddress.hostname) && !databaseAddress.searchParams.has("host"),
  "API integration requires a loopback disposable database",
);
const database = new pg.Client({ connectionString: databaseUrl });
try {
  await database.connect();
  const { rows } = await database.query("SELECT current_database() AS name");
  assert.match(rows[0].name, /_migration_test$/, "Refusing to write outside a migration test database");
} finally {
  await database.end();
}

const portProbe = net.createServer();
portProbe.listen(0, "127.0.0.1");
await once(portProbe, "listening");
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const baseUrl = `http://127.0.0.1:${port}`;
const backendDir = fileURLToPath(new URL("..", import.meta.url));
const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "miaoxun-api-integration-"));
const fixtureEnv = {
  DATABASE_URL: databaseUrl,
  NODE_ENV: "test",
  MIAOXUN_DOTENV_ENABLED: "false",
  HOST: "127.0.0.1",
  PORT: String(port),
  DEFAULT_ADMIN_ENABLED: "false",
  CREATE_FIRST_USER_AS_ADMIN: "false",
  AVATAR_3D_ENABLED: "false",
  AVATAR_3D_PROVIDER_CALLS_ENABLED: "false",
  MEDIA_RETRIEVAL_ENABLED: "false",
  MEDIA_RETRIEVAL_PROVIDER_CALLS_ENABLED: "false",
  MIAOXUN_LOCAL_MEDIA_ROOT: path.join(fixtureRoot, "media"),
  MIAOXUN_AGENT_AVATAR_ROOT: path.join(fixtureRoot, "avatars"),
};
for (const name of ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL"]) {
  if (process.env[name] !== undefined) fixtureEnv[name] = process.env[name];
}
const children = [];
const cancellation = new AbortController();
const interrupt = signal => cancellation.abort(new Error(`API integration interrupted by ${signal}`));
const fixtureSignal = () => AbortSignal.any([cancellation.signal, AbortSignal.timeout(10_000)]);

function startFixtureProcess(entrypoint) {
  const child = spawn(process.execPath, [path.join(backendDir, entrypoint)], {
    cwd: backendDir,
    env: fixtureEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const record = { entrypoint, child, log: "", stopped: once(child, "close") };
  children.push(record);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => { record.log = `${record.log}${chunk}`.slice(-12000); });
  }
  void record.stopped.then(([code, signal]) => {
    cancellation.abort(new Error(`${entrypoint} exited with ${signal ?? code}`));
  }, error => {
    cancellation.abort(new Error(`${entrypoint} failed to start`, { cause: error }));
  });
}

async function stopFixtureProcess({ child, stopped }) {
  child.kill("SIGTERM");
  const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
  try { await stopped.catch(() => {}); }
  finally { clearTimeout(timeout); }
}

async function waitForReadiness() {
  // The AI worker can record a starting heartbeat before its first poll has
  // completed. Allow its next 30-second heartbeat to report real readiness.
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${baseUrl}/api/ready`, { signal: fixtureSignal() }).catch(() => null);
    cancellation.signal.throwIfAborted();
    if (response) {
      assert.ok(response.status === 200 || response.status === 503, `Unexpected API readiness status: ${response.status}`);
      if (response.ok) {
        const ready = await response.json();
        assert.equal(ready.ok, true);
        assert.equal(ready.dependencies?.aiTaskWorker?.ready, true);
        assert.equal(ready.dependencies?.mediaRetrievalWorker?.ready, true);
        return;
      }
      await response.body?.cancel();
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("API and Workers did not become ready within 45 seconds");
}

async function request(route, { method = "GET", token, body, status = 200 } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: fixtureSignal(),
  });
  assert.equal(response.status, status, `${method} ${route}`);
  if (status === 204) return undefined;
  const payload = await response.json();
  return payload.data ?? payload;
}

const suffix = crypto.randomBytes(6).toString("hex");
const password = `A${crypto.randomBytes(24).toString("hex")}z1`;
const testUserIds = [];
const register = async displayName => {
  const account = await request("/api/auth/register", {
    method: "POST", status: 201,
    body: { contactType: "email", email: `${displayName}@example.invalid`, displayName, password },
  });
  testUserIds.push(account.user.id);
  return account;
};

async function queryTestDatabase(sql, parameters = []) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await client.query(sql, parameters);
  } finally {
    await client.end();
  }
}

const identityFields = ["headline", "publicLocation", "experienceYears", "languages"];
const emptyIdentity = { headline: "", publicLocation: "", experienceYears: null, languages: [] };
const assertIdentity = (profile, expected) => {
  assert.ok(profile, "Profile response is required");
  for (const key of identityFields) assert.deepEqual(profile[key], expected[key], `Profile ${key}`);
};

try {
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  startFixtureProcess("src/ai-task-worker.js");
  startFixtureProcess("src/media-retrieval-worker.js");
  startFixtureProcess("src/server.js");
  await waitForReadiness();
  assert.equal((await request("/api/health")).ok, true);
  const owner = await register(`auditOwner${suffix}`);
  const peer = await register(`auditPeer${suffix}`);
  assert.match(owner.user.aiId, /^[A-Za-z][A-Za-z0-9]{11}$/);
  assert.match(peer.user.aiId, /^[A-Za-z][A-Za-z0-9]{11}$/);
  assert.notEqual(owner.user.aiId, peer.user.aiId);
  assert.match(owner.user.friendCode, /^[0-9]{16}$/);
  assert.match(peer.user.friendCode, /^[0-9]{16}$/);
  assert.notEqual(owner.user.friendCode, peer.user.friendCode);
  const [ownerIds] = (await queryTestDatabase("SELECT ai_id, ai_id_random FROM users WHERE id = $1", [owner.user.id])).rows;
  assert.equal(ownerIds.ai_id_random, owner.user.aiId);
  assert.match(ownerIds.ai_id, /^\d{6}000000$/);
  assert.notEqual(ownerIds.ai_id, owner.user.aiId);
  const search = await request(`/api/search/users?query=${owner.user.aiId}`, { token: peer.session.token });
  assert.ok(search.some(item => item.user.id === owner.user.id && item.user.aiId === owner.user.aiId));
  await request(`/api/profiles/ai/${ownerIds.ai_id}`, { token: peer.session.token, status: 404 });
  await request("/api/scan/resolve", {
    method: "POST", token: peer.session.token, status: 404,
    body: { payload: `miaoxun://ai/${ownerIds.ai_id}` },
  });
  const ownerToken = owner.session.token;
  const peerToken = peer.session.token;
  const friendSearchPath = `/api/search/users/by-friend-code?friendCode=${owner.user.friendCode}`;
  await request(friendSearchPath, { status: 401 });
  assert.equal((await request(friendSearchPath, { token: peerToken })).user.id, owner.user.id);
  assert.deepEqual(await request(friendSearchPath, { token: ownerToken }), { data: null });
  await request(friendSearchPath.slice(0, -1), { status: 400, token: peerToken });
  await request("/api/me/profile-visibility", { method: "PATCH", token: ownerToken, body: { showAiId: false } });
  assert.deepEqual(await request(friendSearchPath, { token: peerToken }), { data: null });
  assert.equal((await request(`/api/profiles/ai/${owner.user.aiId}`, { token: peerToken })).user.friendCode, null);
  await request("/api/me/profile-visibility", { method: "PATCH", token: ownerToken, body: { showAiId: true } });
  const asset = await request("/api/station/media-assets", {
    method: "POST", token: ownerToken, status: 201,
    body: { kind: "image", originalFilename: "contract.png", mimeType: "image/png" },
  });
  const assetRoute = `/api/station/media-assets/${asset.id}`;
  await request(assetRoute, { status: 401 });
  await request(assetRoute, { token: peerToken, status: 404 });
  await request(assetRoute, { token: ownerToken, status: 409 });
  await queryTestDatabase("UPDATE station_media_assets SET status = 'uploaded', storage_key = 'integration-only/contract.png' WHERE id = $1 AND user_id = $2", [asset.id, owner.user.id]);
  assert.deepEqual(await request(assetRoute, { token: ownerToken }), { id: asset.id, kind: 'image', status: 'uploaded' });
  await request(assetRoute, { token: peerToken, status: 404 });
  await queryTestDatabase("UPDATE station_media_assets SET deleted_at = NOW(), storage_key = NULL WHERE id = $1 AND user_id = $2", [asset.id, owner.user.id]);
  await request(assetRoute, { token: ownerToken, status: 404 });
  const bootstrap = await request("/api/app/bootstrap", { token: ownerToken });
  assert.equal(bootstrap.user.id, owner.user.id);
  assert.equal(bootstrap.user.friendCode, owner.user.friendCode);
  assert.equal(bootstrap.user.role, "user");
  assertIdentity(bootstrap.profile, emptyIdentity);

  const profileInput = {
    nickname: owner.user.displayName,
    avatarText: "自定义",
    avatarConfig: bootstrap.profile.avatarConfig,
    bio: "A voluntary public signature",
    community: "GPS community remains separate",
    activityArea: "GPS neighborhood remains separate",
  };
  const identity = { headline: "产品设计师", publicLocation: "上海", experienceYears: 5, languages: ["zh", "en"] };
  await request("/api/me/profile", { method: "PATCH", body: profileInput, status: 401 });
  const savedProfile = await request("/api/me/profile", {
    method: "PATCH", token: ownerToken, body: { ...profileInput, ...identity },
  });
  assertIdentity(savedProfile, identity);
  assert.equal(savedProfile.community, profileInput.community);
  assert.equal(savedProfile.activityArea, profileInput.activityArea);
  assertIdentity((await request("/api/app/bootstrap", { token: ownerToken })).profile, identity);
  assertIdentity((await request(`/api/profiles/ai/${owner.user.aiId}`, { token: peerToken })).profile, identity);
  assertIdentity((await request(`/api/stations/ai/${owner.user.aiId}`, { token: peerToken })).profile, identity);
  const oldEditorSave = await request("/api/me/profile", { method: "PATCH", token: ownerToken, body: profileInput });
  assertIdentity(oldEditorSave, identity);
  const partialIdentity = await request("/api/me/profile", {
    method: "PATCH", token: ownerToken, body: { ...profileInput, experienceYears: 0 },
  });
  assertIdentity(partialIdentity, { ...identity, experienceYears: 0 });
  const clearedProfile = await request("/api/me/profile", {
    method: "PATCH", token: ownerToken, body: { ...profileInput, ...emptyIdentity },
  });
  assertIdentity(clearedProfile, emptyIdentity);
  for (const invalid of [
    { experienceYears: -1 }, { experienceYears: 81 }, { experienceYears: 1.5 },
    { experienceYears: "5" }, { languages: ["zh", "zh"] }, { languages: ["zh-CN"] },
    { languages: [null] }, { headLine: "unknown field" },
  ]) {
    await request("/api/me/profile", { method: "PATCH", token: ownerToken, body: { ...profileInput, ...invalid }, status: 400 });
  }
  assertIdentity((await request("/api/app/bootstrap", { token: ownerToken })).profile, emptyIdentity);
  for (const [sql, values] of [
    ["UPDATE user_profiles SET experience_years = $1 WHERE user_id = $2", [-1, owner.user.id]],
    ["UPDATE user_profiles SET experience_years = $1 WHERE user_id = $2", [81, owner.user.id]],
    ["UPDATE user_profiles SET languages = $1::text[] WHERE user_id = $2", [["zh", "zh"], owner.user.id]],
    ["UPDATE user_profiles SET languages = $1::text[] WHERE user_id = $2", [["zh-CN"], owner.user.id]],
    ["UPDATE user_profiles SET languages = $1::text[] WHERE user_id = $2", [[null], owner.user.id]],
  ]) {
    await assert.rejects(() => queryTestDatabase(sql, values), error => error.code === "23514");
  }
  await request("/api/me/profile", { method: "PATCH", token: ownerToken, body: { ...profileInput, ...identity } });

  const adminUserRoute = `/api/admin/users/${owner.user.id}`;
  const adminProfileRoute = `${adminUserRoute}/profile`;
  const adminInput = {
    nickname: profileInput.nickname, bio: profileInput.bio,
    community: profileInput.community, activityArea: profileInput.activityArea,
  };
  await request(adminProfileRoute, { method: "PATCH", body: adminInput, status: 401 });
  await request(adminProfileRoute, { method: "PATCH", token: peerToken, body: adminInput, status: 401 });
  await queryTestDatabase("UPDATE users SET role = 'admin', admin_permissions = $1::jsonb WHERE id = $2", [JSON.stringify(["users:read"]), peer.user.id]);
  await request(adminUserRoute, { token: peerToken, status: 401 });
  await request(adminUserRoute.replace("/api/admin", "/API/ADMIN"), { token: peerToken, status: 401 });
  await request(`/api/admin/agent-avatar-assets/${owner.user.id}/${"0".repeat(64)}.webp`, { token: peerToken, status: 401 });

  const signInAsAdmin = () => request("/api/auth/login", {
    method: "POST", body: { identifier: peer.user.email, password, audience: "admin" },
  });
  const { session: adminSession } = await signInAsAdmin();
  const adminToken = adminSession.token;
  const adminTokenHash = crypto.createHash("sha256").update(adminToken).digest("hex");
  const readAdminSession = async () => (await queryTestDatabase(
    `SELECT audience, expires_at, created_at, last_used_at FROM auth_sessions WHERE token_hash = $1`, [adminTokenHash],
  )).rows[0];
  const storedAdminSession = await readAdminSession();
  assert.equal(storedAdminSession.audience, "admin");
  assert.equal(storedAdminSession.expires_at.toISOString(), adminSession.expiresAt);
  assert.ok(Math.abs(storedAdminSession.expires_at - storedAdminSession.created_at - 8 * 60 * 60 * 1000) < 10_000);
  await request("/api/me", { token: adminToken });
  assert.deepEqual((await readAdminSession()).last_used_at, storedAdminSession.last_used_at);
  assertIdentity((await request(adminUserRoute, { token: adminToken })).profile, identity);
  assert.ok((await readAdminSession()).last_used_at >= storedAdminSession.created_at);
  await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: adminInput, status: 403 });
  await queryTestDatabase("UPDATE users SET admin_permissions = $1::jsonb WHERE id = $2", [JSON.stringify(["users:read", "users:write"]), peer.user.id]);
  const adminIdentity = { ...identity, headline: "独立产品设计师", experienceYears: 8, languages: ["zh", "ja"] };
  const adminSaved = await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: { ...adminInput, ...adminIdentity } });
  assertIdentity(adminSaved.profile, adminIdentity);
  assert.equal(adminSaved.profile.avatarText, profileInput.avatarText);
  assertIdentity((await request("/api/app/bootstrap", { token: ownerToken })).profile, adminIdentity);
  const adminOmitted = await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: adminInput });
  assertIdentity(adminOmitted.profile, adminIdentity);
  const adminCleared = await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: { ...adminInput, ...emptyIdentity } });
  assertIdentity(adminCleared.profile, emptyIdentity);
  await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: { ...adminInput, headLine: "unknown" }, status: 400 });
  await request(adminProfileRoute, { method: "PATCH", token: adminToken, body: { ...adminInput, ...identity } });

  await queryTestDatabase("UPDATE auth_sessions SET last_used_at = NOW() - INTERVAL '2 hours' WHERE token_hash = $1", [adminTokenHash]);
  await request(adminUserRoute, { token: adminToken, status: 401 });
  await request("/api/me", { token: adminToken, status: 401 });
  const absoluteSession = (await signInAsAdmin()).session;
  const absoluteTokenHash = crypto.createHash("sha256").update(absoluteSession.token).digest("hex");
  await queryTestDatabase("UPDATE auth_sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1", [absoluteTokenHash]);
  await request(adminUserRoute, { token: absoluteSession.token, status: 401 });
  const logoutSession = (await signInAsAdmin()).session;
  await request("/api/auth/logout", { method: "POST", token: logoutSession.token });
  await request(adminUserRoute, { token: logoutSession.token, status: 401 });

  const diary = await request("/api/station/diary", {
    method: "POST", status: 201, token: ownerToken,
    body: { title: "Integration diary", body: "Private test content", visibility: "private" },
  });
  await request(`/api/station/diary/${diary.id}`, {
    method: "PATCH", status: 404, token: peerToken, body: { title: "Forbidden edit" },
  });
  const updatedDiary = await request(`/api/station/diary/${diary.id}`, {
    method: "PATCH", token: ownerToken, body: { title: "Updated diary" },
  });
  assert.equal(updatedDiary.title, "Updated diary");
  const post = await request("/api/station/posts", {
    method: "POST", status: 201, token: ownerToken,
    body: { body: "Integration post", visibility: "private" },
  });
  const station = await request("/api/station/content", { token: ownerToken });
  assert.ok(station.posts.some(item => item.id === post.id));
  assert.ok(station.diaryEntries.some(item => item.id === diary.id));

  const scanProfile = (account, token) => request("/api/scan/resolve", {
    method: "POST", token, body: { payload: `miaoxun://ai/${account.user.aiId}` },
  });
  const defaultRelation = {
    isSelf: false,
    isFollowing: false,
    isFriend: false,
    pendingFriendRequestId: null,
    incomingFriendRequestId: null,
  };
  assert.deepEqual((await scanProfile(owner, ownerToken)).relation, {
    ...defaultRelation, isSelf: true,
  });
  assert.deepEqual((await scanProfile(peer, ownerToken)).relation, defaultRelation);

  const requestFriendship = () => request(`/api/social/friend-requests/${peer.user.id}`, {
    method: "POST", token: ownerToken, status: 201, body: { message: "Integration friendship" },
  });
  const cancelledRequest = await requestFriendship();
  assert.deepEqual((await scanProfile(peer, ownerToken)).relation, {
    ...defaultRelation, pendingFriendRequestId: cancelledRequest.id,
  });
  assert.deepEqual((await scanProfile(owner, peerToken)).relation, {
    ...defaultRelation, incomingFriendRequestId: cancelledRequest.id,
  });
  await request(`/api/social/friend-requests/${cancelledRequest.id}/cancel`, {
    method: "POST", token: ownerToken,
  });
  assert.deepEqual((await scanProfile(peer, ownerToken)).relation, defaultRelation);
  assert.deepEqual((await scanProfile(owner, peerToken)).relation, defaultRelation);

  const friendRequest = await requestFriendship();
  assert.equal((await requestFriendship()).id, friendRequest.id);
  await request(`/api/social/friend-requests/${friendRequest.id}/accept`, {
    method: "POST", token: peerToken,
  });
  assert.deepEqual((await scanProfile(peer, ownerToken)).relation, {
    ...defaultRelation, isFriend: true,
  });
  assert.deepEqual((await scanProfile(owner, peerToken)).relation, {
    ...defaultRelation, isFriend: true,
  });
  await request(`/api/social/follows/${owner.user.id}`, { method: "POST", token: peerToken, status: 201 });
  await request(`/api/social/follows/${peer.user.id}`, { method: "POST", token: ownerToken, status: 201 });
  await request("/api/me/profile-visibility", {
    method: "PATCH", token: ownerToken,
    body: { showBio: false, showCommunity: false, showActivityArea: false },
  });
  const hiddenProfile = await request(`/api/profiles/ai/${owner.user.aiId}`, { token: peerToken });
  assertIdentity(hiddenProfile.profile, emptyIdentity);
  assert.equal(hiddenProfile.profile.bio, "");
  assert.equal(hiddenProfile.profile.community, "");
  assert.equal(hiddenProfile.profile.activityArea, "");
  assert.equal(hiddenProfile.profile.followersCount, 1);
  assertIdentity((await request(`/api/stations/ai/${owner.user.aiId}`, { token: peerToken })).profile, emptyIdentity);
  assertIdentity((await request(`/api/profiles/ai/${owner.user.aiId}`, { token: ownerToken })).profile, identity);
  for (const relationshipType of ["friends", "following", "followers"]) {
    const relationships = await request(`/api/social/relationships/${relationshipType}`, { token: peerToken });
    const hiddenRelationship = relationships.find(item => item.user.id === owner.user.id);
    assertIdentity(hiddenRelationship.profile, emptyIdentity);
    assert.equal(hiddenRelationship.profile.bio, "");
    assert.equal(hiddenRelationship.profile.community, "");
    assert.equal(hiddenRelationship.profile.activityArea, "");
  }
  const peerBootstrap = await request("/api/app/bootstrap", { token: peerToken });
  assertIdentity(peerBootstrap.relationships.friends.find(item => item.user.id === owner.user.id).profile, emptyIdentity);
  for (const relationshipType of ["friends", "following", "followers"]) {
    const hiddenRelationship = peerBootstrap.relationships[relationshipType].find(item => item.user.id === owner.user.id);
    assert.equal(hiddenRelationship.profile.community, "");
    assert.equal(hiddenRelationship.profile.activityArea, "");
  }
  const ownHiddenProfile = (await request("/api/app/bootstrap", { token: ownerToken })).profile;
  assert.equal(ownHiddenProfile.community, profileInput.community);
  assert.equal(ownHiddenProfile.activityArea, profileInput.activityArea);
  await request("/api/me/profile-visibility", { method: "PATCH", token: ownerToken, body: { showCommunity: true } });
  const separateLocationVisibility = (await request("/api/social/relationships/friends", { token: peerToken })).find(item => item.user.id === owner.user.id);
  assert.equal(separateLocationVisibility.profile.community, profileInput.community);
  assert.equal(separateLocationVisibility.profile.activityArea, "");
  await request("/api/me/profile-visibility", { method: "PATCH", token: ownerToken, body: { showBio: true, showCounts: false } });
  const hiddenCountsProfile = await request(`/api/profiles/ai/${owner.user.aiId}`, { token: peerToken });
  assertIdentity(hiddenCountsProfile.profile, identity);
  assert.equal(hiddenCountsProfile.profile.followersCount, 0);
  const ownerThread = await request(`/api/social/friends/${peer.user.id}/thread`, {
    method: "POST", token: ownerToken,
  });
  await request(`/api/threads/${ownerThread.thread.id}/messages`, {
    token: peerToken, status: 404,
  });
  await request(`/api/threads/${ownerThread.thread.id}/messages`, {
    method: "POST", token: ownerToken, status: 201, body: { content: "Integration direct message" },
  });
  const peerSync = await request("/api/app/sync", { token: peerToken });
  assert.ok(Object.values(peerSync.messagesByThread).flat().some(message => message.content === "Integration direct message"));
  await request(`/api/threads/${ownerThread.thread.id}/preferences`, {
    method: "PATCH", token: ownerToken, body: { muted: true },
  });
  await request(`/api/station/posts/${post.id}`, { method: "DELETE", status: 204, token: ownerToken });
  await request(`/api/station/diary/${diary.id}`, { method: "DELETE", status: 204, token: ownerToken });

  await request("/api/auth/logout", { method: "POST", token: ownerToken });
  await request("/api/me", { token: ownerToken, status: 401 });
  const login = await request("/api/auth/login", {
    method: "POST", body: { identifier: owner.user.displayName, password },
  });
  assert.equal(login.user.id, owner.user.id);
  for (const token of [login.session.token, peerToken]) {
    await request("/api/account", {
      method: "DELETE", token, body: { password, confirmation: "DELETE" },
    });
  }
  const deletedProfiles = await queryTestDatabase("SELECT user_id FROM user_profiles WHERE user_id = ANY($1::text[])", [[owner.user.id, peer.user.id]]);
  assert.equal(deletedProfiles.rowCount, 0, "Account deletion must remove profile identity data");
  console.log("API integration passed: readiness, registration/login, profile identity persistence and clearing, database constraints, public and relationship privacy, admin authorization and editing, private content CRUD, ownership, friendship, direct messages, sync, mute, logout, and account deletion.");
} catch (error) {
  for (const { entrypoint, log } of children) console.error(entrypoint, log);
  throw error;
} finally {
  try {
    await Promise.all(children.map(stopFixtureProcess));
    if (testUserIds.length) {
      await queryTestDatabase("DELETE FROM users WHERE id = ANY($1::text[])", [testUserIds]);
    }
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
  }
}
