-- Keep video claims separate from picture claims and from the legacy index.
CREATE TABLE media_retrieval_clip_video_assets (
  user_id CHAR(36) NOT NULL REFERENCES media_retrieval_clip_accounts(user_id) ON DELETE CASCADE,
  media_asset_id CHAR(36) NOT NULL,
  model_revision VARCHAR(160) NOT NULL CHECK (length(model_revision) > 0),
  index_epoch BIGINT NOT NULL CHECK (index_epoch > 0),
  content_revision_at TIMESTAMPTZ NOT NULL,
  state VARCHAR(20) NOT NULL CHECK (state IN ('pending', 'processing', 'ready', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  claim_token UUID,
  claimed_by VARCHAR(120),
  lease_until TIMESTAMPTZ,
  PRIMARY KEY (user_id, media_asset_id, model_revision, index_epoch),
  FOREIGN KEY (media_asset_id, user_id) REFERENCES station_media_assets(id, user_id) ON DELETE CASCADE,
  CHECK (
    (state = 'processing' AND claim_token IS NOT NULL AND claimed_by IS NOT NULL AND lease_until IS NOT NULL)
    OR (state <> 'processing' AND claim_token IS NULL AND claimed_by IS NULL AND lease_until IS NULL)
  )
);

CREATE INDEX idx_media_retrieval_clip_video_asset_owner
  ON media_retrieval_clip_video_assets (media_asset_id, user_id);

CREATE TABLE media_retrieval_clip_video_frames (
  user_id CHAR(36) NOT NULL,
  media_asset_id CHAR(36) NOT NULL,
  model_revision VARCHAR(160) NOT NULL,
  index_epoch BIGINT NOT NULL,
  timestamp_ms INTEGER NOT NULL CHECK (timestamp_ms >= 0 AND timestamp_ms < 600000),
  embedding vector(512) NOT NULL CHECK (abs(vector_norm(embedding) - 1) <= 0.001),
  PRIMARY KEY (user_id, media_asset_id, model_revision, index_epoch, timestamp_ms),
  FOREIGN KEY (user_id, media_asset_id, model_revision, index_epoch)
    REFERENCES media_retrieval_clip_video_assets(user_id, media_asset_id, model_revision, index_epoch) ON DELETE CASCADE
);

-- Invalidation commits with source or consent updates, including removal of
-- in-flight leases. Album moves preserve vectors tied to the same source.
CREATE FUNCTION invalidate_media_retrieval_clip_video_asset() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.content_revision_at IS DISTINCT FROM OLD.content_revision_at
      OR NEW.kind IS DISTINCT FROM OLD.kind
      OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
      OR (OLD.status = 'uploaded' AND NEW.status <> 'uploaded') THEN
    DELETE FROM media_retrieval_clip_video_assets
      WHERE media_asset_id = OLD.id AND user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_station_media_invalidate_clip_video
AFTER UPDATE ON station_media_assets
FOR EACH ROW EXECUTE FUNCTION invalidate_media_retrieval_clip_video_asset();

CREATE FUNCTION invalidate_media_retrieval_clip_video_consent() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.index_epoch IS DISTINCT FROM OLD.index_epoch
      OR (OLD.index_state = 'enabled' AND NEW.index_state <> 'enabled')
      OR NEW.consent_version IS DISTINCT FROM OLD.consent_version THEN
    DELETE FROM media_retrieval_clip_video_assets WHERE user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_media_retrieval_profile_invalidate_clip_video
AFTER UPDATE ON media_retrieval_profiles
FOR EACH ROW EXECUTE FUNCTION invalidate_media_retrieval_clip_video_consent();

CREATE FUNCTION invalidate_media_retrieval_clip_video_cohort() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.model_revision IS DISTINCT FROM OLD.model_revision THEN
    DELETE FROM media_retrieval_clip_video_assets
      WHERE user_id = OLD.user_id AND model_revision <> NEW.model_revision;
  ELSIF NEW.state = 'rolled-back' AND OLD.state <> 'rolled-back' THEN
    DELETE FROM media_retrieval_clip_video_assets
      WHERE user_id = OLD.user_id AND state <> 'ready';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_media_retrieval_clip_cohort_invalidate_video
AFTER UPDATE OF model_revision, state ON media_retrieval_clip_accounts
FOR EACH ROW EXECUTE FUNCTION invalidate_media_retrieval_clip_video_cohort();
