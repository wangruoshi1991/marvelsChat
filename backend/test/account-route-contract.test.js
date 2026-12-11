import assert from "node:assert/strict";
import test from "node:test";

import { registerAccountRoutes } from "../src/routes/account-routes.js";

test("account deletion route is authenticated and requires explicit confirmation", async () => {
  let route = null;
  const authenticate = (_req, _res, next) => next();
  const app = {
    patch: () => {},
    delete: (path, ...handlers) => {
      route = { path, handlers };
    },
  };
  const calls = [];
  const events = [];
  registerAccountRoutes(app, {
    authenticate,
    asyncHandler: (handler) => handler,
    sendRealtimeToUser: (userId, event) => events.push({ userId, event }),
    service: {
      deleteAccount: async (input) => {
        calls.push(input);
        return { deleted: true, changedGroupUserIds: ["group-peer"] };
      },
    },
  });

  assert.equal(route.path, "/api/account");
  assert.equal(route.handlers[0], authenticate);
  const handler = route.handlers.at(-1);
  const response = {
    json: (body) => {
      response.body = body;
    },
  };
  await assert.rejects(
    () => handler(
      { body: { password: "Password1", confirmation: "wrong" }, user: { id: "user-1" } },
      response,
    ),
    (error) => error?.name === "ZodError",
  );
  assert.deepEqual(events, []);
  await handler(
    { body: { password: "Password1", confirmation: "DELETE" }, user: { id: "user-1" } },
    response,
  );

  assert.deepEqual(calls, [{ userId: "user-1", password: "Password1" }]);
  assert.deepEqual(response.body, { data: { deleted: true } });
  assert.deepEqual(events, [{ userId: "group-peer", event: { type: "threads.changed" } }]);
});

test("password change uses the authenticated account and current session after validation", async () => {
  let route;
  const authenticate = () => {};
  const calls = [];
  registerAccountRoutes({
    delete: () => {},
    patch: (path, ...handlers) => { route = { path, handlers }; },
  }, {
    authenticate,
    asyncHandler: handler => handler,
    service: { updatePassword: async input => { calls.push(input); return { changed: true }; } },
  });
  assert.equal(route.path, "/api/account/password");
  assert.equal(route.handlers[0], authenticate);
  assert.equal(typeof route.handlers[1], "function");
  const submit = body => route.handlers.at(-1)({ body, user: { id: "user-1" }, sessionId: "session-1" }, {
    json: response => assert.deepEqual(response, { data: { changed: true } }),
  });
  for (const body of [
    { currentPassword: "Existing9", newPassword: "weak" },
    { currentPassword: "Existing9", newPassword: "Existing9" },
    { currentPassword: "Existing9", newPassword: "A Different8", userId: "other" },
  ]) {
    await assert.rejects(() => submit(body), { name: "ZodError" });
  }
  assert.deepEqual(calls, []);
  await submit({ currentPassword: "Existing9", newPassword: "A Different8" });
  assert.deepEqual(calls, [{ currentPassword: "Existing9", newPassword: "A Different8", userId: "user-1", sessionId: "session-1" }]);
});
