import { toInteger } from "./media-retrieval-repository-shared.js";
import { MEDIA_RETRIEVAL_CONSENT_VERSION } from "./media-retrieval-constants.js";

export function createMediaRetrievalRetrievalRepository({ query } = {}) {
  if (typeof query !== "function") {
    throw new TypeError("Media retrieval retrieval repository requires a query function.");
  }

  const getMediaRetrievalVisualSources = async ({ userId, mediaAssetIds, indexEpoch }) => {
    if (!Array.isArray(mediaAssetIds) || !mediaAssetIds.length || mediaAssetIds.length > 20 ||
      new Set(mediaAssetIds).size !== mediaAssetIds.length ||
      mediaAssetIds.some(id => typeof id !== "string" || !/^[a-f0-9-]{36}$/iu.test(id)) ||
      !Number.isSafeInteger(indexEpoch) || indexEpoch < 1) throw new TypeError("Invalid retrieval visual sources.");
    const rows = await query(`SELECT a.id, a.user_id, a.kind, a.storage_key, a.mime_type, a.byte_size, a.status, a.content_revision_at
      FROM station_media_assets AS a
      JOIN media_retrieval_profiles AS p ON p.user_id = a.user_id
      WHERE a.user_id = ? AND a.id IN (${mediaAssetIds.map(() => "?").join(",")})
        AND a.status = 'uploaded' AND a.deleted_at IS NULL
        AND p.index_state = 'enabled' AND p.consent_version = ? AND p.index_epoch = ?`,
    [userId, ...mediaAssetIds, MEDIA_RETRIEVAL_CONSENT_VERSION, indexEpoch]);
    return rows.map(row => ({
      id: row.id, userId: row.user_id, kind: row.kind, storageKey: row.storage_key, mimeType: row.mime_type,
      byteSize: toInteger(row.byte_size), status: row.status,
      contentRevisionAt: new Date(row.content_revision_at).toISOString(),
    }));
  };

  return { getMediaRetrievalVisualSources };
}
