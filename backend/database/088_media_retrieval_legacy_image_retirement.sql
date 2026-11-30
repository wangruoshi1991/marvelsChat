-- This record is independent of the candidate model and survives preference,
-- policy, and consent changes. Account deletion removes it.
CREATE TABLE media_retrieval_legacy_image_retirements (
  user_id CHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state VARCHAR(20) NOT NULL CHECK (state IN ('quiescing', 'purged')),
  quiesced_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  purged_at TIMESTAMPTZ,
  CHECK ((state = 'purged') = (purged_at IS NOT NULL))
);

CREATE INDEX idx_media_retrieval_legacy_retire_unsettled
  ON media_retrieval_cost_ledger (user_id, job_id, agent_run_id)
  WHERE disposition IN ('reserved', 'unknown');

CREATE FUNCTION media_retrieval_legacy_image_job_retired(
  subject CHAR(36), asset_id CHAR(36)
) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM media_retrieval_legacy_image_retirements retirement
    JOIN station_media_assets asset ON asset.user_id = retirement.user_id
    WHERE retirement.user_id = subject AND asset.id = asset_id AND asset.kind = 'image'
  );
$$;

CREATE FUNCTION media_retrieval_run_uses_legacy_images(summary JSONB) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(summary ->> 'kind', '') <> 'video'
    AND COALESCE(summary ->> 'method', '') NOT IN ('chinese-clip-image-v1', 'chinese-clip-mixed-v1');
$$;

-- Fail closed during a rolling upgrade. Current application queries also
-- check the retirement marker and return an explicit status instead of
-- normally reaching these triggers. Profile locks serialize this check with
-- the operator transaction establishing the marker.
CREATE FUNCTION enforce_media_retrieval_legacy_image_job_retirement() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.job_type = 'index' AND NEW.status IN ('queued', 'running') THEN
    PERFORM 1 FROM media_retrieval_profiles WHERE user_id = NEW.user_id FOR SHARE;
    IF media_retrieval_legacy_image_job_retired(NEW.user_id, NEW.media_asset_id) THEN
      RAISE EXCEPTION 'Legacy image indexing is retired for this account' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Existing running leases are allowed to finish, settle, or expire. A
-- previously deployed binary cannot create a new retired job.
CREATE TRIGGER trg_media_retrieval_legacy_image_job_retirement
BEFORE INSERT ON media_retrieval_jobs
FOR EACH ROW EXECUTE FUNCTION enforce_media_retrieval_legacy_image_job_retirement();

CREATE FUNCTION enforce_media_retrieval_legacy_image_cost_retirement() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.disposition <> 'reserved' THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM media_retrieval_profiles WHERE user_id = NEW.user_id FOR SHARE;
  IF NOT EXISTS (SELECT 1 FROM media_retrieval_legacy_image_retirements WHERE user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.job_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM media_retrieval_jobs job
      WHERE job.id = NEW.job_id AND job.user_id = NEW.user_id AND job.job_type = 'index'
        AND media_retrieval_legacy_image_job_retired(job.user_id, job.media_asset_id)
    ) THEN
      RAISE EXCEPTION 'Legacy image index dispatch is retired for this account' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM agent_runs run WHERE run.id = NEW.agent_run_id AND run.user_id = NEW.user_id
      AND run.agent_id = 'media-retrieval' AND run.run_type = 'media-search'
      AND media_retrieval_run_uses_legacy_images(run.input_summary)
  ) THEN
    RAISE EXCEPTION 'Legacy image search dispatch is retired for this account' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_media_retrieval_legacy_image_cost_retirement
BEFORE INSERT ON media_retrieval_cost_ledger
FOR EACH ROW EXECUTE FUNCTION enforce_media_retrieval_legacy_image_cost_retirement();

-- Older binaries can have work admitted before the retirement marker.
-- Defensive write guards reject late picture derivatives.
CREATE FUNCTION enforce_media_retrieval_legacy_image_segment_retirement() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.source_kind = 'image' THEN
    PERFORM 1 FROM media_retrieval_profiles WHERE user_id = NEW.user_id FOR SHARE;
    IF EXISTS (SELECT 1 FROM media_retrieval_legacy_image_retirements WHERE user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Legacy image index writes are retired for this account' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_media_retrieval_legacy_image_ready_retirement
BEFORE INSERT OR UPDATE OF embedding ON media_retrieval_segments
FOR EACH ROW EXECUTE FUNCTION enforce_media_retrieval_legacy_image_segment_retirement();

CREATE TRIGGER trg_media_retrieval_legacy_image_staging_retirement
BEFORE INSERT OR UPDATE OF embedding ON media_retrieval_segment_staging
FOR EACH ROW EXECUTE FUNCTION enforce_media_retrieval_legacy_image_segment_retirement();
