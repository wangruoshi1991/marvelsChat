CREATE TABLE album_change_previews (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id CHAR(36) NOT NULL,
  input_message_id CHAR(36) NOT NULL UNIQUE,
  output_message_id CHAR(36) UNIQUE,
  album_id CHAR(36) NOT NULL,
  album_updated_at TIMESTAMPTZ NOT NULL,
  old_title VARCHAR(120) NOT NULL,
  new_title VARCHAR(120) NOT NULL,
  visibility VARCHAR(20) NOT NULL CHECK (visibility IN ('private', 'friends', 'public')),
  source_snapshots JSONB NOT NULL CHECK (jsonb_typeof(source_snapshots) = 'array' AND jsonb_array_length(source_snapshots) BETWEEN 1 AND 100),
  authority_snapshot JSONB NOT NULL CHECK (jsonb_typeof(authority_snapshot) = 'object'),
  snapshot_hash CHAR(64) NOT NULL CHECK (snapshot_hash ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'expired', 'superseded', 'changed', 'revoked')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  confirmation_key VARCHAR(160),
  expires_at TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ,
  FOREIGN KEY (thread_id, user_id) REFERENCES chat_threads(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (input_message_id, user_id, thread_id) REFERENCES chat_messages(id, user_id, thread_id) ON DELETE CASCADE,
  FOREIGN KEY (output_message_id, user_id, thread_id) REFERENCES chat_messages(id, user_id, thread_id) ON DELETE CASCADE,
  CHECK (old_title <> new_title AND length(btrim(new_title)) > 0),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((status = 'confirmed') = (confirmation_key IS NOT NULL))
);

CREATE UNIQUE INDEX idx_album_change_pending_thread ON album_change_previews(user_id, thread_id) WHERE status = 'pending';

CREATE FUNCTION protect_album_change_preview() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.thread_id, NEW.input_message_id, NEW.album_id,
         NEW.album_updated_at, NEW.old_title, NEW.new_title, NEW.visibility, NEW.source_snapshots,
         NEW.authority_snapshot, NEW.snapshot_hash, NEW.expires_at)
     IS DISTINCT FROM ROW(OLD.id, OLD.user_id, OLD.thread_id, OLD.input_message_id, OLD.album_id,
         OLD.album_updated_at, OLD.old_title, OLD.new_title, OLD.visibility, OLD.source_snapshots,
         OLD.authority_snapshot, OLD.snapshot_hash, OLD.expires_at)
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

CREATE TRIGGER trg_protect_album_change_preview BEFORE UPDATE ON album_change_previews
  FOR EACH ROW EXECUTE FUNCTION protect_album_change_preview();
