-- Add a separate picture-only index. The existing 1024-dimensional media
-- tables and indexes remain available for legacy picture and video retrieval.
CREATE TABLE media_retrieval_clip_accounts (
  user_id CHAR(36) PRIMARY KEY REFERENCES media_retrieval_profiles(user_id) ON DELETE CASCADE,
  model_revision VARCHAR(160) NOT NULL CHECK (length(model_revision) > 0),
  state VARCHAR(20) NOT NULL CHECK (state IN ('building', 'active', 'rolled-back')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE media_retrieval_clip_images (
  user_id CHAR(36) NOT NULL REFERENCES media_retrieval_clip_accounts(user_id) ON DELETE CASCADE,
  media_asset_id CHAR(36) NOT NULL,
  model_revision VARCHAR(160) NOT NULL CHECK (length(model_revision) > 0),
  index_epoch BIGINT NOT NULL CHECK (index_epoch > 0),
  content_revision_at TIMESTAMPTZ NOT NULL,
  state VARCHAR(20) NOT NULL CHECK (state IN ('pending', 'processing', 'ready', 'failed')),
  embedding vector(512),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  claim_token UUID,
  claimed_by VARCHAR(120),
  lease_until TIMESTAMPTZ,
  PRIMARY KEY (user_id, media_asset_id, model_revision, index_epoch),
  FOREIGN KEY (media_asset_id, user_id) REFERENCES station_media_assets(id, user_id) ON DELETE CASCADE,
  CHECK ((state = 'ready') = (embedding IS NOT NULL)),
  CHECK (embedding IS NULL OR abs(vector_norm(embedding) - 1) <= 0.001),
  CHECK (
    (state = 'processing' AND claim_token IS NOT NULL AND claimed_by IS NOT NULL AND lease_until IS NOT NULL)
    OR (state <> 'processing' AND claim_token IS NULL AND claimed_by IS NULL AND lease_until IS NULL)
  )
);

CREATE INDEX idx_media_retrieval_clip_images_asset_owner
  ON media_retrieval_clip_images (media_asset_id, user_id);

-- Remove affected candidate vectors at the same commit as a replaced or
-- deleted source. Album moves leave valid vectors in place.
CREATE FUNCTION invalidate_media_retrieval_clip_asset() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.content_revision_at IS DISTINCT FROM OLD.content_revision_at
      OR NEW.kind IS DISTINCT FROM OLD.kind
      OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
      OR (OLD.status = 'uploaded' AND NEW.status <> 'uploaded') THEN
    DELETE FROM media_retrieval_clip_images
      WHERE media_asset_id = OLD.id AND user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_station_media_invalidate_clip
AFTER UPDATE ON station_media_assets
FOR EACH ROW EXECUTE FUNCTION invalidate_media_retrieval_clip_asset();

-- Revocation invalidates even in-flight claims and requires a new explicit
-- enrollment. The existing purge worker continues to clean the legacy index.
CREATE FUNCTION invalidate_media_retrieval_clip_consent() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.index_epoch IS DISTINCT FROM OLD.index_epoch
      OR (OLD.index_state = 'enabled' AND NEW.index_state <> 'enabled')
      OR NEW.consent_version IS DISTINCT FROM OLD.consent_version THEN
    UPDATE media_retrieval_clip_accounts
      SET state = 'rolled-back', updated_at = clock_timestamp()
      WHERE user_id = OLD.user_id AND state <> 'rolled-back';
    DELETE FROM media_retrieval_clip_images WHERE user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_media_retrieval_profile_invalidate_clip
AFTER UPDATE ON media_retrieval_profiles
FOR EACH ROW EXECUTE FUNCTION invalidate_media_retrieval_clip_consent();
