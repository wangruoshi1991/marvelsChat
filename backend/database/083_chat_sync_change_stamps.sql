ALTER TABLE chat_messages
  ADD COLUMN sync_created_xid xid8,
  ADD COLUMN sync_changed_xid xid8;

ALTER TABLE chat_threads
  ADD COLUMN sync_history_xid xid8;

CREATE FUNCTION stamp_ordinary_chat_message_sync_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM chat_threads t
    WHERE t.id = NEW.thread_id AND t.user_id = NEW.user_id
      AND t.history_revision = NEW.history_revision
      AND t.agent_id IS NULL AND (
        (t.kind = 'direct' AND t.peer_user_id IS NOT NULL) OR
        (t.kind = 'group' AND t.group_id IS NOT NULL)
      )
  ) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.sync_created_xid := pg_current_xact_id();
  ELSE
    NEW.sync_changed_xid := pg_current_xact_id();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER stamp_ordinary_chat_message_sync_insert
  BEFORE INSERT ON chat_messages
  FOR EACH ROW EXECUTE FUNCTION stamp_ordinary_chat_message_sync_change();

CREATE TRIGGER stamp_ordinary_chat_message_sync_update
  BEFORE UPDATE OF deleted_at, recalled_at, metadata ON chat_messages
  FOR EACH ROW WHEN (
    OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR
    OLD.recalled_at IS DISTINCT FROM NEW.recalled_at OR
    (OLD.metadata -> 'replyTo' ->> 'recalledAt') IS DISTINCT FROM
      (NEW.metadata -> 'replyTo' ->> 'recalledAt')
  ) EXECUTE FUNCTION stamp_ordinary_chat_message_sync_change();

CREATE FUNCTION stamp_ordinary_chat_history_sync_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.sync_history_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;

CREATE TRIGGER stamp_ordinary_chat_history_sync_update
  BEFORE UPDATE OF history_revision ON chat_threads
  FOR EACH ROW WHEN (
    OLD.history_revision IS DISTINCT FROM NEW.history_revision AND
    NEW.agent_id IS NULL AND (
      (NEW.kind = 'direct' AND NEW.peer_user_id IS NOT NULL) OR
      (NEW.kind = 'group' AND NEW.group_id IS NOT NULL)
    )
  ) EXECUTE FUNCTION stamp_ordinary_chat_history_sync_change();

CREATE INDEX idx_chat_messages_sync_created
  ON chat_messages (user_id, sync_created_xid, id)
  WHERE sync_created_xid IS NOT NULL;

CREATE INDEX idx_chat_messages_sync_changed
  ON chat_messages (user_id, sync_changed_xid, id)
  WHERE sync_changed_xid IS NOT NULL;

CREATE INDEX idx_chat_threads_sync_history
  ON chat_threads (user_id, sync_history_xid, id)
  WHERE sync_history_xid IS NOT NULL;
