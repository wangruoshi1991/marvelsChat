CREATE INDEX IF NOT EXISTS idx_chat_messages_image_history
  ON chat_messages (thread_id, history_revision, created_at, id)
  WHERE deleted_at IS NULL AND recalled_at IS NULL AND sender_type <> 'agent'
    AND metadata -> 'workspaceContext' ->> 'nodeId' IS NULL
    AND metadata -> 'agentWorkspace' ->> 'id' IS NULL
    AND metadata -> 'mergedForward' IS NULL
    AND metadata -> 'attachments' @> '[{"kind":"image"}]'::jsonb;
