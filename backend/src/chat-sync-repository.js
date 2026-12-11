import { createHash } from "node:crypto";
import {
  historyTimestampSql,
  mapTimelineMessage,
  ordinaryHistoryThreadSql,
} from "./chat-message-history.js";
import { query, withTransaction } from "./db.js";
import { config } from "./config.js";
import { HttpError } from "./http-error.js";
import { blockedChatReplySql, visibleChatMessageSql, visibleChatThreadSql } from "./social-block-access.js";

const pageSize = 100;
const xidMax = (1n << 64n) - 1n;
const cursorVersion = 1;
const cursorEpoch = createHash("sha256").update(config.chatSyncCursorEpoch).digest("base64url");
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const sources = [
  { table: "chat_messages", stamp: "sync_created_xid" },
  { table: "chat_messages", stamp: "sync_changed_xid" },
  { table: "chat_threads", stamp: "sync_history_xid" },
];
const safeFenceSql = `SELECT pg_snapshot_xmin(snapshot)::text AS fence,
  pg_snapshot_xmax(snapshot)::text AS upper FROM (SELECT pg_current_snapshot() AS snapshot) current`;

const accountScope = (userId) => createHash("sha256")
  .update(JSON.stringify(["chat-sync", userId])).digest("base64url");
const accountEpoch = (revision) => revision && revision !== "0"
  ? createHash("sha256").update(JSON.stringify([cursorEpoch, "block-revision", revision])).digest("base64url")
  : cursorEpoch;

function isXid(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,19}$/.test(value)) return false;
  const xid = BigInt(value);
  return xid >= 3n && xid <= xidMax;
}

function encodeCursor(scope, { xid, id = "", kind = -1, through = null }, epoch) {
  return Buffer.from(JSON.stringify([cursorVersion, scope, xid, id, kind, through, epoch]))
    .toString("base64url");
}

function decodeCursor(cursor, expectedScope) {
  try {
    if (typeof cursor !== "string" || cursor.length > 300 || !/^[A-Za-z0-9_-]+$/.test(cursor))
      throw new TypeError();
    const values = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Array.isArray(values) || values.length !== 7) throw new TypeError();
    const [version, scope, xid, id, kind, through, epoch] = values;
    if (version === cursorVersion && scope === expectedScope && isXid(xid) && (
      (id === "" && kind === -1 && through === null) ||
      (typeof id === "string" && uuidPattern.test(id) && Number.isInteger(kind) &&
        kind >= 0 && kind < sources.length && isXid(through) && BigInt(through) > BigInt(xid))
    ) && typeof epoch === "string" && /^[A-Za-z0-9_-]{43}$/.test(epoch)) {
      return { xid, id, kind, through, epoch };
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // Malformed and cross-account continuations share one public failure.
  }
  throw new HttpError(400, "Invalid chat sync cursor", { code: "CHAT_SYNC_CURSOR_INVALID" });
}

export async function openChatSyncCursor(userId) {
  const [{ fence, revision }] = await query(
    `SELECT snapshot.fence, (SELECT block_revision::text FROM users WHERE id = ?) AS revision
     FROM (${safeFenceSql}) snapshot`,
    [userId],
  );
  return encodeCursor(accountScope(userId), { xid: fence }, accountEpoch(revision));
}

// Limit each indexed source before combining them. xid8 sorts numerically;
// serializing the xid as text is only for the JavaScript/JSON boundary.
function selectCandidates(connection, userId, cursor, through) {
  const args = [];
  const branches = sources.map(({ table, stamp }, kind) => {
    const lower = kind > cursor.kind ? ">=" : ">";
    args.push(userId, cursor.xid, cursor.id, through, pageSize + 1);
    return `(SELECT ${stamp} AS xid, id, ${kind} AS kind FROM ${table}
      WHERE user_id = ? AND ${stamp} IS NOT NULL
        AND (${stamp}, id) ${lower} (?::xid8, ?::bpchar) AND ${stamp} < ?::xid8
      ORDER BY ${stamp}, id LIMIT ?)`;
  });
  return connection.query(`SELECT xid::text AS xid, id, kind
    FROM (${branches.join(" UNION ALL ")}) AS candidates
    ORDER BY candidates.xid, id, kind LIMIT ?`, [...args, pageSize + 1]);
}

