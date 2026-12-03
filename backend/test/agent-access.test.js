import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const {
  createUserWithDefaults,
  ensureDefaultButlerAccess,
  resolveAgentGrantedScopes,
  setUserAgentAccess,
} = await import("../src/repositories.js");
const { agentAccessSchema } = await import("../src/schemas.js");
const { getAgent } = await import("../../agents/registry.js");
const { computeAgentReleaseContractHash } = await import("../../shared/agent-catalog.js");
const { assertCurrentAgentAccess } = await import("../src/ai-agent-access.js");
const { registerAppRoutes } = await import("../src/routes/app-routes.js");
const { createAdminAgentAccessHandler, registerAdminRoutes } = await import(
  "../src/routes/admin-routes.js"
);
const { createSafeErrorResponse } = await import(
  "../src/request-observability.js"
);

const agent = {
  key: "example-agent",
  permissions: ["profile:read", "station:read"],
};
const registeredButler = await getAgent("miaoxun-butler");
const butlerCatalogIdentity = {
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
  display_name: butlerCatalogIdentity.displayName,
  description: butlerCatalogIdentity.description,
  identity_mark: butlerCatalogIdentity.mark,
  identity_shape: butlerCatalogIdentity.shape,
  identity_colors: JSON.stringify(butlerCatalogIdentity.colors),
  status: "published",
  release_version: registeredButler.version,
  contract_hash: computeAgentReleaseContractHash({
    key: registeredButler.key,
    version: registeredButler.version,
    permissions: registeredButler.permissions,
    identity: butlerCatalogIdentity,
  }),
  source: "registry",
  updated_at: butlerCatalogIdentity.updatedAt,
};

test("new accounts receive the default Butler grant and conversation in the account transaction", async () => {
  const calls = [];
  let transactionCommitted = false;
  const readUser = async (userId) => {
    assert.equal(transactionCommitted, true);
    return { id: userId };
  };
  const account = await createUserWithDefaults(
    {
      email: "new@example.com",
      displayName: "New Owner",
      passwordHash: "test-hash",
      role: "user",
    },
    {
      transaction: async (work) => {
        await work({
          execute: async (sql, params = []) => {
            calls.push({ sql, params });
            if (sql.includes("INSERT INTO users")) return [[{ id: params[0] }]];
            if (sql.includes("FROM agent_catalog")) return [[butlerCatalogRow]];
            if (sql.includes("SELECT id FROM users WHERE id = ? FOR UPDATE"))
              return [[{ id: params[0] }]];
            return sql.includes("nextval") ? [[{ value: "51" }]] : [[]];
          },
        });
        transactionCommitted = true;
      },
      readUser,
    }
  );
  assert.match(account.id, /^[0-9a-f-]{36}$/);
  const user = calls.find((call) => call.sql.includes("INSERT INTO users"));
  assert.equal(user.params[0], account.id);
  assert.match(user.params[6], /^[A-Za-z][A-Za-z0-9]{11}$/);
  assert.ok(
    calls.some((call) => call.sql.includes("INSERT INTO user_profiles"))
  );
  assert.ok(
    calls.some((call) => call.sql.includes("INSERT INTO profile_visibility"))
  );
  const grant = calls.find((call) => call.sql.includes("INSERT INTO user_agents"));
  assert.ok(grant);
  assert.deepEqual(JSON.parse(grant.params[4]), [
    "profile:read",
    "messages:read",
    "agents:invoke",
    "station:read",
    "album:read",
  ]);
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO chat_threads")));
  const welcome = calls.find((call) => call.sql.includes("INSERT INTO chat_messages"));
  assert.ok(welcome);
  assert.deepEqual(JSON.parse(welcome.params.at(-1)), {
    source: "account_default",
    agentId: "miaoxun-butler",
  });
  assert.ok(
    calls.some((call) => call.params.includes("agent.access.default_granted")),
  );
});

