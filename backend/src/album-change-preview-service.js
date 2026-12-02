import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAgent } from "../../agents/registry.js";
import { assertAgentProductEntitlement, agentScopesMatchDeclaration } from "./ai-agent-access.js";
import { activeRealtimeSessionFilter } from "./auth.js";
import { validateContentSourceMessages } from "./chat-content-provenance.js";
import { config } from "./config.js";
import { withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { stationMediaTagsSchema } from "./schemas.js";
import { hashSiteDocumentValue } from "./site-document-repository.js";
import {
  updateStationAlbumInTransaction, updateStationMediaAssetInTransaction, updateStationMediaAssetTagsInTransaction,
} from "./station-library-repository.js";

const agentId = "album-manager";
const albumScopes = ["album:read", "album:write"];
const mediaScopes = [...albumScopes, "station:read", "station:write"];
const title = z.string().trim().min(1).max(120).refine(value => !value.includes("\u0000"));
const uuid = z.string().uuid();
const moveSchema = z.object({
  kind: z.literal("move_photo"),
  mediaId: uuid,
  targetAlbumId: uuid.optional(),
  targetAlbumTitle: title.optional(),
}).refine(value => value.targetAlbumId || value.targetAlbumTitle);
const appendSchema = z.object({
  kind: z.literal("append_tags"),
  mediaId: uuid,
  tags: stationMediaTagsSchema.shape.tags.refine(tags => tags.every(tag => !tag.includes("\u0000"))),
});
const revision = z.number().int().positive();
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const timestamp = column => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const entitlement = z.object({
  entitlementId: uuid, productId: uuid, productVersionId: uuid, agentReleaseId: uuid, contractHash: sha256,
}).strict();
const authoritySchema = z.object({ agentId: z.literal(agentId), agentVersion: z.string().min(1).max(80), entitlement }).strict();
const sourceSchema = z.array(z.object({ id: uuid, hash: sha256 }).strict()).min(1).max(100);
const sessionSchema = z.object({ userId: uuid, sessionId: uuid, previewId: uuid }).strict();
export const albumChangeConfirmationSchema = z.object({
  revision, snapshotHash: sha256, idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9._:-]{8,160}$/),
}).strict();
export const albumChangeRejectionSchema = z.object({ revision }).strict();

const fail = (status, code, message) => new HttpError(status, message, { code });
const missing = () => fail(404, "ALBUM_CHANGE_NOT_FOUND", "相册更改提案不存在或不可访问。");
const rejectedStatus = {
  expired: () => fail(409, "ALBUM_CHANGE_EXPIRED", "相册更改提案已过期，请重新提出。"),
  revoked: () => fail(403, "ALBUM_CHANGE_ACCESS_REVOKED", "相册 Agent 的授权或版本已变化，请重新提出。"),
};
const changed = () => fail(409, "ALBUM_CHANGE_CHANGED", "相册更改提案已变化，请查看当前状态。");
const decisionFailure = status => (Object.hasOwn(rejectedStatus, status) ? rejectedStatus[status]() : changed());

function snapshot(row) {
  if (row.kind !== "rename") return row.media_snapshot;
  return { albumId: row.album_id, oldTitle: row.old_title, newTitle: row.new_title, visibility: row.visibility };
}

function receipt(row) {
  if (row.status !== "confirmed") return null;
  if (row.kind === "rename") return { albumId: row.album_id };
  const { mediaId, targetAlbum } = row.media_snapshot;
  return row.kind === "move_photo" ? { mediaId, albumId: targetAlbum.id } : { mediaId };
}

function toDTO(row, canConfirm = false) {
  const pending = row.status === "pending";
  return {
    id: row.id,
    version: 1,
    revision: row.revision,
    snapshotHash: row.snapshot_hash,
    threadId: row.thread_id,
    outputMessageId: row.output_message_id,
    kind: row.kind,
    status: row.status,
    snapshot: pending ? snapshot(row) : null,
    allowedActions: pending ? [...(canConfirm ? ["confirm"] : []), "reject"] : [],
    result: receipt(row),
    expiresAt: row.expires_at.toISOString(),
  };
}

