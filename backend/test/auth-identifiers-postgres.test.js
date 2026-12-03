import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { closeDatabase, query } from "../src/db.js";
import { findUserByLoginIdentifier } from "../src/repositories.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { registerAuthRoutes } from "../src/routes/auth-routes.js";

test("login selects a single account by identifier priority and registration rejects existing identifiers", {
  skip: process.env.RUN_AUTH_IDENTIFIERS_POSTGRES !== "1" && "Requires an isolated loopback migration test database",
}, async (t) => {
  const database = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  assert.match(database.pathname, /_migration_test$/);
  const userIds = [];
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try { await query("DELETE FROM users WHERE id = ANY(?::bpchar[])", [userIds]); }
    finally { await closeDatabase(); }
  });

  async function insertUser(displayName, { email, phone, loginName } = {}) {
    const id = randomUUID();
    userIds.push(id);
    await query(`INSERT INTO users (id, email, phone_number, login_name, password_hash, display_name, ai_id)
      VALUES (?, ?, ?, ?, 'test', ?, ?)`,
    [id, email ?? `${id}@identifiers.example.invalid`, phone, loginName, displayName, String(728193640000 + userIds.length)]);
    return id;
  }

  const email = "priority@example.invalid";
  const phone = "13989125670";
  const loginName = "priority-login";
  await insertUser(email, { loginName: phone });
  await insertUser(phone, { loginName: email });
  await insertUser(loginName);
  const canonical = await insertUser("Account QA", { email, phone, loginName });

  for (const identifier of [email.toUpperCase(), phone, "139 8912-5670", loginName, "account qa"]) {
    assert.equal((await findUserByLoginIdentifier(identifier)).id, canonical);
  }
  const nicknameWithDigits = await insertUser(`QA ${phone}`);
  assert.equal((await findUserByLoginIdentifier(`QA ${phone}`)).id, nicknameWithDigits);

  await insertUser("Identifier owner", {
    email: "reserved@example.invalid", phone: "13989125671", loginName: "reserved-login",
  });
  const app = express();
  app.use(express.json());
  registerAuthRoutes(app, {
    authenticate: (_req, _res, next) => next(),
    asyncHandler: (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next),
  });
  app.use(createRequestErrorHandler({ logger: { error() {} } }));
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });

  for (const displayName of ["RESERVED@example.invalid", "13989125671", "Reserved-Login"]) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactType: "email", email: `${randomUUID()}@registration.example.invalid`,
        displayName, password: "ExamplePassword1" }),
    });
    assert.equal(response.status, 409);
    assert.match(await response.text(), /Display name already in use/);
  }
});
