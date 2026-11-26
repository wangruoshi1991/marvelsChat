ALTER TABLE chat_group_members
  ADD COLUMN muted_until timestamptz,
  ADD CONSTRAINT chat_group_members_mute_active_membership
    CHECK (muted_until IS NULL OR (left_at IS NULL AND isfinite(muted_until)));

-- Owners are protected from mute management. Clear an incoming owner's mute
-- when ownership is transferred or inherited after an account deletion.
CREATE FUNCTION clear_chat_group_mute_on_owner_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE chat_group_members SET muted_until = NULL
  WHERE group_id = NEW.id AND user_id = NEW.owner_user_id AND muted_until IS NOT NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clear_chat_group_mute_on_owner_change
AFTER UPDATE OF owner_user_id ON chat_groups
FOR EACH ROW WHEN (
  NEW.owner_user_id IS NOT NULL AND OLD.owner_user_id IS DISTINCT FROM NEW.owner_user_id
) EXECUTE FUNCTION clear_chat_group_mute_on_owner_change();

CREATE OR REPLACE FUNCTION refresh_chat_group_management(group_key char(36), departing_user char(36) DEFAULT NULL)
RETURNS TABLE(affected_user_id char(36))
LANGUAGE plpgsql AS $$
BEGIN
  -- The caller holds the group lock. Obtain all recipient row locks before
  -- assigning the timestamps that incremental sync uses across transactions.
  PERFORM t.id FROM chat_threads t
  JOIN chat_group_members m ON m.group_id = t.group_id AND m.user_id = t.user_id
  WHERE t.group_id = group_key AND (m.left_at IS NULL OR m.user_id = departing_user)
  ORDER BY t.user_id FOR NO KEY UPDATE OF t;

  RETURN QUERY
  WITH group_state AS (
    UPDATE chat_groups
    SET management_revision = management_revision + 1
    WHERE id = group_key
    RETURNING id, title, management_revision
  ), group_size AS (
    SELECT count(*) AS members
    FROM chat_group_members
    WHERE group_id = group_key AND left_at IS NULL
  )
  UPDATE chat_threads t SET
    title = CASE WHEN m.left_at IS NULL THEN g.title ELSE t.title END,
    status_text = CASE
      WHEN m.left_at IS NULL THEN s.members::text || ' 人群聊'
      WHEN m.departure_reason = 'removed' THEN '已被移出群聊'
      ELSE '已退出群聊'
    END,
    group_management_revision = g.management_revision,
    management_updated_at = clock_timestamp()
  FROM group_state g
  JOIN chat_group_members m ON m.group_id = g.id
  CROSS JOIN group_size s
  WHERE t.group_id = m.group_id AND t.user_id = m.user_id
    AND (m.left_at IS NULL OR m.user_id = departing_user)
  RETURNING t.user_id;
END;
$$;