test("a failed account transaction never returns a partially created account", async () => {
  let read = false;
  await assert.rejects(
    createUserWithDefaults(
      {
        email: "new@example.com",
        displayName: "New Owner",
        passwordHash: "test-hash",
        role: "user",
      },
      {
        transaction: async (work) =>
          work({
            execute: async (sql, params) => {
              if (sql.includes("INSERT INTO users")) return [[{ id: params[0] }]];
              if (sql.includes("nextval")) return [[{ value: "51" }]];
              if (sql.includes("INSERT INTO user_profiles"))
                throw new Error("profile write rejected");
              return [[]];
            },
          }),
        readUser: async () => {
          read = true;
        },
      }
    ),
    /profile write rejected/
  );
  assert.equal(read, false);
});

test("a failed default Butler welcome write rolls back the new account transaction", async () => {
  let read = false;
  const calls = [];
  await assert.rejects(
    createUserWithDefaults(
      {
        email: "new@example.com",
        displayName: "New Owner",
        passwordHash: "test-hash",
        role: "user",
      },
      {
        transaction: async (work) =>
          work({
            execute: async (sql, params = []) => {
              calls.push({ sql, params });
              if (sql.includes("INSERT INTO users")) return [[{ id: params[0] }]];
              if (sql.includes("FROM agent_catalog")) return [[butlerCatalogRow]];
              if (sql.includes("SELECT id FROM users WHERE id = ? FOR UPDATE"))
                return [[{ id: params[0] }]];
              if (sql.includes("INSERT INTO chat_messages"))
                throw new Error("welcome write rejected");
              return sql.includes("nextval") ? [[{ value: "51" }]] : [[]];
            },
          }),
        readUser: async () => {
          read = true;
        },
      }
    ),
    /welcome write rejected/
  );
  assert.equal(read, false);
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO user_agents")));
  assert.ok(calls.some((call) => call.sql.includes("INSERT INTO chat_threads")));
});

for (const originalAccess of [
  { enabled: false, granted_scopes: [], alias: "自定义管家" },
  { enabled: true, granted_scopes: ["profile:read"], alias: null },
]) {
  test(`account default reconciles an existing ${originalAccess.enabled ? "incomplete" : "disabled"} Butler grant without changing its alias`, async () => {
    const calls = [];
    const access = structuredClone(originalAccess);
    let threadId = null;
    const scopes = [
      "profile:read",
      "messages:read",
      "agents:invoke",
      "station:read",
      "album:read",
    ];
    const connection = {
      execute: async (sql, params = []) => {
        calls.push({ sql, params });
        if (sql.includes("FROM agent_catalog")) return [[butlerCatalogRow]];
        if (sql.startsWith("SELECT id FROM users"))
          return [[{ id: "test-owner" }]];
        if (sql.includes("FROM user_agents") && sql.includes("FOR UPDATE"))
          return [[{ ...access }]];
        if (sql.includes("UPDATE user_agents")) {
          access.enabled = true;
          access.granted_scopes = JSON.parse(params[0]);
          return [[]];
        }
        if (sql.startsWith("SELECT id FROM chat_threads"))
          return [threadId ? [{ id: threadId }] : []];
        if (sql.includes("INSERT INTO chat_threads")) {
          threadId = params[0];
          return [[]];
        }
        if (
          sql.includes("INSERT INTO chat_messages") ||
          sql.includes("UPDATE chat_threads") ||
          sql.includes("INSERT INTO usage_events")
        ) return [[]];
        assert.fail(`Unexpected default-grant query: ${sql}`);
      },
    };

    const first = await ensureDefaultButlerAccess({
      userId: "test-owner",
      connection,
    });
    const repeated = await ensureDefaultButlerAccess({
      userId: "test-owner",
      connection,
    });

    assert.deepEqual(first, { added: false, enabled: true, grantedScopes: scopes });
    assert.deepEqual(repeated, first);
    assert.deepEqual(access, {
      enabled: true,
      granted_scopes: scopes,
      alias: originalAccess.alias,
    });
    const grantWrites = calls.filter((call) => call.sql.includes("UPDATE user_agents"));
    assert.equal(grantWrites.length, 1);
    assert.doesNotMatch(grantWrites[0].sql, /alias\s*=/);
    assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO chat_threads")).length, 1);
    const welcomes = calls.filter((call) => call.sql.includes("INSERT INTO chat_messages"));
    assert.equal(welcomes.length, 1);
    assert.equal(welcomes[0].params[3], originalAccess.alias || "妙讯管家");
    assert.deepEqual(JSON.parse(welcomes[0].params.at(-1)), {
      source: "account_default",
      agentId: "miaoxun-butler",
    });
    assert.equal(calls.filter((call) => call.params.includes("agent.access.default_granted")).length, 1);
  });
}

