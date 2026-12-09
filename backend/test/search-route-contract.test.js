import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const { registerAppRoutes } = await import("../src/routes/app-routes.js");

test("registers persistent search history routes", () => {
  const routes = [];
  const app = {};
  for (const method of ["get", "post", "patch", "delete"]) {
    app[method] = (path) => routes.push(`${method.toUpperCase()} ${path}`);
  }

  registerAppRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: (handler) => handler,
    getOnlineUserIds: () => [],
    sendPresenceChanged: () => undefined,
  });

  assert.ok(routes.includes("GET /api/search/history"));
  assert.ok(routes.includes("POST /api/search/history"));
  assert.ok(routes.includes("DELETE /api/search/history"));
  assert.ok(routes.includes("DELETE /api/search/history/:historyId"));
});

test("search and scan have independent authenticated user quotas", () => {
  const routes = new Map();
  const authenticate = (_req, _res, next) => next();
  const app = {};
  for (const method of ["get", "post", "patch", "delete"]) {
    app[method] = (path, ...handlers) => routes.set(path, handlers);
  }
  registerAppRoutes(app, { authenticate, asyncHandler: (handler) => handler });

  const check = (path, userId) => {
    const [auth, limiter] = routes.get(path);
    assert.equal(auth, authenticate);
    const headers = {};
    let result;
    limiter({ user: { id: userId }, ip: "127.0.0.1" }, {
      set: (name, value) => { headers[name] = value; },
    }, (error) => { result = error; });
    return { headers, result };
  };

  for (const [path, limit] of [["/api/search/users", 20], ["/api/scan/resolve", 10]]) {
    for (let attempt = 0; attempt < limit; attempt += 1) {
      assert.equal(check(path, "first").result, undefined);
    }
    const blocked = check(path, "first");
    assert.equal(blocked.result.status, 429);
    assert.ok(Number(blocked.headers["Retry-After"]) > 0);
    assert.equal(check(path, "second").result, undefined);
  }
  assert.equal(check("/api/search/users/by-friend-code", "first").result.status, 429);
  for (let attempt = 0; attempt < 19; attempt += 1) {
    assert.equal(check("/api/search/users/by-friend-code", "second").result, undefined);
  }
  assert.equal(check("/api/search/users", "second").result.status, 429);
});
