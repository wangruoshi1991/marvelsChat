import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closeDatabase, query } from "../src/db.js";
import { searchUsersSchema } from "../src/schemas.js";
import { searchPublicProfiles } from "../src/search-repository.js";

test("public user search validates at least two characters after trimming", () => {
  assert.equal(searchUsersSchema.safeParse({ query: " a " }).success, false);
  assert.equal(searchUsersSchema.parse({ query: " ab " }).query, "ab");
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
  await user("Search zz Similar", "Nickname zz Similar", "831092637412", "Qn8D92637412");
  await user("Search %_ Hidden", "Nickname !! Hidden", "831092637413", "Qn8D92637413", false);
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
});