test("Agent access resolution accepts an explicit complete declaration", () => {
  assert.deepEqual(
    resolveAgentGrantedScopes(agent, ["profile:read", "station:read"]),
    agent.permissions
  );
});

test("explicit Agent addition keeps the manual welcome-message source", async () => {
  let welcomeMetadata;
  const connection = {
    query: async (sql) => {
      if (sql.startsWith("SELECT id FROM users")) return [{ id: "test-owner" }];
      if (sql.includes("INSERT INTO user_agents")) return [];
      if (sql.startsWith("SELECT id FROM chat_threads")) return [];
      if (sql.includes("FROM user_agents")) {
        return [{
          user_id: "test-owner",
          agent_id: agent.key,
          alias: "Example",
          enabled: true,
          granted_scopes: agent.permissions,
        }];
      }
      assert.fail(`Unexpected persistence query: ${sql}`);
    },
    execute: async (sql, params = []) => {
      if (sql.includes("INSERT INTO chat_messages")) {
        welcomeMetadata = JSON.parse(params.at(-1));
      }
      return [[]];
    },
  };

  await setUserAgentAccess({
    userId: "test-owner",
    agent,
    enabled: true,
    alias: "Example",
    grantedScopes: agent.permissions,
    connection,
  });
  assert.deepEqual(welcomeMetadata, {
    source: "admin_agent_enable",
    agentId: agent.key,
  });
});

test("external enable requests require an explicit array before declaration validation", () => {
  for (const grantedScopes of [undefined, null, "profile:read"]) {
    const result = agentAccessSchema.safeParse({
      enabled: true,
      grantedScopes,
    });
    assert.equal(result.success, false);
    assert.ok(
      result.error.issues.some((issue) => issue.path[0] === "grantedScopes")
    );
  }
  for (const grantedScopes of [[], ["profile:read"]]) {
    assert.deepEqual(
      agentAccessSchema.parse({ enabled: true, consent: true, grantedScopes }).grantedScopes,
      grantedScopes
    );
  }
});

test("external enable requests require explicit product consent", () => {
  const result = agentAccessSchema.safeParse({
    enabled: true,
    grantedScopes: ["profile:read"],
  });
  assert.equal(result.success, false);
  assert.ok(result.error.issues.some((issue) => issue.path[0] === "consent"));
});

test("external disable requests normalize omitted or supplied scopes to an empty grant", () => {
  assert.deepEqual(
    agentAccessSchema.parse({ enabled: false }).grantedScopes,
    []
  );
  assert.deepEqual(
    agentAccessSchema.parse({ enabled: false, grantedScopes: ["profile:read"] })
      .grantedScopes,
    []
  );
});

for (const boundary of ["app", "admin"]) {
  test(`${boundary} Agent route rejects implicit grants before owner lookup, consent, persistence or audit`, async () => {
    const routes = new Map();
    const app = Object.fromEntries(
      ["get", "post", "patch", "delete"].map((method) => [
        method,
        (path, ...handlers) => routes.set(`${method} ${path}`, handlers),
      ])
    );
    const authenticate = () => {};
    const requireAdmin = (permission) =>
      Object.assign(() => {}, { permission });
    const services = {
      authenticate,
      requireAdmin,
      asyncHandler: (handler) => handler,
      getOnlineUserIds: () => [],
      sendPresenceChanged: () => {},
    };
    if (boundary === "app") registerAppRoutes(app, services);
    else registerAdminRoutes(app, services);
    const path =
      boundary === "app"
        ? "/api/me/agents/:agentId"
        : "/api/admin/users/:userId/agents/:agentId";
    const handlers = routes.get(`patch ${path}`);
    assert.equal(handlers[0], authenticate);
    if (boundary === "admin")
      assert.equal(handlers[1].permission, "agents:manage");
    let reachedResource = false;
    for (const body of [
      { enabled: true },
      { enabled: true, albumAIConsentVersion: "media-retrieval-consent-v1" },
    ]) {
      const request = {
        body,
        get user() {
          reachedResource = true;
          throw new Error("must not read an owner");
        },
        get params() {
          reachedResource = true;
          throw new Error("must not resolve a resource");
        },
      };
      await assert.rejects(
        handlers.at(-1)(request, {
          json: () => assert.fail("must not succeed"),
        }),
        (error) => {
          const response = createSafeErrorResponse(error, {
            production: true,
            requestId: "test-only",
          });
          assert.equal(response.status, 400);
          assert.match(
            response.body.error.details.fieldErrors.grantedScopes[0],
            /explicitly confirmed/
          );
          return true;
        }
      );
    }
    assert.equal(reachedResource, false);
  });
}