const readOwnedAlbum = (connection, userId, albumId, lock = false) => connection.query(
  `SELECT id, title, visibility, ${timestamp("updated_at")} AS version
    FROM station_albums
    WHERE user_id = ? AND id = ? AND deleted_at IS NULL${lock ? " FOR UPDATE" : ""}`,
  [userId, albumId],
);

function sameAlbum(row, album) {
  return album?.title === row.old_title && album.visibility === row.visibility && album.version === row.album_version;
}

// Preparation may be called after the chat handler locks selected references.
// Obtain the source and destination from the same statement without adding locks.
async function readPhoto(connection, { userId, mediaId, targetAlbumId, targetAlbumTitle }) {
  const rows = await connection.query(`SELECT
      media.id, media.user_id, media.album_id, media.original_filename, media.tags,
      media.storage_provider, media.storage_key, media.mime_type, media.byte_size,
      media.metadata->>'uploadEtag' AS etag,
      ${timestamp("media.updated_at")} AS version,
      ${timestamp("media.content_revision_at")} AS content_version,
      source.id AS source_id, source.title AS source_title, source.visibility AS source_visibility,
      ${timestamp("source.updated_at")} AS source_version,
      target.id AS target_id, target.title AS target_title, target.visibility AS target_visibility,
      ${timestamp("target.updated_at")} AS target_version
    FROM station_media_assets media
    LEFT JOIN station_albums source ON source.id = media.album_id
      AND source.user_id = media.user_id AND source.deleted_at IS NULL
    LEFT JOIN station_albums target ON target.user_id = media.user_id AND target.deleted_at IS NULL
      AND CASE WHEN ?::bpchar IS NULL THEN target.title = ?::text ELSE target.id = ?::bpchar END
    WHERE media.id = ? AND media.user_id = ? AND media.deleted_at IS NULL
      AND media.kind = 'image' AND media.status = 'uploaded' AND NULLIF(media.storage_key, '') IS NOT NULL
    ORDER BY target.id LIMIT 2`,
  [targetAlbumId ?? null, targetAlbumTitle ?? null, targetAlbumId ?? null, mediaId, userId]);
  const [photo] = rows;
  if (rows.length !== 1 || photo.album_id !== photo.source_id ||
    (targetAlbumTitle && photo.target_title !== targetAlbumTitle)) return null;
  return photo;
}

function photoSnapshot(action, photo) {
  const photoFields = { mediaId: photo.id, filename: photo.original_filename || "相册素材" };
  if (action.kind === "move_photo") {
    if (photo.target_visibility !== "private" || photo.source_id === photo.target_id ||
      (photo.source_id && photo.source_visibility !== "private")) return null;
    return {
      ...photoFields,
      sourceAlbum: photo.source_id ? { id: photo.source_id, title: photo.source_title, visibility: "private" } : null,
      targetAlbum: { id: photo.target_id, title: photo.target_title, visibility: "private" },
    };
  }

  // Preserve the exact existing array, including order and historical casing.
  const existingTags = photo.tags;
  if (!Array.isArray(existingTags) || !existingTags.every(tag => typeof tag === "string")) return null;
  const addedTags = [...new Set(action.tags)].filter(tag => !existingTags.includes(tag));
  const finalTags = [...existingTags, ...addedTags];
  if (!addedTags.length || !stationMediaTagsSchema.shape.tags.safeParse(finalTags).success) return null;
  return { ...photoFields, existingTags, addedTags, finalTags };
}

