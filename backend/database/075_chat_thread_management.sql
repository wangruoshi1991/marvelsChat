ALTER TABLE chat_threads
  ADD COLUMN manual_unread boolean NOT NULL DEFAULT false,
  ADD COLUMN hidden_at timestamptz,
  ADD COLUMN history_revision bigint NOT NULL DEFAULT 0 CHECK (history_revision >= 0),
  ADD COLUMN management_updated_at timestamptz;

-- Stamp each message with its local owner's history generation. A history
-- response taken before a clear can then be discarded even if it arrives last.
ALTER TABLE chat_messages
  ADD COLUMN history_revision bigint NOT NULL DEFAULT 0 CHECK (history_revision >= 0),
  ADD COLUMN thread_preferences_revision bigint NOT NULL DEFAULT 0 CHECK (thread_preferences_revision >= 0);