test("persistence revokes disabled grants and requires explicit scopes for every enable", async () => {
  for (const [enabled, requested, expected] of [
    [false, undefined, []],
    [false, ["profile:read"], []],
    [true, [...agent.permissions], [...agent.permissions]],
  ]) {
    let stored;
    const connection = {
      query: async (sql, parameters) => {
        if (sql.startsWith("SELECT id FROM users"))
          return [{ id: "test-owner" }];
        if (sql.includes("INSERT INTO user_agents")) {
          stored = {
            user_id: parameters[0],
            agent_id: parameters[1],
            alias: parameters[2],
            enabled: parameters[3],
            granted_scopes: JSON.parse(parameters[4]),
          };
          return [];
        }
        if (sql.startsWith("SELECT id FROM chat_threads"))
          return [{ id: "test-thread" }];
        if (sql.startsWith("UPDATE chat_threads")) return [];
        if (sql.includes("FROM user_agents")) return [stored];
        assert.fail(`Unexpected persistence query: ${sql}`);
      },
    };
    const [access] = await setUserAgentAccess({
      userId: "test-owner",
      agent,
      enabled,
      grantedScopes: requested,
      connection,
    });
    assert.deepEqual(stored.granted_scopes, expected);
    assert.deepEqual(access.grantedScopes, expected);
    assert.equal(access.enabled, enabled);
  }
  await assert.rejects(
    setUserAgentAccess({
      userId: "test-owner",
      agent,
      enabled: true,
      consent: true,
      connection: {
        query: async () => assert.fail("must reject before persistence"),
      },
    }),
    (error) =>
      error?.status === 400 &&
      error?.message === "Agent access requires explicitly confirmed scopes."
  );
});

test("Agent access deduplicates a complete declaration without reducing or expanding it", () => {
  assert.deepEqual(
    resolveAgentGrantedScopes(agent, ["profile:read", "station:read", "profile:read"]),
    agent.permissions
  );
});

test("empty and partial grants fail before persistence without filling in permissions", async () => {
  for (const grantedScopes of [[], ["profile:read"], ["station:read"]]) {
    const requested = [...grantedScopes];
    assert.throws(() => resolveAgentGrantedScopes(agent, grantedScopes), { details: { code: "AGENT_FULL_ACCESS_REQUIRED" } });
    await assert.rejects(setUserAgentAccess({ userId: "owner", agent, enabled: true, grantedScopes,
      connection: { query: async () => assert.fail("must not persist or create a thread") } }),
    { details: { code: "AGENT_FULL_ACCESS_REQUIRED" } });
    assert.deepEqual(grantedScopes, requested);
  }
});

test("Agent access rejects scopes outside the registered declaration", () => {
  assert.throws(
    () => resolveAgentGrantedScopes(agent, ["station:write"]),
    (error) =>
      error?.status === 400 &&
      error?.message === "Unsupported Agent scopes: station:write"
  );
});

test("a live permission change stops an in-flight Agent before reading referenced data", async () => {
  for (const granted_scopes of [[], ["profile:read"], [...agent.permissions, "station:write"]]) {
    const calls = [];
    const previous = [...granted_scopes];
    await assert.rejects(assertCurrentAgentAccess({ userId: "owner", agent, grantedScopes: ["profile:read"],
      contextRefs: [{ kind: "station-diary", id: "00000000-0000-4000-8000-000000000001" }],
      queryFn: async (sql, params) => { calls.push({ sql, params }); return [{ enabled: true, granted_scopes }]; } }),
    { details: { code: "AI_ACCESS_REVOKED" } });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, ["owner", agent.key]);
    assert.match(calls[0].sql, /user_agents/);
    assert.deepEqual(granted_scopes, previous);
  }
});