async function matchingResource(connection, row, lock) {
  if (hashSiteDocumentValue(snapshot(row)) !== row.snapshot_hash) return false;
  if (row.kind === "rename") {
    const [album] = await readOwnedAlbum(connection, row.user_id, row.album_id, lock);
    return sameAlbum(row, album);
  }

  const { mediaId, targetAlbum } = row.media_snapshot;
  const targetAlbumId = targetAlbum?.id;
  if (lock) {
    // Match the manual album deletion/write lock order before touching the photo.
    const albumIds = [row.source_album_id, targetAlbumId].filter(Boolean);
    if (albumIds.length) {
      const albums = await connection.query(`SELECT id FROM station_albums
        WHERE user_id = ? AND id = ANY(?::bpchar[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
      [row.user_id, albumIds]);
      if (albums.length !== albumIds.length) return false;
    }
    const [asset] = await connection.query(`SELECT id FROM station_media_assets
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL FOR UPDATE`, [mediaId, row.user_id]);
    if (!asset) return false;
  }
  const photo = await readPhoto(connection, { userId: row.user_id, mediaId, targetAlbumId });
  return Boolean(photo && hashSiteDocumentValue(photo) === row.media_state_hash);
}

async function applyChange(connection, row, audit) {
  const common = { userId: row.user_id, audit, changePreviewId: row.id };
  if (row.kind === "rename") {
    return updateStationAlbumInTransaction(connection, { ...common, albumId: row.album_id, title: row.new_title });
  }
  const { mediaId, targetAlbum, finalTags } = row.media_snapshot;
  if (row.kind === "move_photo") {
    return updateStationMediaAssetInTransaction(connection, {
      ...common, mediaAssetId: mediaId, hasAlbumId: true, albumId: targetAlbum.id,
    });
  }
  return updateStationMediaAssetTagsInTransaction(connection, { ...common, mediaAssetId: mediaId, tags: finalTags });
}

async function loadVisibleProposal(connection, userId, previewId, lockOutput = false) {
  const [row] = await connection.query(`SELECT preview.*, ${timestamp("preview.album_updated_at")} AS album_version
    FROM album_change_previews preview
    JOIN chat_threads thread ON thread.id = preview.thread_id AND thread.user_id = preview.user_id
    JOIN chat_messages output ON output.id = preview.output_message_id AND output.user_id = preview.user_id AND output.thread_id = preview.thread_id
    WHERE preview.id = ? AND preview.user_id = ? AND thread.agent_id = 'album-manager' AND thread.kind = 'agent'
      AND output.sender_type = 'agent' AND output.deleted_at IS NULL AND output.recalled_at IS NULL
      AND output.metadata->'albumChangePreview'->>'version' = '1'
      AND output.metadata->'albumChangePreview'->>'id' = preview.id::text${lockOutput ? " FOR SHARE OF output" : ""}`, [previewId, userId]);
  if (!row) throw missing();
  return row;
}

// Use the same advisory lock as specialist message submission and completion.
function lockThread(connection, userId, threadId) {
  return connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`specialist-message:${userId}:${threadId}`]);
}

async function lockActiveSession(connection, userId, sessionId) {
  const [user] = await connection.query("SELECT id FROM users WHERE id = ? AND status = 'active' FOR SHARE", [userId]);
  if (!user) throw fail(401, "ALBUM_CHANGE_SESSION_EXPIRED", "会话已失效，请重新登录。");
  const [session] = await connection.query(`SELECT s.id FROM auth_sessions s
    WHERE s.id = ? AND s.user_id = ? AND ${activeRealtimeSessionFilter} FOR SHARE`, [sessionId, userId]);
  if (!session) throw fail(401, "ALBUM_CHANGE_SESSION_EXPIRED", "会话已失效，请重新登录。");
}

async function lockProductAuthority(connection, row) {
  const { productId, productVersionId } = row.authority_snapshot.entitlement;
  // Product publication, consent and pause start with the parent product.
  await connection.query("SELECT id FROM products WHERE id = ? FOR SHARE", [productId]);
  await connection.query(`SELECT release.id FROM product_agent_dependencies dependency
    JOIN agent_releases release ON release.id = dependency.agent_release_id
    WHERE dependency.product_version_id = ? ORDER BY release.id FOR SHARE OF release`, [productVersionId]);
}

async function readAuthorityHistory(connection, authority) {
  const [history] = await connection.query(`SELECT
    (SELECT MAX(id)::text FROM entitlement_status_history WHERE entitlement_id = ?) AS entitlement,
    (SELECT MAX(id)::text FROM product_status_history WHERE product_version_id = ?) AS product,
    (SELECT MAX(id)::text FROM agent_release_status_history WHERE release_id = ?) AS release`,
  [authority.entitlementId, authority.productVersionId, authority.agentReleaseId]);
  return history;
}

async function matchingAuthority(connection, row, loadAgent) {
  const original = row.authority_snapshot;
  const agent = await loadAgent(agentId);
  const requiredScopes = row.kind === "rename" ? albumScopes : mediaScopes;
  if (!agent || agent.version !== original.agentVersion || !requiredScopes.every(scope => agent.permissions.includes(scope))) return false;
  const [grant] = await connection.query("SELECT enabled, granted_scopes FROM user_agents WHERE user_id = ? AND agent_id = ? FOR SHARE", [row.user_id, agentId]);
  if (!grant?.enabled || !agentScopesMatchDeclaration(agent, grant.granted_scopes)) return false;
  try {
    const current = await assertAgentProductEntitlement({
      userId: row.user_id, agent, entitlementId: original.entitlement.entitlementId, queryFn: connection.query,
    });
    if (hashSiteDocumentValue(current) !== hashSiteDocumentValue(original.entitlement)) return false;
    const history = await readAuthorityHistory(connection, current);
    return hashSiteDocumentValue(history) === hashSiteDocumentValue(original.history);
  } catch (error) {
    if (error.details?.code === "AGENT_PRODUCT_ENTITLEMENT_REQUIRED") return false;
    throw error;
  }
}

async function hasNewerInput(connection, row) {
  const [later] = await connection.query(`SELECT 1 FROM chat_messages input
    JOIN chat_messages newer ON newer.thread_id = input.thread_id AND newer.user_id = input.user_id
    WHERE input.id = ? AND input.user_id = ? AND newer.sender_type = 'user'
      AND (newer.created_at, newer.id) > (input.created_at, input.id) LIMIT 1`, [row.input_message_id, row.user_id]);
  return Boolean(later);
}

async function matchingSources(connection, row) {
  try {
    await validateContentSourceMessages(connection, {
      userId: row.user_id, threadId: row.thread_id, sourceSnapshots: row.source_snapshots,
      requiredMessageIds: [row.output_message_id],
    });
  } catch (error) {
    if (error.details?.code === "CHAT_CONTENT_SOURCE_CHANGED") return false;
    throw error;
  }
  return !await hasNewerInput(connection, row);
}

async function settle(connection, row, status, confirmationKey = null) {
  const [settled] = await connection.query(`UPDATE album_change_previews
    SET status = ?, revision = revision + 1, decided_at = clock_timestamp(), confirmation_key = ?
    WHERE id = ? AND user_id = ? AND status = 'pending' RETURNING *`, [status, confirmationKey, row.id, row.user_id]);
  if (!settled) throw changed();
  return settled;
}

export function createAlbumChangePreviewService({
  transaction = withTransaction, loadAgent = getAgent, isEnabled = () => config.albumChangesEnabled,
} = {}) {
  const prepareInTransaction = async ({
    connection, userId, threadId, inputMessageId, kind = "rename", authority, sources, ...inputFields
  }) => {
    const sourceSnapshots = sourceSchema.parse(sources);
    const frozenAuthority = authoritySchema.parse(authority);
    if (!sourceSnapshots.some(source => source.id === inputMessageId)) return null;
    const [input] = await connection.query(`SELECT input.id FROM chat_messages input
      JOIN chat_threads thread ON thread.id = input.thread_id AND thread.user_id = input.user_id
      WHERE input.id = ? AND input.user_id = ? AND input.thread_id = ? AND input.sender_type = 'user'
        AND input.deleted_at IS NULL AND input.recalled_at IS NULL AND thread.agent_id = 'album-manager' AND thread.kind = 'agent'`,
    [inputMessageId, userId, threadId]);
    if (!input) return null;

    const id = randomUUID();
    const history = await readAuthorityHistory(connection, frozenAuthority.entitlement);
    const sharedFields = [JSON.stringify(sourceSnapshots), JSON.stringify({ ...frozenAuthority, history })];
    if (kind === "rename") {
      const { albumId, albumTitle, newTitle } = inputFields;
      const proposed = title.safeParse(newTitle);
      const selectedTitle = albumTitle === undefined ? null : title.safeParse(albumTitle);
      if (!proposed.success || selectedTitle?.success === false || (!albumId && !selectedTitle)) return null;
      const matching = albumId ? await readOwnedAlbum(connection, userId, uuid.parse(albumId))
        : await connection.query(`SELECT id, title, visibility, ${timestamp("updated_at")} AS version
          FROM station_albums WHERE user_id = ? AND title = ? AND deleted_at IS NULL ORDER BY id LIMIT 2`, [userId, selectedTitle.data]);
      const [album] = matching;
      if (matching.length !== 1 || (selectedTitle && album.title !== selectedTitle.data) || album.title === proposed.data) return null;
      const snapshotHash = hashSiteDocumentValue({
        albumId: album.id, oldTitle: album.title, newTitle: proposed.data, visibility: album.visibility,
      });
      await connection.query(`INSERT INTO album_change_previews
        (id, user_id, thread_id, input_message_id, album_id, album_updated_at, old_title, new_title, visibility,
         source_snapshots, authority_snapshot, snapshot_hash, expires_at)
        VALUES (?, ?, ?, ?, ?, ?::timestamptz, ?, ?, ?, ?::jsonb, ?::jsonb, ?, clock_timestamp() + INTERVAL '30 minutes')`,
      [id, userId, threadId, inputMessageId, album.id, album.version, album.title, proposed.data, album.visibility, ...sharedFields, snapshotHash]);
    } else {
      const parsed = (kind === "move_photo" ? moveSchema : appendSchema).safeParse({ kind, ...inputFields });
      if (!parsed.success) return null;
      const photo = await readPhoto(connection, { userId, ...parsed.data });
      if (!photo) return null;
      const visibleSnapshot = photoSnapshot(parsed.data, photo);
      if (!visibleSnapshot) return null;
      await connection.query(`INSERT INTO album_change_previews
        (id, user_id, thread_id, input_message_id, kind, media_snapshot, media_state_hash, source_album_id,
         source_snapshots, authority_snapshot, snapshot_hash, expires_at)
        VALUES (?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?::jsonb, ?::jsonb, ?, clock_timestamp() + INTERVAL '30 minutes')`,
      [id, userId, threadId, inputMessageId, kind, JSON.stringify(visibleSnapshot), hashSiteDocumentValue(photo),
        photo.source_id, ...sharedFields, hashSiteDocumentValue(visibleSnapshot)]);
    }
    return { id };
  };

  const bindOutputInTransaction = async (connection, { previewId, outputMessageId }) => {
    const [bound] = await connection.query(`UPDATE album_change_previews preview SET output_message_id = output.id
      FROM chat_messages output WHERE preview.id = ? AND preview.output_message_id IS NULL AND preview.status = 'pending'
        AND output.id = ? AND output.user_id = preview.user_id AND output.thread_id = preview.thread_id
        AND output.sender_type = 'agent' AND output.deleted_at IS NULL AND output.recalled_at IS NULL
        AND output.metadata->'albumChangePreview'->>'version' = '1'
        AND output.metadata->'albumChangePreview'->>'id' = preview.id::text RETURNING preview.id`,
    [previewId, outputMessageId]);
    if (!bound) throw changed();
  };

  const supersedePendingInTransaction = ({ connection, userId, threadId }) => connection.query(
    `UPDATE album_change_previews SET status = 'superseded', revision = revision + 1, decided_at = clock_timestamp()
      WHERE user_id = ? AND thread_id = ? AND status = 'pending'`, [userId, threadId],
  );

  async function decide({ userId, sessionId, previewId, operation, body, audit }) {
    sessionSchema.parse({ userId, sessionId, previewId });
    return transaction(async connection => {
      const origin = await loadVisibleProposal(connection, userId, previewId);
      await lockThread(connection, userId, origin.thread_id);
      if (operation !== "reject" && origin.status === "pending") await lockProductAuthority(connection, origin);
      await lockActiveSession(connection, userId, sessionId);
      const row = await loadVisibleProposal(connection, userId, previewId, true);
      if (row.status !== "pending") {
        if (operation === "get") return { dto: toDTO(row) };
        const replay = body.revision === row.revision - 1 &&
          ((operation === "confirm" && row.status === "confirmed" && row.confirmation_key === body.idempotencyKey &&
            row.snapshot_hash === body.snapshotHash) || (operation === "reject" && row.status === "rejected"));
        return replay ? { dto: toDTO(row) } : { error: decisionFailure(row.status) };
      }
      if (operation !== "get" && (body.revision !== row.revision ||
        (operation === "confirm" && body.snapshotHash !== row.snapshot_hash))) return { error: changed() };

      const [time] = await connection.query("SELECT expires_at <= clock_timestamp() AS expired FROM album_change_previews WHERE id = ?", [row.id]);
      let reason;
      if (time.expired) reason = "expired";
      else if (operation === "reject") return { dto: toDTO(await settle(connection, row, "rejected")) };
      else if (!await matchingAuthority(connection, row, loadAgent)) reason = "revoked";
      else if (!await matchingSources(connection, row)) reason = "changed";
      else if (!await matchingResource(connection, row, operation === "confirm")) reason = "changed";
      if (reason) {
        const terminal = await settle(connection, row, reason);
        return operation === "get" ? { dto: toDTO(terminal) } : { error: decisionFailure(reason) };
      }
      if (operation === "get") return { dto: toDTO(row, isEnabled()) };
      if (!isEnabled()) return { error: fail(503, "ALBUM_CHANGES_UNAVAILABLE", "相册更改暂不可用，请稍后重试。") };
      const [stillActive] = await connection.query(`SELECT s.id FROM auth_sessions s
        WHERE s.id = ? AND s.user_id = ? AND ${activeRealtimeSessionFilter}`, [sessionId, userId]);
      if (!stillActive) throw fail(401, "ALBUM_CHANGE_SESSION_EXPIRED", "会话已失效，请重新登录。");
      const [stillValid] = await connection.query("SELECT expires_at > clock_timestamp() AS valid FROM album_change_previews WHERE id = ?", [row.id]);
      if (!stillValid.valid) {
        await settle(connection, row, "expired");
        return { error: decisionFailure("expired") };
      }
      if (!await applyChange(connection, row, audit)) throw changed();
      return { dto: toDTO(await settle(connection, row, "confirmed", body.idempotencyKey)) };
    }).then(({ dto, error }) => {
      if (error) throw error;
      return dto;
    });
  }

  return {
    prepareInTransaction,
    bindOutputInTransaction,
    supersedePendingInTransaction,
    getPreview: input => decide({ ...input, operation: "get" }),
    confirm: ({ userId, sessionId, previewId, audit, ...body }) => decide({
      userId, sessionId, previewId, audit, operation: "confirm", body: albumChangeConfirmationSchema.parse(body),
    }),
    reject: ({ userId, sessionId, previewId, ...body }) => decide({
      userId, sessionId, previewId, operation: "reject", body: albumChangeRejectionSchema.parse(body),
    }),
  };
}

export const albumChangePreviewService = createAlbumChangePreviewService();
