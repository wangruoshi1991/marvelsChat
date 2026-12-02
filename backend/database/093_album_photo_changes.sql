-- Rename remains the default so 092 writers and receipts remain compatible.
ALTER TABLE album_change_previews
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'rename',
  ADD COLUMN media_snapshot JSONB,
  ADD COLUMN media_state_hash CHAR(64),
  ADD COLUMN source_album_id CHAR(36),
  ALTER COLUMN album_id DROP NOT NULL,
  ALTER COLUMN album_updated_at DROP NOT NULL,
  ALTER COLUMN old_title DROP NOT NULL,
  ALTER COLUMN new_title DROP NOT NULL,
  ALTER COLUMN visibility DROP NOT NULL,
  ADD CONSTRAINT album_change_preview_kind_shape CHECK (
    (kind = 'rename' AND album_id IS NOT NULL AND album_updated_at IS NOT NULL
      AND old_title IS NOT NULL AND new_title IS NOT NULL AND visibility IS NOT NULL
      AND media_snapshot IS NULL AND media_state_hash IS NULL AND source_album_id IS NULL)
    OR (kind IN ('move_photo', 'append_tags') AND album_id IS NULL AND album_updated_at IS NULL
      AND old_title IS NULL AND new_title IS NULL AND visibility IS NULL
      AND media_snapshot IS NOT NULL AND jsonb_typeof(media_snapshot) = 'object'
      AND media_snapshot ?& ARRAY['mediaId', 'filename']
      AND media_state_hash IS NOT NULL AND media_state_hash ~ '^[a-f0-9]{64}$'
      AND CASE kind
        WHEN 'move_photo' THEN media_snapshot ?& ARRAY['sourceAlbum', 'targetAlbum']
        WHEN 'append_tags' THEN media_snapshot ?& ARRAY['existingTags', 'addedTags', 'finalTags']
      END)
  );

CREATE OR REPLACE FUNCTION protect_album_change_preview() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.thread_id, NEW.input_message_id, NEW.album_id,
         NEW.album_updated_at, NEW.old_title, NEW.new_title, NEW.visibility, NEW.source_snapshots,
         NEW.authority_snapshot, NEW.snapshot_hash, NEW.expires_at, NEW.kind, NEW.media_snapshot,
         NEW.media_state_hash, NEW.source_album_id)
     IS DISTINCT FROM ROW(OLD.id, OLD.user_id, OLD.thread_id, OLD.input_message_id, OLD.album_id,
         OLD.album_updated_at, OLD.old_title, OLD.new_title, OLD.visibility, OLD.source_snapshots,
         OLD.authority_snapshot, OLD.snapshot_hash, OLD.expires_at, OLD.kind, OLD.media_snapshot,
         OLD.media_state_hash, OLD.source_album_id)
     OR (OLD.output_message_id IS NOT NULL AND NEW.output_message_id IS DISTINCT FROM OLD.output_message_id)
     OR (OLD.status <> 'pending' AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Album change snapshot and receipt are immutable' USING ERRCODE = '23514';
  END IF;
  IF (NEW.status IS DISTINCT FROM OLD.status AND (NEW.revision <> OLD.revision + 1 OR NEW.output_message_id IS NULL))
    OR (NEW.status = OLD.status AND NEW.revision <> OLD.revision) THEN
    RAISE EXCEPTION 'Only an album change decision can advance a bound proposal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
