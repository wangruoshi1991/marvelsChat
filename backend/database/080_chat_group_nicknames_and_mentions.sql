ALTER TABLE chat_group_members
  ADD COLUMN group_nickname varchar(30) CHECK (
    group_nickname IS NULL OR (
      length(group_nickname) > 0
      AND group_nickname = btrim(group_nickname)
      AND group_nickname !~ '[[:cntrl:]]'
    )
  );

CREATE INDEX idx_chat_messages_unread_group_mention
  ON chat_messages (thread_id, history_revision, unread_sequence)
  WHERE deleted_at IS NULL
    AND recalled_at IS NULL
    AND unread_sequence IS NOT NULL
    AND metadata @> '{"mentionedCurrentUser":true}'::jsonb;
