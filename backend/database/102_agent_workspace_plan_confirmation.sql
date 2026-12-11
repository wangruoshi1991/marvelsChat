ALTER TABLE agent_workspaces DROP CONSTRAINT agent_workspaces_status_check;
ALTER TABLE agent_workspaces ADD CONSTRAINT agent_workspaces_status_check
  CHECK (status IN ('queued', 'running', 'waiting_input', 'awaiting_plan_confirmation',
    'awaiting_confirmation', 'succeeded', 'failed', 'interrupted', 'cancelling', 'cancelled'));

ALTER TABLE agent_workspace_rounds DROP CONSTRAINT agent_workspace_rounds_status_check;
ALTER TABLE agent_workspace_rounds ADD CONSTRAINT agent_workspace_rounds_status_check
  CHECK (status IN ('queued', 'running', 'waiting_input', 'awaiting_plan_confirmation',
    'awaiting_confirmation', 'succeeded', 'failed', 'interrupted', 'cancelling', 'cancelled'));

ALTER TABLE agent_workspaces DROP CONSTRAINT agent_workspaces_last_operation_check;
ALTER TABLE agent_workspaces ADD CONSTRAINT agent_workspaces_last_operation_check
  CHECK (last_operation IN ('cancel', 'confirm', 'reject', 'reply', 'continue', 'approve_plan'));

DROP INDEX idx_agent_workspaces_deadline;
CREATE INDEX idx_agent_workspaces_deadline ON agent_workspaces (deadline_at, id)
  WHERE status IN ('queued', 'running', 'waiting_input', 'awaiting_plan_confirmation', 'cancelling');
