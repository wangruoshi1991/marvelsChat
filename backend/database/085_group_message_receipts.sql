-- Members opt in individually. Advancing this epoch discards read receipts
-- from previous grants and protects against late ACKs from another device.
ALTER TABLE chat_group_members
  ADD COLUMN share_read_receipts boolean NOT NULL DEFAULT false,
  ADD COLUMN read_receipt_preference_revision bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT group_read_receipt_preference_scope
    CHECK (read_receipt_preference_revision >= 0 AND (left_at IS NULL OR NOT share_read_receipts));

CREATE FUNCTION reset_group_read_receipt_preference_on_leave()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.share_read_receipts := false;
  NEW.read_receipt_preference_revision := OLD.read_receipt_preference_revision + 1;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reset_group_read_receipt_preference_on_leave
  BEFORE UPDATE OF left_at ON chat_group_members
  FOR EACH ROW WHEN (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL)
  EXECUTE FUNCTION reset_group_read_receipt_preference_on_leave();

-- Only send/forward records populate the original recipient count. Keep
-- existing groups and messages intact and give no receipts to old messages.
ALTER TABLE chat_messages
  ADD COLUMN group_receipt_recipient_count smallint,
  ADD COLUMN group_receipt_delivered_at timestamptz,
  ADD COLUMN group_receipt_read_revision bigint,
  ADD CONSTRAINT group_message_receipt_sender_copy CHECK (
    group_receipt_recipient_count IS NULL OR COALESCE((
      group_receipt_recipient_count BETWEEN 0 AND 49
      AND sender_type = 'user' AND client_message_id IS NOT NULL
      AND metadata ->> 'source' = 'app' AND metadata ->> 'groupId' IS NOT NULL
      AND metadata ->> 'senderUserId' = user_id::text
    ), false)
  ),
  ADD CONSTRAINT group_message_receipt_recipient_copy CHECK (
    (group_receipt_read_revision IS NULL OR (
      group_receipt_delivered_at IS NOT NULL AND group_receipt_read_revision > 0
    ))
    AND (group_receipt_delivered_at IS NULL OR COALESCE((
      isfinite(group_receipt_delivered_at)
      AND sender_type = 'user' AND client_message_id IS NOT NULL
      AND metadata ->> 'source' = 'group' AND metadata ->> 'groupId' IS NOT NULL
      AND metadata ->> 'senderUserId' <> user_id::text
    ), false))
  );

-- Account deletion may SET NULL on a message before the thread is cascaded.
CREATE FUNCTION clear_group_message_receipt_on_owner_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.group_receipt_recipient_count := NULL;
  NEW.group_receipt_delivered_at := NULL;
  NEW.group_receipt_read_revision := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clear_group_message_receipt_on_owner_change
  BEFORE UPDATE OF user_id ON chat_messages
  FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id)
  EXECUTE FUNCTION clear_group_message_receipt_on_owner_change();

-- Status asks for at most fifty sender copies. Match their acknowledged
-- fan-out copies by request key without scanning unrelated groups or history.
CREATE INDEX idx_chat_messages_group_receipt_status
  ON chat_messages(client_message_id)
  WHERE group_receipt_delivered_at IS NOT NULL AND recalled_at IS NULL;
