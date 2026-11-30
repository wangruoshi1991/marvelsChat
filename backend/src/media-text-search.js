import { query as databaseQuery } from "./db.js";

// Literal search over stored filenames, captions and user-supplied tags.
// Visual understanding is provided separately by the authorized image index.
export function buildMediaSearchMatcher(query = "") {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return asset => {
    if (!terms.length) return true;
    const text = [asset.originalFilename, asset.caption, ...(Array.isArray(asset.tags) ? asset.tags : [])]
      .filter(value => typeof value === "string")
      .join(" ")
      .toLowerCase();
    return terms.every(term => text.includes(term));
  };
}

const ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
const normalizedText = expression => `lower(normalize(${expression}, NFKC) COLLATE pg_catalog."und-x-icu")`;
const normalizedQuery = normalizedText("input.term");
const metadataPredicates = Object.freeze({
  filename: `strpos(${normalizedText("asset.original_filename")}, ${normalizedQuery}) > 0`,
  caption: `strpos(${normalizedText("asset.caption")}, ${normalizedQuery}) > 0`,
  tag: `EXISTS (
    SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(asset.tags) = 'array'
      THEN asset.tags ELSE '[]'::jsonb END) AS tag(value)
    WHERE jsonb_typeof(tag.value) = 'string' AND ${normalizedText("tag.value #>> '{}'")} = ${normalizedQuery}
  )`,
});

export async function searchOwnedAlbumMediaMetadata(
  { userId, query, field, kind = null, albumId = null, limit = 10 },
  { query: queryDb = databaseQuery, lockMatches = false, includeVersions = false } = {},
) {
  const term = typeof query === "string" ? query.normalize("NFKC").trim() : "";
  if (typeof userId !== "string" || !ID_PATTERN.test(userId) || !term || term.includes("\0")
      || typeof field !== "string" || !Object.hasOwn(metadataPredicates, field)
      || ![null, "image", "video"].includes(kind)
      || (albumId !== null && (typeof albumId !== "string" || !ID_PATTERN.test(albumId)))
      || !Number.isInteger(limit) || limit < 1) {
    throw new TypeError("Invalid album metadata lookup.");
  }
  if (typeof queryDb !== "function" || (lockMatches && queryDb === databaseQuery)) {
    throw new TypeError("Locked album metadata lookup requires a transaction query.");
  }

  if (lockMatches && albumId !== null) {
    const [album] = await queryDb(`SELECT id FROM station_albums
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL FOR SHARE`, [albumId, userId]);
    if (!album) return [];
  }
  const match = `asset.user_id = input.user_id AND asset.deleted_at IS NULL
    AND asset.status = 'uploaded' AND asset.kind IN ('image', 'video')
    AND (input.kind IS NULL OR asset.kind = input.kind)
    AND (input.album_id IS NULL OR (asset.album_id = input.album_id AND EXISTS (
      SELECT 1 FROM station_albums album WHERE album.id = input.album_id
        AND album.user_id = input.user_id AND album.deleted_at IS NULL
    ))) AND ${metadataPredicates[field]}`;

  const rows = await queryDb(`WITH input AS (
      SELECT ?::char(36) AS user_id, ?::text AS term, ?::text AS kind, ?::char(36) AS album_id
    ), matches AS (
      SELECT asset.id, asset.kind, asset.created_at, asset.updated_at FROM station_media_assets asset CROSS JOIN input
      WHERE ${match}
      ORDER BY asset.created_at DESC, asset.id LIMIT ?
    )${lockMatches ? `, locked AS (
      SELECT asset.id, asset.kind, asset.created_at, asset.updated_at
      FROM station_media_assets asset JOIN matches ON matches.id = asset.id CROSS JOIN input
      WHERE ${match}
      ORDER BY asset.id FOR SHARE OF asset
    )` : ""}
    SELECT id, kind${includeVersions
      ? `, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS metadata_version` : ""}
    FROM ${lockMatches ? "locked" : "matches"} ORDER BY created_at DESC, id`,
  [userId, term, kind, albumId, Math.min(limit, 20)]);
  return rows.map(({ id, kind, metadata_version }) => ({
    mediaAssetId: id, kind, matchedFrameTimestampMs: null,
    ...(includeVersions ? { metadataVersion: metadata_version } : {}),
  }));
}
