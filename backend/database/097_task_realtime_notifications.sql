CREATE FUNCTION notify_task_realtime_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.revision IS NOT DISTINCT FROM OLD.revision THEN
    RETURN NULL;
  END IF;

  PERFORM pg_notify('miaoxun_task_changes', json_build_object(
    'type', TG_ARGV[0], 'userId', NEW.user_id, 'id', NEW.id, 'revision', NEW.revision
  )::text);
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_ai_tasks_realtime_change
  AFTER INSERT OR UPDATE OF revision ON ai_tasks
  FOR EACH ROW EXECUTE FUNCTION notify_task_realtime_change('tasks.changed');

CREATE TRIGGER trg_agent_workspaces_realtime_change
  AFTER INSERT OR UPDATE OF revision ON agent_workspaces
  FOR EACH ROW EXECUTE FUNCTION notify_task_realtime_change('workspaces.changed');
