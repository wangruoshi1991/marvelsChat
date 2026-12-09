import { createDatabaseListenerClient } from "./db.js";

const channel = "miaoxun_task_changes";
const capabilityQuery = `SELECT
  EXISTS (SELECT 1 FROM pg_listening_channels() AS channel(name) WHERE channel.name = $1)
  AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('ai_tasks')
    AND tgname = 'trg_ai_tasks_realtime_change' AND tgenabled IN ('O', 'A'))
  AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('agent_workspaces')
    AND tgname = 'trg_agent_workspaces_realtime_change' AND tgenabled IN ('O', 'A'))
    AS available`;

function parseNotification(notification) {
  if (notification.channel !== channel) return null;
  try {
    const { type, userId, id, revision } = JSON.parse(notification.payload);
    if (typeof userId !== "string" || !userId || typeof id !== "string" || !id ||
        !Number.isSafeInteger(revision) || revision < 1) return null;
    if (type === "tasks.changed") return { userId, event: { type, taskId: id, revision } };
    if (type === "workspaces.changed") return { userId, event: { type, workspaceId: id, revision } };
  } catch {
    return null;
  }
  return null;
}

export function createTaskRealtimeListener({
  sendRealtimeToUser,
  setTaskEventsAvailable,
  createClient = createDatabaseListenerClient,
  retryMs = 3000,
  probeMs = 30_000,
  logger = console,
}) {
  let client = null;
  let timer = null;
  let check = null;
  let disconnect = null;
  let closePromise = null;
  let available = false;
  let reportedFailure = false;

  const publishAvailability = (next) => {
    if (available === next) return;
    available = next;
    setTaskEventsAvailable(next);
  };

  const reportFailure = () => {
    if (reportedFailure || closePromise) return;
    reportedFailure = true;
    logger.error(JSON.stringify({ type: "task_realtime_listener_unavailable" }));
  };

  const schedule = () => {
    if (closePromise || check) return;
    clearTimeout(timer);
    timer = setTimeout(start, available ? probeMs : retryMs);
    timer.unref();
  };

  const retire = (connection) => {
    if (client !== connection) return;
    client = null;
    publishAvailability(false);
    disconnect = connection.end().catch(reportFailure);
  };

  const connect = (connection) => {
    const lost = () => {
      if (client !== connection) return;
      reportFailure();
      retire(connection);
      schedule();
    };
    connection.on("error", lost);
    connection.on("end", lost);
    connection.on("notification", notification => {
      if (client !== connection || !available) return;
      const message = parseNotification(notification);
      if (message) sendRealtimeToUser(message.userId, message.event);
    });
  };

  const refresh = async () => {
    let connection = client;
    try {
      if (!connection) {
        await disconnect;
        if (closePromise) return;
        connection = client = createClient();
        connect(connection);
        await connection.connect();
        if (connection !== client) return;
        await connection.query(`LISTEN ${channel}`);
      }
      if (connection !== client) return;
      const { rows } = await connection.query(capabilityQuery, [channel]);
      if (connection !== client) return;
      reportedFailure = false;
      publishAvailability(rows[0]?.available === true);
    } catch {
      if (connection !== client || closePromise) return;
      reportFailure();
      if (connection) retire(connection);
    }
  };

  function start() {
    if (closePromise || check) return;
    clearTimeout(timer);
    check = refresh().finally(() => {
      check = null;
      schedule();
    });
  }

  function close() {
    if (closePromise) return closePromise;
    closePromise = Promise.resolve().then(async () => {
      clearTimeout(timer);
      if (client) retire(client);
      await check;
      await disconnect;
    });
    return closePromise;
  }

  return { start, close };
}