async function retryAfter(connection, userId, through, fence, upper) {
  const newest = sources.map(({ table, stamp }) => `(
    SELECT ${stamp} FROM ${table} WHERE user_id = ? AND ${stamp} >= ?::xid8
    ORDER BY ${stamp} DESC LIMIT 1)`);
  const args = sources.flatMap(() => [userId, through]);
  const [{ xid }] = await connection.query(`SELECT GREATEST(${newest.join(", ")})::text AS xid`, args);
  // A stamp visible in this snapshot cannot be at or above its exclusive
  // upper bound on the originating cluster. A logical restore can copy such
  // stamps verbatim, so stop instead of scheduling retries forever.
  if (xid && BigInt(xid) >= BigInt(upper))
    throw new HttpError(503, "Chat sync requires database recovery", { code: "CHAT_SYNC_RESTORE_PENDING" });
  if (xid) return BigInt(through) < BigInt(fence) ? 250 : 1500;
}

async function projectCandidates(connection, userId, candidates) {
  const inserted = new Set(candidates.filter(({ kind }) => kind === 0).map(({ id }) => id));
  const changed = candidates.filter(({ kind, id }) => kind === 1 && !inserted.has(id)).map(({ id }) => id);
  const threadIds = new Set(candidates.filter(({ kind }) => kind === 2).map(({ id }) => id));
  const ids = [...inserted, ...changed];
  const messagesByThread = {};
  const updatedMessagesByThread = {};
  const deletedMessageIdsByThread = {};
  if (ids.length) {
    const rows = await connection.query(`SELECT m.*, ${blockedChatReplySql("m")}, ${historyTimestampSql("m.created_at")} AS timeline_created_at
      FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
      WHERE m.user_id = ? AND t.user_id = m.user_id AND m.id = ANY(?::bpchar[])
        AND m.history_revision = t.history_revision AND ${ordinaryHistoryThreadSql}
        AND ${visibleChatThreadSql("t")} AND ${visibleChatMessageSql("m")}
      ORDER BY m.created_at, m.id`, [userId, ids]);
    for (const row of rows) {
      threadIds.add(row.thread_id);
      if (row.deleted_at) {
        (deletedMessageIdsByThread[row.thread_id] ??= []).push(row.id);
      } else {
        const target = inserted.has(row.id) ? messagesByThread : updatedMessagesByThread;
        (target[row.thread_id] ??= []).push(mapTimelineMessage(row));
      }
    }
  }
  return { threadIds: [...threadIds], messagesByThread, updatedMessagesByThread, deletedMessageIdsByThread };
}

export async function readChatSyncPage(userId, cursor) {
  const scope = accountScope(userId);
  const after = decodeCursor(cursor, scope);
  try {
    return await withTransaction(async (connection) => {
      await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      await connection.query("SET LOCAL statement_timeout = '2000ms'");
      const [account] = await connection.query("SELECT block_revision::text AS revision FROM users WHERE id = ?", [userId]);
      const epoch = accountEpoch(account?.revision);
      if (after.epoch !== epoch) {
        throw new HttpError(409, "Chat sync cursor is no longer valid", { code: "CHAT_SYNC_CURSOR_RESET" });
      }
      // A transaction older than xmin has finished, regardless of the order in
      // which writers commit. Leave xmin itself eligible for the next batch.
      const [{ fence, upper }] = await connection.query(safeFenceSql);
      const through = after.through ?? fence;
      if (BigInt(after.xid) > BigInt(fence) || BigInt(through) > BigInt(fence)) {
        throw new HttpError(409, "Chat sync cursor is no longer valid", { code: "CHAT_SYNC_CURSOR_RESET" });
      }
      const candidates = await selectCandidates(connection, userId, after, through);
      const hasMore = candidates.length > pageSize;
      const page = candidates.slice(0, pageSize);
      const nextCursor = encodeCursor(scope, hasMore ? { ...page.at(-1), through } : { xid: through }, epoch);
      const retryAfterMs = hasMore ? undefined : await retryAfter(connection, userId, through, fence, upper);
      return {
        ...(await projectCandidates(connection, userId, page)),
        nextCursor,
        hasMore,
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    });
  } catch (error) {
    if (error.code === "57014")
      throw new HttpError(503, "Chat sync timed out", { code: "CHAT_SYNC_TIMEOUT" });
    throw error;
  }
}
