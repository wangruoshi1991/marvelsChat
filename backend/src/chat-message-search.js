import { createHash } from "node:crypto";
import { z } from "zod";
import { historyTimestampSql, ordinaryHistoryThreadSql } from "./chat-message-history.js";
import { withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { publicMessage } from "./public-message.js";
import { mapMessage } from "./repository-mappers.js";
import { blockedChatReplySql, visibleChatMessageSql, visibleChatThreadSql } from "./social-block-access.js";

const cursorDate = z.iso.datetime({ precision: 6 }).refine((date) => !date.startsWith("0000-"));
const cursorRevision = z.int().nonnegative();
const messageCursor = z.tuple([z.literal(2), z.string(), cursorRevision, cursorDate, z.uuid()]);
const senderCursor = z.tuple([z.literal(2), z.string(), cursorRevision, z.uuid()]);
const legacyMessageCursor = z.tuple([z.literal(1), z.string(), cursorDate, z.uuid()]);
const uuidPattern = "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

const visibleMessages = `m.thread_id = ? AND m.history_revision = ? AND m.user_id = ?
  AND m.deleted_at IS NULL AND m.recalled_at IS NULL
  AND ${visibleChatMessageSql("m")}
  AND m.sender_type <> 'agent'
  AND m.metadata -> 'workspaceContext' ->> 'nodeId' IS NULL
  AND m.metadata -> 'agentWorkspace' ->> 'id' IS NULL`;
const senderIdSql = "lower(m.metadata ->> 'senderUserId')";
const imageMessages = `${visibleMessages} AND m.metadata -> 'mergedForward' IS NULL
  AND m.metadata -> 'attachments' @> '[{"kind":"image"}]'::jsonb`;

const cursorScope = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("base64url");
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function decode(cursor, schema, scope, legacyScope) {
  if (!cursor) return null;

  try {
    const payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const parsed = schema.safeParse(payload);
    if (parsed.success && parsed.data[1] === scope) return parsed.data.slice(2);
    if (legacyScope) {
      const legacy = legacyMessageCursor.safeParse(payload);
      if (legacy.success && legacy.data[1] === legacyScope) return [0, ...legacy.data.slice(2)];
    }
  } catch {
    // Malformed cursors and cursors for different filters have the same response.
  }
  throw new HttpError(400, "Invalid message search cursor");
}

function validateGeneration(cursor, historyRevision) {
  if (cursor && cursor[0] !== historyRevision) {
    throw new HttpError(409, "Chat history has changed", { code: "CHAT_HISTORY_CHANGED" });
  }
}

function withSearchSnapshot(userId, threadId, read) {
  return withTransaction(async (connection) => {
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await connection.query("SET LOCAL statement_timeout = '1500ms'");
    const [thread] = await connection.query(
      `SELECT t.id, t.kind, t.history_revision FROM chat_threads t
      WHERE t.user_id = ? AND t.id = ? AND ${ordinaryHistoryThreadSql}
        AND ${visibleChatThreadSql("t")}`,
      [userId, threadId],
    );
    if (!thread) throw new HttpError(404, "Thread not found");
    return read(connection, thread, Number(thread.history_revision));
  }).catch((error) => {
    if (error.code === "57014") {
      throw new HttpError(503, "Message search timed out", { code: "CHAT_SEARCH_TIMEOUT" });
    }
    throw error;
  });
}

export function searchChatMessages({
  userId, threadId, q, startAt, endBefore, senderUserId, attachmentKind, cursor, limit,
}) {
  const scope = cursorScope("messages", userId, threadId, q, startAt, endBefore, senderUserId, attachmentKind);
  const legacyScope = q && !startAt && !endBefore && !senderUserId && !attachmentKind
    ? cursorScope(userId, threadId, q)
    : undefined;
  return withSearchSnapshot(userId, threadId, async (connection, thread, revision) => {
    if (senderUserId && thread.kind !== "group") {
      throw new HttpError(400, "Sender filtering is available for group conversations");
    }
    const before = decode(cursor, messageCursor, scope, legacyScope);
    validateGeneration(before, revision);
    const rows = await connection.query(
      `SELECT m.*, ${blockedChatReplySql("m")}, ${historyTimestampSql("m.created_at")} AS cursor_created_at
      FROM chat_messages m WHERE ${visibleMessages}
      ${q ? "AND strpos(lower(m.content), lower(?::text)) > 0" : ""}
      ${startAt ? "AND m.created_at >= ?::timestamptz" : ""}
      ${endBefore ? "AND m.created_at < ?::timestamptz" : ""}
      ${senderUserId ? `AND m.sender_type = 'user' AND ${senderIdSql} = ?` : ""}
      ${attachmentKind ? `AND m.metadata -> 'mergedForward' IS NULL AND EXISTS (
        SELECT 1 FROM chat_attachment_references r
        JOIN chat_attachments a ON a.id = r.attachment_id
        WHERE r.message_id = m.id AND a.kind = ? AND a.content IS NOT NULL
          AND m.metadata -> 'attachments' @> jsonb_build_array(jsonb_build_object('id', a.id::text, 'kind', a.kind))
      )` : ""}
      ${before ? "AND (m.created_at, m.id) < (?::timestamptz, ?::char(36))" : ""}
      ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
      [thread.id, revision, userId, ...[q, startAt, endBefore, senderUserId, attachmentKind].filter(Boolean),
        ...(before ? before.slice(1) : []), limit + 1],
    );
    const last = rows[limit - 1];
    return {
      items: rows.slice(0, limit).map(mapMessage).map(publicMessage),
      nextCursor: rows.length > limit ? encode([2, scope, revision, last.cursor_created_at, last.id]) : null,
    };
  });
}

export function listChatImages({ userId, threadId, around, direction, cursor, limit }) {
  const scopeFor = (side) => cursorScope("chat-images", userId, threadId, side);
  const encodeBoundary = (side, historyRevision, row) =>
    encode([2, scopeFor(side), historyRevision, row.cursor_created_at, row.id]);
  const boundary = cursor ? decode(cursor, messageCursor, scopeFor(direction)) : null;
  return withSearchSnapshot(userId, threadId, async (connection, thread, revision) => {
    validateGeneration(boundary, revision);
    const scopeArgs = [thread.id, revision, userId];
    const readImages = async ({ side, target, count }) => {
      const order = side === "older" ? "DESC" : "ASC";
      const comparison = side === "older" ? "<" : ">";
      const isAnchor = side === "anchor";
      return connection.query(
        `SELECT m.id, ${historyTimestampSql("m.created_at")} AS cursor_created_at, photos.images
          FROM chat_messages m
          CROSS JOIN LATERAL (
            SELECT jsonb_agg(jsonb_build_object(
              'id', a.id, 'kind', a.kind, 'filename', a.filename, 'title', a.title,
              'mimeType', a.mime_type, 'byteSize', a.byte_size, 'durationMs', NULL,
              'downloadPath', '/api/chat-attachments/' || a.id || '/content', 'data', '{}'::jsonb
            ) ORDER BY photo.ordinality) AS images
            FROM jsonb_array_elements(CASE
              WHEN jsonb_typeof(m.metadata -> 'attachments') = 'array'
              THEN m.metadata -> 'attachments' ELSE '[]'::jsonb END)
                WITH ORDINALITY AS photo(item, ordinality)
            JOIN chat_attachment_references r ON r.message_id = m.id
            JOIN chat_attachments a ON a.id = r.attachment_id
              AND a.id::text = photo.item ->> 'id'
            WHERE photo.ordinality <= 6 AND photo.item ->> 'kind' = 'image'
              AND a.kind = 'image' AND a.content IS NOT NULL
          ) photos
          WHERE ${imageMessages} AND photos.images IS NOT NULL
            ${isAnchor
              ? "AND m.id = ?"
              : `AND (m.created_at, m.id) ${comparison} (?::timestamptz, ?::char(36))`}
          ORDER BY m.created_at ${order}, m.id ${order} LIMIT ?`,
        [...scopeArgs, ...target, count],
      );
    };
    const project = row => ({ messageId: row.id, images: row.images });
    const readPage = async (side, target) => {
      const rows = await readImages({ side, target, count: limit + 1 });
      const page = rows.slice(0, limit);
      const nextCursor = rows.length > limit
        ? encodeBoundary(side, revision, page.at(-1))
        : null;
      if (side === "older") page.reverse();
      return { items: page.map(project), nextCursor };
    };
    if (boundary) {
      const page = await readPage(direction, boundary.slice(1));
      return { ...page, historyRevision: revision };
    }
    const [anchor] = await readImages({ side: "anchor", target: [around], count: 1 });
    if (!anchor) throw new HttpError(404, "Image message not found", { code: "CHAT_IMAGE_ORIGIN_UNAVAILABLE" });
    const target = [anchor.cursor_created_at, anchor.id];
    const older = await readPage("older", target);
    const newer = await readPage("newer", target);
    return {
      items: [...older.items, project(anchor), ...newer.items],
      olderCursor: older.nextCursor,
      newerCursor: newer.nextCursor,
      historyRevision: revision,
    };
  });
}

export function listChatSearchSenders({ userId, threadId, q, cursor, limit }) {
  const scope = cursorScope("senders", userId, threadId, q);
  return withSearchSnapshot(userId, threadId, async (connection, thread, revision) => {
    if (thread.kind !== "group") throw new HttpError(404, "Thread not found");
    const after = decode(cursor, senderCursor, scope);
    validateGeneration(after, revision);
    const rows = await connection.query(
      `SELECT s.sender_id, s.sender_name FROM (
        SELECT DISTINCT ON (${senderIdSql}) ${senderIdSql} AS sender_id, m.sender_name
        FROM chat_messages m WHERE ${visibleMessages}
          AND m.sender_type = 'user' AND ${senderIdSql} ~ ?
          AND btrim(m.sender_name) <> ''
          ${after ? `AND ${senderIdSql} > ?` : ""}
        ORDER BY ${senderIdSql}, m.created_at DESC, m.id DESC
      ) s
      ${q ? "WHERE strpos(lower(s.sender_name), lower(?::text)) > 0" : ""}
      ORDER BY s.sender_id LIMIT ?`,
      [thread.id, revision, userId, uuidPattern, ...(after ? [after[1]] : []), ...(q ? [q] : []), limit + 1],
    );
    return {
      items: rows.slice(0, limit).map(row => ({
        userId: row.sender_id,
        displayName: row.sender_name,
      })),
      nextCursor: rows.length > limit ? encode([2, scope, revision, rows[limit - 1].sender_id]) : null,
    };
  });
}
