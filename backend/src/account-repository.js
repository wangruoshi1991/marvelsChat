import { query, withTransaction } from "./db.js";
import { activeSessionFilter } from "./auth.js";
import { HttpError } from "./http-error.js";
import { enqueueStorageCleanup, getStorageCleanup, storageCleanupGraceMs } from "./storage-cleanup-repository.js";

export function createAccountRepository({
  queryImpl = query,
  withTransactionImpl = withTransaction,
} = {}) {
  const findUserCredentialById = async (userId) => {
    const rows = await queryImpl(
      "SELECT id, password_hash FROM users WHERE id = ? LIMIT 1",
      [userId],
    );
    return rows[0]
      ? { id: rows[0].id, passwordHash: rows[0].password_hash }
      : null;
  };

  const changeAccountPassword = ({ userId, sessionId, expectedPasswordHash, newPasswordHash }) =>
    withTransactionImpl(async (connection) => {
      const [user] = await connection.query(
        "SELECT status, password_hash FROM users WHERE id = ? FOR UPDATE", [userId],
      );
      if (user?.status !== "active") throw new HttpError(401, "Session expired.");
      const [session] = await connection.query(
        `SELECT s.id FROM auth_sessions s
         WHERE s.id = ? AND s.user_id = ? AND ${activeSessionFilter} FOR UPDATE`,
        [sessionId, userId],
      );
      if (!session) throw new HttpError(401, "Session expired.");
      if (user.password_hash !== expectedPasswordHash) {
        throw new HttpError(403, "Invalid password.", { code: "INVALID_ACCOUNT_PASSWORD" });
      }
      await connection.query("UPDATE users SET password_hash = ? WHERE id = ?", [newPasswordHash, userId]);
      await connection.query(
        `UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
        [userId, sessionId],
      );
      return { changed: true };
    });

  const listUserStorageObjects = async (userId, runQuery = queryImpl) => {
    const rows = await runQuery(
      `WITH owned AS (SELECT ?::char(36) AS user_id)
      SELECT media.storage_provider AS provider, media.storage_key AS object_key
      FROM station_media_assets media
      JOIN owned ON owned.user_id = media.user_id
      WHERE media.deleted_at IS NULL AND media.storage_key IS NOT NULL AND media.storage_key <> ''

      UNION
      SELECT file.storage_provider, file.storage_key
      FROM file_assets file
      JOIN owned ON owned.user_id = file.user_id
      WHERE file.storage_key IS NOT NULL AND file.storage_key <> ''

      UNION
      SELECT COALESCE(model_file.value ->> 'storageProvider', 'oss'),
        model_file.value ->> 'storageKey'
      FROM station_model_assets model
      JOIN owned ON owned.user_id = model.user_id
      CROSS JOIN LATERAL jsonb_each(
        CASE
          WHEN jsonb_typeof(model.model_files) = 'object' THEN model.model_files
          ELSE '{}'::jsonb
        END
      ) AS model_file(format, value)
      WHERE model_file.value ->> 'storageKey' IS NOT NULL
        AND model_file.value ->> 'storageKey' <> ''

      UNION
      SELECT COALESCE(model.thumbnail ->> 'storageProvider', 'oss'),
        model.thumbnail ->> 'storageKey'
      FROM station_model_assets model
      JOIN owned ON owned.user_id = model.user_id
      WHERE model.thumbnail ->> 'storageKey' IS NOT NULL
        AND model.thumbnail ->> 'storageKey' <> ''

      UNION
      SELECT 'oss', photo.source_storage_key
      FROM avatar_3d_job_photos photo
      JOIN owned ON owned.user_id = photo.user_id
      WHERE photo.source_storage_key <> ''

      UNION
      SELECT 'oss', photo.normalized_storage_key
      FROM avatar_3d_job_photos photo
      JOIN owned ON owned.user_id = photo.user_id
      WHERE photo.normalized_storage_key IS NOT NULL
        AND photo.normalized_storage_key <> ''

      UNION
      SELECT 'oss', photo.enhanced_storage_key
      FROM avatar_3d_job_photos photo
      JOIN owned ON owned.user_id = photo.user_id
      WHERE photo.enhanced_storage_key IS NOT NULL
        AND photo.enhanced_storage_key <> ''

      UNION
      SELECT 'oss', preview.storage_key
      FROM avatar_3d_style_previews preview
      JOIN owned ON owned.user_id = preview.user_id
      WHERE preview.storage_key <> ''

      UNION
      SELECT 'oss', reference.storage_key
      FROM avatar_3d_reference_images reference
      JOIN owned ON owned.user_id = reference.user_id
      WHERE reference.storage_key <> ''

      UNION
      SELECT 'oss', model.glb_storage_key
      FROM avatar_3d_models model
      JOIN owned ON owned.user_id = model.user_id
      WHERE model.glb_storage_key IS NOT NULL AND model.glb_storage_key <> ''

      UNION
      SELECT 'oss', model.mobile_glb_storage_key
      FROM avatar_3d_models model
      JOIN owned ON owned.user_id = model.user_id
      WHERE model.mobile_glb_storage_key IS NOT NULL
        AND model.mobile_glb_storage_key <> ''

      UNION
      SELECT 'oss', model.thumbnail_storage_key
      FROM avatar_3d_models model
      JOIN owned ON owned.user_id = model.user_id
      WHERE model.thumbnail_storage_key IS NOT NULL
        AND model.thumbnail_storage_key <> ''`,
      [userId],
    );

    return rows
      .map((row) => ({
        provider: String(row.provider || "").trim().toLowerCase(),
        objectKey: String(row.object_key || "").trim(),
      }))
      .filter((item) => item.provider && item.objectKey);
  };

  const deleteUserAccount = async ({ userId, expectedPasswordHash }) => {
    const deleteInTransaction = () => withTransactionImpl(async (connection) => {
      const [lockedUsers] = await connection.execute(
        "SELECT id, password_hash FROM users WHERE id = ? FOR UPDATE",
        [userId],
      );
      const scope = { scope: "account", userId, targetId: userId };
      const durable = expectedPasswordHash !== undefined;
      if (!lockedUsers.length) {
        const prior = durable && await getStorageCleanup(connection, scope);
        if (prior) return { deleted: true, cleanupStatus: prior.status === "completed" ? "completed" : "pending" };
        throw new HttpError(404, "Account not found.");
      }
      if (durable && lockedUsers[0].password_hash !== expectedPasswordHash) {
        throw new HttpError(403, "Invalid password.", { code: "INVALID_ACCOUNT_PASSWORD" });
      }
      let cleanupStatus;
      if (durable) {
        // Freeze the pending upload keys before taking the inventory. The user
        // lock also fences new rows through their foreign keys.
        await connection.query(
          "SELECT id FROM station_media_assets WHERE user_id = ? ORDER BY id FOR UPDATE",
          [userId],
        );
        const objects = await listUserStorageObjects(userId, connection.query);
        const notBefore = new Date(Date.now() + storageCleanupGraceMs);
        await enqueueStorageCleanup(connection, {
          ...scope, objects: objects.map(object => ({ ...object, notBefore })),
        });
        cleanupStatus = objects.length ? "pending" : "completed";
      }

      await connection.execute(
        `DELETE FROM station_post_media
        WHERE post_id IN (SELECT id FROM station_posts WHERE user_id = ?)
          OR media_asset_id IN (
            SELECT id FROM station_media_assets WHERE user_id = ?
          )`,
        [userId, userId],
      );
      await connection.execute(
        `UPDATE avatar_3d_jobs
        SET source_photo_id = NULL,
          enhanced_photo_id = NULL,
          reference_set_id = NULL,
          current_attempt_id = NULL
        WHERE user_id = ?`,
        [userId],
      );
      await connection.execute(
        "UPDATE avatar_3d_generation_attempts SET source_photo_id = NULL WHERE user_id = ?",
        [userId],
      );
      await connection.execute(
        "DELETE FROM usage_events WHERE user_id = ? OR (target_type = 'user' AND target_id = ?)",
        [userId, userId],
      );
      await connection.execute("DELETE FROM agent_runs WHERE user_id = ?", [userId]);
      await connection.execute("DELETE FROM notifications WHERE actor_user_id = ?", [userId]);
      // Personal consent belongs to the deleted account. Remove its restricted
      // child history explicitly, retaining shared product/release audit rows
      // and every other account's entitlement history.
      await connection.execute(
        "SELECT id FROM user_entitlements WHERE user_id = ? FOR UPDATE",
        [userId],
      );
      await connection.execute(
        `DELETE FROM entitlement_status_history WHERE entitlement_id IN (
          SELECT id FROM user_entitlements WHERE user_id = ?
        )`,
        [userId],
      );
      await connection.execute("DELETE FROM user_entitlements WHERE user_id = ?", [userId]);
      const [rows] = await connection.execute(
        `DELETE FROM users WHERE id = ?
        RETURNING id, ARRAY(
          SELECT DISTINCT peer.user_id
          FROM chat_group_members own
          JOIN chat_group_members peer ON peer.group_id = own.group_id AND peer.user_id <> own.user_id
          JOIN users account ON account.id = peer.user_id AND account.status = 'active'
          WHERE own.user_id = users.id AND own.left_at IS NULL AND peer.left_at IS NULL
        ) AS changed_group_user_ids`,
        [userId],
      );
      if (!rows.length) throw new HttpError(404, "Account not found.");
      if (!durable) return { deleted: true };
      const changedGroupUserIds = rows[0].changed_group_user_ids;
      return {
        deleted: true,
        cleanupStatus,
        ...(changedGroupUserIds?.length && { changedGroupUserIds }),
      };
    });
    // A worker may hold a run lock while its event needs the user foreign key.
    // Retry only rolled-back database transactions, never storage/provider calls.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await deleteInTransaction();
      } catch (error) {
        if (!["40P01", "40001"].includes(error?.code) || attempt === 2) throw error;
      }
    }
  };

  return {
    changeAccountPassword,
    deleteUserAccount,
    findUserCredentialById,
    listUserStorageObjects,
  };
}

export const {
  changeAccountPassword,
  deleteUserAccount,
  findUserCredentialById,
  listUserStorageObjects,
} = createAccountRepository();
