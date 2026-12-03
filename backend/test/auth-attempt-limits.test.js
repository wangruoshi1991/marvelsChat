import assert from "node:assert/strict";
import test from "node:test";
import { authIpLimit, createAccountAttemptLimiter } from "../src/auth-attempt-limits.js";
import { createAvatar3dSessionService } from "../src/avatar-3d-session.js";
import { registerAuthRoutes, verifyLoginCredentials } from "../src/routes/auth-routes.js";
import { registerAvatar3dRoutes } from "../src/routes/avatar-3d-routes.js";

test("registration and both password login routes share the per-IP quota", () => {
  const routes = new Map();
  const app = {};
  for (const method of ["get", "post", "patch", "delete"]) {
    app[method] = (path, ...handlers) => routes.set(`${method} ${path}`, handlers);
  }
  const asyncHandler = (handler) => handler;
  registerAuthRoutes(app, { authenticate() {}, asyncHandler });
  registerAvatar3dRoutes(app, { asyncHandler });
  const [login] = routes.get("post /api/auth/login");
  const [register] = routes.get("post /api/auth/register");
  const [, avatar] = routes.get("post /api/avatar-3d/session");
  assert.equal(login, authIpLimit);
  assert.equal(register, login);
  assert.equal(avatar, login);
  const attempt = (limiter, ip, identifier) => {
    const headers = {};
    let result;
    limiter({ ip, body: { identifier } }, {
      set: (name, value) => { headers[name] = value; },
    }, (error) => { result = error; });
    return { headers, result };
  };

  for (let index = 0; index < 20; index += 1) {
    assert.equal(attempt([login, register, avatar][index % 3], "192.0.2.10", `account-${index}`).result, undefined);
  }
  const blocked = attempt(avatar, "192.0.2.10", "another-account");
  assert.equal(blocked.result.status, 429);
  assert.ok(Number(blocked.headers["Retry-After"]) > 0);
  assert.equal(attempt(login, "192.0.2.11", "another-account").result, undefined);
});

test("password entry points share one account lock across aliases and IPs, with one hour from the trigger", async () => {
  const hour = 60 * 60 * 1000;
  let time = 0;
  const check = createAccountAttemptLimiter({ now: () => time });
  const user = { id: "one-user", status: "active", password_hash: "stored" };
  const credentials = (identifier) => ({ identifier, password: "test" });
  const findUser = async () => user;
  let verifications = 0;
  const verify = async () => { verifications += 1; return false; };
  const avatar = createAvatar3dSessionService({ findUser, verifyPassword: verify });
  const checkAccount = (ip) => (id) => {
    const until = check(id, ip);
    if (until !== null) throw Object.assign(new Error("locked"), { status: 429, until });
  };

  for (let index = 0; index < 10; index += 1) {
    await assert.rejects(
      verifyLoginCredentials(credentials("nickname"), { findUser, verify, checkAccount: checkAccount("192.0.2.20") }),
      { status: 401 },
    );
  }
  time = hour - 5000;
  await assert.rejects(avatar.createAvatarWebSession(credentials("email@example.invalid"), {
    checkAccount: checkAccount("192.0.2.21"),
  }), { status: 429, until: time + hour });
  const deadline = time + hour;
  time = deadline - 1;
  await assert.rejects(
    verifyLoginCredentials(credentials("phone"), { findUser, verify, checkAccount: checkAccount("192.0.2.22") }),
    { status: 429, until: deadline },
  );
  assert.equal(verifications, 10);
  time = deadline;
  assert.equal(check(user.id, "192.0.2.20"), null);
  assert.equal(check("different-user", "192.0.2.21"), null);
});

test("consistent source and expired attempts do not trigger the distributed account lock", () => {
  const hour = 60 * 60 * 1000;
  let time = 0;
  const check = createAccountAttemptLimiter({ now: () => time });
  for (let index = 0; index < 20; index += 1) {
    assert.equal(check("account", "192.0.2.30"), null);
  }
  time = hour;
  assert.equal(check("account", "192.0.2.31"), null);
});

test("capacity pressure preserves active account locks", () => {
  let time = 0;
  const check = createAccountAttemptLimiter({ now: () => time, maxAccounts: 2 });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(check("locked", "192.0.2.1"), null);
  }
  const expiresAt = check("locked", "192.0.2.2");
  assert.equal(expiresAt, 60 * 60 * 1000);
  for (const account of ["first", "second", "third"]) {
    assert.equal(check(account, "192.0.2.1"), null);
  }
  assert.equal(check("locked", "192.0.2.3"), expiresAt);
  time = expiresAt;
  assert.equal(check("locked", "192.0.2.3"), null);
});