test("Agent grant resolution never defaults omitted scopes to registry permissions", () => {
  assert.throws(
    () => resolveAgentGrantedScopes(agent),
    (error) =>
      error?.status === 400 &&
      error?.message === "Agent access requires explicitly confirmed scopes."
  );
});

test("admin Agent enable cannot substitute for the account holder product consent", async () => {
  const calls = [];
  const handler = createAdminAgentAccessHandler({
    findUser: async () => ({
      id: "owner",
      role: "user",
      email: "owner@example.test",
    }),
    listRegisteredAgents: async () => [
      {
        key: "album-manager",
        name: "Album Manager",
        permissions: ["album:read"],
      },
    ],
    setProductAccess: async (...args) => calls.push(["setProductAccess", ...args]),
    recordEvent: async (...args) => calls.push(["event", ...args]),
  });
  await assert.rejects(
    handler(
      {
        user: { id: "admin", role: "admin", adminPermissions: ["*"] },
        params: { userId: "owner", agentId: "album-manager" },
        body: { enabled: true, grantedScopes: ["album:read"] },
        get: () => "test-idempotency-key",
      },
      {}
    ),
    (error) =>
      error?.status === 409 &&
      error?.details?.code === "USER_CONSENT_REQUIRED"
  );
  assert.deepEqual(calls, []);
});

test("admin Agent removal revokes the published product entitlement with caller idempotency key", async () => {
  const calls = [];
  const handler = createAdminAgentAccessHandler({
    findUser: async () => ({
      id: "owner",
      role: "user",
      email: "owner@example.test",
    }),
    listRegisteredAgents: async () => [
      {
        key: "album-manager",
        name: "Album Manager",
        permissions: ["album:read"],
      },
    ],
    setProductAccess: async (...args) => {
      calls.push(["setProductAccess", ...args]);
      return { id: "entitlement-1", status: "disabled", grantedScopes: [] };
    },
    recordEvent: async (...args) => calls.push(["event", ...args]),
  });
  let response;
  await handler(
    {
      user: { id: "admin", role: "admin", adminPermissions: ["*"] },
      params: { userId: "owner", agentId: "album-manager" },
      body: { enabled: false },
      get: (name) => (name === "Idempotency-Key" ? "revoke-album-0001" : ""),
      ip: "127.0.0.1",
    },
    {
      json: (value) => {
        response = value;
      },
    }
  );
  assert.equal(calls[0][0], "setProductAccess");
  assert.equal(calls[0][1].idempotencyKey, "revoke-album-0001");
  assert.equal(calls[0][1].enabled, false);
  assert.deepEqual(calls[0][1].grantedScopes, []);
  assert.equal(response.data.agent.enabled, false);
});

test("admin non-Album enable is rejected even when scopes are complete", async () => {
  const calls = [];
  const handler = createAdminAgentAccessHandler({
    findUser: async () => ({
      id: "owner",
      role: "user",
      email: "owner@example.test",
    }),
    listRegisteredAgents: async () => [agent],
    setProductAccess: async (args) => calls.push(args),
    recordEvent: async () => {},
  });
  await assert.rejects(handler(
    {
      user: { id: "admin", role: "admin", adminPermissions: ["*"] },
      params: { userId: "owner", agentId: agent.key },
      body: { enabled: true, grantedScopes: ["profile:read", "station:read"] },
      get: () => "",
      ip: "127.0.0.1",
    },
    { json: () => {} }
  ), { details: { code: "USER_CONSENT_REQUIRED" } });
  assert.equal(calls.length, 0);
});

test("admin enable rejects a partial grant before persistence or audit", async () => {
  const handler = createAdminAgentAccessHandler({
    findUser: async () => ({ id: "owner", role: "user" }), listRegisteredAgents: async () => [agent],
    setProductAccess: async () => assert.fail("must not persist"), recordEvent: async () => assert.fail("must not audit an accepted change"),
  });
  await assert.rejects(handler({ user: { id: "admin", role: "admin", adminPermissions: ["*"] },
    params: { userId: "owner", agentId: agent.key }, body: { enabled: true, grantedScopes: ["profile:read"] } }, {}),
  { details: { code: "USER_CONSENT_REQUIRED" } });
});
