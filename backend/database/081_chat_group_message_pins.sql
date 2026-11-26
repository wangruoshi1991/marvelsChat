-- Keep the revision when a pin is cleared so an older write cannot restore it.
CREATE TABLE chat_group_message_pins (
  group_id char(36) PRIMARY KEY REFERENCES chat_groups(id) ON DELETE CASCADE,
  revision bigint NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
  -- This logical reference survives deletion of an individual message copy.
  sender_user_id char(36),
  client_message_id char(36),
  duration varchar(10) CHECK (duration IN ('24h', '7d', 'indefinite')),
  pinned_at timestamptz,
  expires_at timestamptz,
  CHECK (
    (sender_user_id IS NULL AND client_message_id IS NULL AND duration IS NULL
      AND pinned_at IS NULL AND expires_at IS NULL)
    OR (sender_user_id IS NOT NULL AND client_message_id IS NOT NULL AND duration IS NOT NULL
      AND pinned_at IS NOT NULL AND (
        (duration = 'indefinite' AND expires_at IS NULL)
        OR (duration IN ('24h', '7d') AND expires_at IS NOT NULL AND expires_at > pinned_at)
      ))
  )
);
