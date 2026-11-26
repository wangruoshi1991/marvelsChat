-- Support deterministic history reads within the current generation. Deleted
-- copies remain in the table for idempotency but need not be scanned for pages.
CREATE INDEX idx_messages_history_visible
  ON chat_messages (thread_id, history_revision, created_at, id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_messages_history_recalled
  ON chat_messages (thread_id, history_revision, recalled_at)
  WHERE deleted_at IS NULL AND recalled_at IS NOT NULL;

CREATE INDEX idx_messages_history_quoted_recall
  ON chat_messages (thread_id, history_revision, (metadata -> 'replyTo' ->> 'recalledAt'))
  WHERE deleted_at IS NULL AND (metadata -> 'replyTo' ->> 'recalledAt') IS NOT NULL;
