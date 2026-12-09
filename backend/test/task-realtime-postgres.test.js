import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import WebSocket from "ws";

test("task changes are visible only to the owner after commit", {
  skip: process.env.RUN_TASK_REALTIME_POSTGRES !== "1",
  timeout: 15_000,
}, async t => {
  const target = new URL(process.env.DATABASE_URL || "");
  assert.ok(["localhost", "127.0.0.1", "postgres"].includes(target.hostname));
  assert.match(target.pathname, /_migration_test$/);
  const { createRealtimeGateway } = await import("../src/realtime-gateway.js");
  const { createTaskRealtimeListener } = await import("../src/task-realtime-listener.js");
  const writer = new pg.Client({ connectionString: target.href });
  await writer.connect();
  const server = createServer();
  const owner = randomUUID();
  const other = randomUUID();
  const task = randomUUID();
  const workspace = randomUUID();
  const sessions = new Set([owner, other]);
  const gateway = createRealtimeGateway(server, {
    authenticateSession: async sessionId => sessions.has(sessionId) && ({ sessionId, user: { id: sessionId } }),
    getActiveSessions: async ids => new Set(ids.filter(id => sessions.has(id))),
    loadPresenceUser: async () => null,
  });
  const listener = createTaskRealtimeListener({
    sendRealtimeToUser: gateway.sendRealtimeToUser,
    setTaskEventsAvailable: gateway.setTaskEventsAvailable,
  });
  t.after(async () => {
    await listener.close();
    await gateway.close();
    await new Promise(resolve => server.close(resolve));
    await writer.query("ROLLBACK");
    await writer.query("DELETE FROM users WHERE id = $1", [owner]);
    await writer.end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const connect = async id => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime`, [`miaoxun.auth.${id}`]);
    const frames = [];
    socket.on("message", body => frames.push(JSON.parse(body)));
    await once(socket, "message");
    return { socket, frames };
  };
  const ownerSocket = await connect(owner);
  const otherSocket = await connect(other);
  assert.equal(ownerSocket.frames[0].type, "connection.ready");
  assert.equal(ownerSocket.frames[0].events, undefined);
  const capability = once(ownerSocket.socket, "message");
  listener.start();
  await capability;
  assert.deepEqual(ownerSocket.frames.at(-1).events, ["tasks.changed", "workspaces.changed"]);

  const waitForEvents = async count => {
    const take = () => ownerSocket.frames.filter(frame => frame.type.endsWith(".changed") && frame.revision);
    const deadline = Date.now() + 2000;
    while (take().length < count && Date.now() < deadline) await delay(10);
    assert.equal(take().length, count);
    return take();
  };

  await writer.query("BEGIN");
  await writer.query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES ($1,$2,'test-only',$3,$4)",
    [owner, `${owner}@example.invalid`, owner, String(randomInt(100000000000, 999999999999))]);
  await writer.query(`INSERT INTO ai_tasks (id,user_id,kind,agent_id,agent_version,input,idempotency_key,request_hash)
    VALUES ($1,$2,'site_draft','test-agent','1','{}',$3,repeat('a',64))`, [task, owner, task]);
  await writer.query(`INSERT INTO agent_workspaces
    (id,user_id,goal,coordinator_version,source,context_refs,authority,input,limits,deadline_at,idempotency_key,request_hash)
    VALUES ($1,$2,'test goal','1','{"page":"miao","module":null}','[]','{}','{}','{"deadlineSeconds":60}',
      clock_timestamp() + interval '1 minute',$3,repeat('b',64))`, [workspace, owner, workspace]);
  await writer.query(`INSERT INTO agent_workspace_rounds
    (workspace_id,user_id,round_number,instruction,status) VALUES ($1,$2,1,'test goal','queued')`, [workspace, owner]);
  await delay(80);
  await waitForEvents(0);
  await writer.query("COMMIT");
  assert.deepEqual(await waitForEvents(2), [
    { type: "tasks.changed", taskId: task, revision: 1 },
    { type: "workspaces.changed", workspaceId: workspace, revision: 1 },
  ]);

  await writer.query("BEGIN");
  await writer.query("UPDATE ai_tasks SET revision = 2, status = 'failed', phase = 'failed' WHERE id = $1", [task]);
  await writer.query("UPDATE agent_workspaces SET revision = 2, status = 'cancelled' WHERE id = $1", [workspace]);
  await writer.query("ROLLBACK");
  await writer.query("UPDATE ai_tasks SET revision = 3, status = 'cancelled', phase = 'cancelled' WHERE id = $1", [task]);
  await writer.query("UPDATE agent_workspaces SET revision = 3, status = 'failed' WHERE id = $1", [workspace]);
  assert.deepEqual((await waitForEvents(4)).slice(2), [
    { type: "tasks.changed", taskId: task, revision: 3 },
    { type: "workspaces.changed", workspaceId: workspace, revision: 3 },
  ]);
  assert.deepEqual(otherSocket.frames.map(frame => frame.type), ["connection.ready", "connection.events.changed"]);
  await writer.query("UPDATE ai_tasks SET revision = revision WHERE id = $1", [task]);
  await delay(80);
  await waitForEvents(4);

  const unavailable = once(ownerSocket.socket, "message");
  await listener.close();
  await unavailable;
  assert.deepEqual(ownerSocket.frames.at(-1), { type: "connection.events.changed", events: [] });
});
