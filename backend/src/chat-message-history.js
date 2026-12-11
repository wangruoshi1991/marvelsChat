import { createHash } from "node:crypto";
import { z } from "zod";
import { query, withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { blockedChatReplySql, visibleChatMessageSql, visibleChatThreadSql } from "./social-block-access.js";
import { publicMessage } from "./public-message.js";
import { mapMessage } from "./repository-mappers.js";

export const chatHistoryPageSize = 40;
export const chatHistoryMode = z.enum(["windowed"]).optional();
export const chatHistoryQuerySchema = z.object({
  before: z.string().min(1).max(240).regex(/^[A-Za-z0-9_-]+$/).optional(),
  around: z.uuid().optional(),
  limit: z.string().regex(/^[1-9][0-9]?$/).transform(Number).pipe(z.int().max(80))
    .optional().transform((limit) => limit ?? chatHistoryPageSize),
}).strict().refine(({ before, around }) => !(before && around), {
  message: "Choose a history cursor or a target message",
});

export const ordinaryHistoryThreadSql = `t.agent_id IS NULL AND (
  (t.kind = 'direct' AND t.peer_user_id IS NOT NULL) OR
  (t.kind = 'group' AND t.group_id IS NOT NULL)
)`;
export const historyTimestampSql = (value) =>
  `to_char(${value} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
export const historyCreatedAtColumn = `${historyTimestampSql("created_at")} AS timeline_created_at`;

const cursorPayload = z.tuple([
  z.literal(1),
  z.string(),
  z.int().nonnegative(),
  z.iso.datetime({ precision: 6 }).refine((date) => !date.startsWith("0000-")),
  z.uuid(),
]);

function decodeCursor(cursor, scope) {
  try {
    const [, cursorScope, historyRevision, createdAt, id] = cursorPayload.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    if (cursorScope === scope) return { historyRevision, createdAt, id };
  } catch {
    // Treat malformed input and cursors from a different account identically.
  }
  throw new HttpError(400, "Invalid chat history cursor");
}

export function mapTimelineMessage(row) {
  const message = mapMessage(row);
  if (!row.timeline_created_at || !message.recalledAt) return message;

  const { senderUserId, groupId, groupModeratedRecall } = message.metadata ?? {};
  return {
    ...message,
    content: "",
    metadata: {
      senderUserId,
      ...(groupModeratedRecall === true ? { groupId, groupModeratedRecall } : {}),
    },
  };
}

async function historyRows(connection, thread, direction, boundary, limit) {
  const descending = direction === "earlier";
  const order = descending ? "DESC" : "ASC";
  const comparator = descending ? (boundary?.inclusive ? "<=" : "<") : ">";
  return connection.query(
    `SELECT m.*, ${blockedChatReplySql("m")}, ${historyTimestampSql("m.created_at")} AS timeline_created_at
    FROM chat_messages m
    WHERE m.thread_id = ? AND m.history_revision = ? AND m.deleted_at IS NULL
      AND ${visibleChatMessageSql("m")}
      ${boundary ? `AND (m.created_at, m.id) ${comparator} (?::timestamptz, ?::char(36))` : ""}
    ORDER BY m.created_at ${order}, m.id ${order}
    LIMIT ?`,
    [thread.id, thread.history_revision, ...(boundary ? [boundary.createdAt, boundary.id] : []), limit],
  );
}

export async function listChatHistory({ userId, threadId, before, around, limit }) {
  const scope = createHash("sha256").update(JSON.stringify([userId, threadId])).digest("base64url");
  const cursor = before ? decodeCursor(before, scope) : null;
  return withTransaction(async (connection) => {
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await connection.query("SET LOCAL statement_timeout = '1500ms'");
    const [thread] = await connection.query(
      `SELECT t.id, t.history_revision FROM chat_threads t
      WHERE t.user_id = ? AND t.id = ? AND ${ordinaryHistoryThreadSql}
        AND ${visibleChatThreadSql("t")}`,
      [userId, threadId],
    );
    if (!thread) throw new HttpError(404, "Thread not found");

    const historyRevision = Number(thread.history_revision);
    if (cursor && cursor.historyRevision !== historyRevision) {
      throw new HttpError(409, "Chat history has changed", { code: "CHAT_HISTORY_CHANGED" });
    }

    let boundary = cursor;
    let newer = [];
    if (around) {
      const [target] = await connection.query(
        `SELECT m.id, ${historyTimestampSql("m.created_at")} AS created_at
        FROM chat_messages m
        WHERE m.thread_id = ? AND m.id = ? AND m.history_revision = ?
          AND m.deleted_at IS NULL AND m.recalled_at IS NULL AND ${visibleChatMessageSql("m")}`,
        [threadId, around, historyRevision],
      );
      if (!target) throw new HttpError(404, "Message not found");
      boundary = { id: target.id, createdAt: target.created_at, inclusive: true };
      newer = await historyRows(connection, thread, "later", boundary, limit + 1);
    }

    const older = await historyRows(connection, thread, "earlier", boundary, limit + 1);
    const newerCount = Math.min(newer.length, Math.max(Math.floor((limit - 1) / 2), limit - older.length));
    const olderCount = Math.min(older.length, limit - newerCount);
    const oldest = older[olderCount - 1];
    return {
      items: [...older.slice(0, olderCount).reverse(), ...newer.slice(0, newerCount)]
        .map(mapTimelineMessage).map(publicMessage),
      nextCursor: older.length > olderCount
        ? Buffer.from(JSON.stringify([1, scope, historyRevision, oldest.timeline_created_at, oldest.id])).toString("base64url")
        : null,
      historyRevision,
      ...(around ? { hasNewer: newer.length > newerCount } : {}),
    };
  }).catch((error) => {
    if (error.code === "57014") {
      throw new HttpError(503, "Chat history timed out", { code: "CHAT_HISTORY_TIMEOUT" });
    }
    throw error;
  });
}

function groupMessages(rows) {
  const groups = {};
  const updates = {};
  for (const row of rows) {
    const target = row.history_update ? updates : groups;
    (target[row.thread_id] ??= []).push(mapTimelineMessage(row));
  }
  return { messagesByThread: groups, updatedMessagesByThread: updates };
}

// Legacy callers still request full histories. Updated rows are kept separate
// so an old recall outside a loaded window cannot create a gap in the timeline.
export async function listWindowedMessagesForThreads(userId, threadIds = null, updatedAfter = null, { includeOrdinary = true } = {}) {
  if (threadIds?.length === 0) return { messagesByThread: {}, updatedMessagesByThread: {} };

  const args = [userId, ...(threadIds ? [threadIds] : [])];
  if (!includeOrdinary) {
    const rows = await query(`SELECT m.*, false AS blocked_reply, NULL::text AS timeline_created_at, false AS history_update
      FROM chat_threads t JOIN chat_messages m ON m.thread_id = t.id
      WHERE t.user_id = ? ${threadIds ? "AND t.id = ANY(?::bpchar[])" : ""}
        AND NOT (${ordinaryHistoryThreadSql}) AND m.deleted_at IS NULL
        AND ${visibleChatThreadSql("t")}
      ORDER BY m.created_at ASC, m.id ASC`, args);
    return groupMessages(rows);
  }
  const ordinaryVisibility = `m.thread_id = t.id AND m.history_revision = t.history_revision
    AND m.deleted_at IS NULL AND ${visibleChatMessageSql("m")}`;
  const rows = await query(
    `WITH owned_threads AS MATERIALIZED (
      SELECT t.id, t.history_revision, (${ordinaryHistoryThreadSql}) AS ordinary
      FROM chat_threads t WHERE t.user_id = ? AND ${visibleChatThreadSql("t")}
        ${threadIds ? "AND t.id = ANY(?::bpchar[])" : ""}
    )
    ${updatedAfter ? `, boundary AS (SELECT ?::timestamptz - INTERVAL '5 seconds' AS since)` : ""}
    SELECT m.*, false AS blocked_reply, NULL::text AS timeline_created_at, false AS history_update
    FROM owned_threads t JOIN chat_messages m ON m.thread_id = t.id
    WHERE NOT t.ordinary AND m.deleted_at IS NULL
    UNION ALL
    SELECT recent.*, ${blockedChatReplySql("recent")}, ${historyTimestampSql("recent.created_at")} AS timeline_created_at, false AS history_update
    FROM owned_threads t ${updatedAfter ? "CROSS JOIN boundary" : ""}
    CROSS JOIN LATERAL (
      SELECT m.* FROM chat_messages m WHERE ${ordinaryVisibility}
        ${updatedAfter ? "AND m.created_at >= boundary.since" : ""}
      ORDER BY m.created_at DESC, m.id DESC
      ${updatedAfter ? "" : `LIMIT ${chatHistoryPageSize}`}
    ) recent WHERE t.ordinary
    ${updatedAfter ? `
    UNION ALL
    SELECT changed.*, ${blockedChatReplySql("changed")}, ${historyTimestampSql("changed.created_at")} AS timeline_created_at, true AS history_update
    FROM owned_threads t CROSS JOIN boundary
    CROSS JOIN LATERAL (
      SELECT m.* FROM (
        SELECT m.id FROM chat_messages m
        WHERE ${ordinaryVisibility} AND m.created_at < boundary.since AND m.recalled_at >= boundary.since
        UNION
        SELECT m.id FROM chat_messages m
        WHERE ${ordinaryVisibility} AND m.created_at < boundary.since
          AND m.metadata -> 'replyTo' ->> 'recalledAt' >=
            to_char(boundary.since AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) changes JOIN chat_messages m USING (id)
    ) changed WHERE t.ordinary` : ""}
    ORDER BY created_at ASC, id ASC`,
    updatedAfter ? [...args, updatedAfter] : args,
  );
  return groupMessages(rows);
}
