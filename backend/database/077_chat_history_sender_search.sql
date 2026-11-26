-- Ordered sender lookup within a single current, visible group history.
CREATE INDEX idx_messages_history_sender
  ON chat_messages (thread_id, history_revision, (lower(metadata ->> 'senderUserId')), created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND recalled_at IS NULL AND sender_type = 'user'
    AND metadata -> 'workspaceContext' ->> 'nodeId' IS NULL
    AND metadata -> 'agentWorkspace' ->> 'id' IS NULL;
