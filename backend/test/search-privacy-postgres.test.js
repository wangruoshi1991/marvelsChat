import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closeDatabase, query } from "../src/db.js";
import { friendCodeSearchSchema, searchUsersSchema } from "../src/schemas.js";
import { searchPublicProfiles } from "../src/search-repository.js";
import { getPublicProfileByAiId, getPublicProfileByFriendCode, updateProfileVisibility } from "../src/station-profile-repository.js";

test("public user search validates at least two characters after trimming", () => {
  assert.equal(searchUsersSchema.safeParse({ query: " a " }).success, false);
  assert.equal(searchUsersSchema.parse({ query: " ab " }).query, "ab");
});

test("numeric friend code search preserves leading zeroes and requires a complete code", () => {
  const friendCode = "0123456789012345";
  assert.equal(friendCodeSearchSchema.parse({ friendCode: ` ${friendCode} ` }).friendCode, friendCode);
  for (const invalid of [friendCode.slice(0, -1), `${friendCode}6`, `A${friendCode.slice(1)}`, Number(friendCode), [friendCode]]) {
    assert.equal(friendCodeSearchSchema.safeParse({ friendCode: invalid }).success, false);
  }
});

test("public user search respects visibility and treats AI IDs and LIKE input literally", {
  skip: process.env.RUN_SEARCH_PRIVACY_POSTGRES !== "1" && "Requires an isolated loopback migration test database",
}, async (t) => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const userIds = [];
  t.after(async () => {
    try { await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [userIds]); }
    finally { await closeDatabase(); }
  });

  async function user(displayName, nickname, legacyAiId, aiId, showAiId = true) {
    const id = randomUUID();
    userIds.push(id);
    await query("INSERT INTO users (id, email, password_hash, display_name, ai_id, ai_id_random) VALUES (?, ?, 'test', ?, ?, ?)",
      [id, `${id}@search.example.invalid`, displayName, legacyAiId, aiId]);
    await query("INSERT INTO user_profiles (user_id, nickname, avatar_text) VALUES (?, ?, 'S')", [id, nickname]);
    await query("INSERT INTO profile_visibility (user_id, show_ai_id) VALUES (?, ?)", [id, showAiId]);
    return id;
  }

  const visible = await user("Search %_ Literal", "Nickname !! Literal", "831092637411", "Qn8D92637411");
  const similar = await user("Search zz Similar", "Nickname zz Similar", "831092637412", "Qn8D92637412");
  const hidden = await user("Search %_ Hidden", "Nickname !! Hidden", "831092637413", "Qn8D92637413", false);
  const viewerUserId = randomUUID();
  const search = async (queryText) =>
    (await searchPublicProfiles({ viewerUserId, queryText })).map((profile) => profile.user.id);

  assert.deepEqual(await search("Qn8D92637411"), [visible]);
  assert.deepEqual(await search("Qn8D92"), []);
  assert.deepEqual(await search("Qn8D92637413"), []);
  assert.deepEqual(await search("831092637411"), []);
  assert.deepEqual(await search("%_"), [visible]);
  assert.deepEqual(await search("!!"), [visible]);
  assert.deepEqual(await search("%"), []);

  const allocated = await query("SELECT friend_code FROM users WHERE id = ANY(?::bpchar[])", [userIds]);
  assert.equal(new Set(allocated.map(row => row.friend_code)).size, userIds.length);
  for (const row of allocated) assert.match(row.friend_code, /^[0-9]{16}$/);
  const friendCode = "0123456789012345";
  const hiddenCode = "0123456789012346";
  await query("UPDATE users SET friend_code = ? WHERE id = ?", [friendCode, visible]);
  await query("UPDATE users SET friend_code = ? WHERE id = ?", [hiddenCode, hidden]);
  await assert.rejects(query("UPDATE users SET friend_code = ? WHERE id = ?", [friendCode, hidden]), { code: "23505" });
  await assert.rejects(query("UPDATE users SET friend_code = ? WHERE id = ?", ["123", visible]), { code: "23514" });
  const find = (candidate, viewer = viewerUserId) => getPublicProfileByFriendCode({ viewerUserId: viewer, friendCode: candidate });
  const match = await find(friendCode, similar);
  assert.equal(match.user.id, visible);
  assert.equal(match.user.aiId, "Qn8D92637411");
  assert.equal(match.user.friendCode, friendCode);
  assert.equal(await find(friendCode, visible), null);
  assert.equal(await find(friendCode.slice(0, -1)), null);
  assert.equal(await find("0123456789012340"), null);
  assert.equal(await find(hiddenCode), null);
  const saved = await updateProfileVisibility(visible, { discoverable: false });
  assert.equal(saved.discoverable, false);
  assert.equal(saved.showAiId, true);
  assert.deepEqual(await search("Qn8D92637411"), []);
  assert.deepEqual(await search("%_"), []);
  assert.equal(await find(friendCode), null);
  assert.equal((await getPublicProfileByAiId({ viewerUserId, aiId: "Qn8D92637411" })).user.id, visible);
  await updateProfileVisibility(visible, { discoverable: true });
  assert.deepEqual(await search("Qn8D92637411"), [visible]);
  assert.equal((await find(friendCode)).user.id, visible);
  assert.equal((await getPublicProfileByAiId({ viewerUserId, aiId: "Qn8D92637413" })).user.friendCode, null);
  assert.equal((await getPublicProfileByAiId({ viewerUserId: hidden, aiId: "Qn8D92637413" })).user.friendCode, hiddenCode);
});
