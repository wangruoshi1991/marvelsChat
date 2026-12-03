import assert from "node:assert/strict";
import test from "node:test";

import { bootstrapDefaultAdmin } from "../src/default-admin-bootstrap.js";
import { getAgent } from "../../agents/registry.js";
import { computeAgentReleaseContractHash } from "../../shared/agent-catalog.js";

const defaultAdmin = {
  loginName: "admin",
  email: "admin@example.com",
  password: "test-only-admin-password",
  displayName: "Miaoxun Admin",
  resetPasswordOnBootstrap: false,
};

const registeredButler = await getAgent("miaoxun-butler");
const butlerIdentity = {
  key: registeredButler.key,
  avatarKind: "agent-mark",
  displayName: registeredButler.name,
  description: registeredButler.description,
  mark: registeredButler.identity.mark,
  shape: registeredButler.identity.shape,
  colors: registeredButler.identity.colors,
  published: true,
  source: "registry",
  updatedAt: "2026-10-29T00:00:00.000Z",
};
const butlerCatalogRow = {
  display_name: butlerIdentity.displayName,
  description: butlerIdentity.description,
  identity_mark: butlerIdentity.mark,
  identity_shape: butlerIdentity.shape,
  identity_colors: JSON.stringify(butlerIdentity.colors),
  status: "published",
  release_version: registeredButler.version,
  contract_hash: computeAgentReleaseContractHash({
    key: registeredButler.key,
    version: registeredButler.version,
    permissions: registeredButler.permissions,
    identity: butlerIdentity,
  }),
  source: "registry",
  updated_at: butlerIdentity.updatedAt,
};

const createConnection = ({ users = [] } = {}) => {
  const calls = [];
  return {
    calls,
    connection: {
      execute: async (sql, params = []) => {
        calls.push({ sql, params });
        if (sql.includes("FROM agent_catalog")) return [[butlerCatalogRow]];
        if (sql.includes("FROM users")) {
          if (sql.includes("FOR UPDATE") && users.length === 0)
            return [[{ id: "bootstrapped-user" }]];
          return [users];
        }
        if (sql.includes("nextval")) return [[{ value: "42" }]];
        if (sql.includes("INSERT INTO users")) return [[{ id: params[0] }]];
        return [[]];
      },
    },
  };
};

test("bootstrap creates administrator profile records with the default Butler", async () => {
  const { calls, connection } = createConnection();

  const result = await bootstrapDefaultAdmin(connection, defaultAdmin);

  assert.equal(result.created, true);
  assert.match(result.userId, /^[0-9a-f-]{36}$/);
  const userInsert = calls.find((call) =>
    call.sql.includes("INSERT INTO users")
  );
  assert.ok(userInsert);
  assert.match(userInsert.params[3], /^pbkdf2\$/);
  assert.equal(userInsert.params[5], "000042000000");
  assert.match(userInsert.params[6], /^[A-Za-z0-9]{12}$/);
  assert.ok(
    calls.some((call) => call.sql.includes("INSERT INTO user_profiles"))
  );
  assert.ok(
    calls.some((call) => call.sql.includes("INSERT INTO profile_visibility"))
  );
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO user_agents")));
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO chat_threads")));
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO chat_messages")));
});

test("bootstrap updates an existing admin without silently resetting its password", async () => {
  const { calls, connection } = createConnection({
    users: [{ id: "existing-user" }],
  });

  const result = await bootstrapDefaultAdmin(connection, defaultAdmin);

  assert.deepEqual(result, { created: false, userId: "existing-user" });
  const userUpdate = calls.find((call) => call.sql.includes("UPDATE users"));
  assert.ok(userUpdate);
  assert.doesNotMatch(userUpdate.sql, /password_hash/);
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO user_agents")));
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO chat_threads")));
  const profile = calls.find((call) =>
    call.sql.includes("INSERT INTO user_profiles")
  );
  assert.match(profile.sql, /ON CONFLICT \(user_id\) DO NOTHING/);
});

test("bootstrap refuses to merge accounts that separately match login and email", async () => {
  const { connection } = createConnection({
    users: [{ id: "login-owner" }, { id: "email-owner" }],
  });

  await assert.rejects(
    () => bootstrapDefaultAdmin(connection, defaultAdmin),
    /belong to different accounts/
  );
});
