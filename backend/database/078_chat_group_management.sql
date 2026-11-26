ALTER TABLE chat_groups
  ADD COLUMN owner_user_id char(36) REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN announcement varchar(500) NOT NULL DEFAULT '',
  ADD COLUMN management_revision bigint NOT NULL DEFAULT 1 CHECK (management_revision > 0);

ALTER TABLE chat_group_members
  ADD COLUMN role varchar(6) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  ADD COLUMN departure_reason varchar(7) NOT NULL DEFAULT 'left' CHECK (departure_reason IN ('left', 'removed'));

ALTER TABLE chat_threads
  ADD COLUMN group_management_revision bigint NOT NULL DEFAULT 0 CHECK (group_management_revision >= 0);

CREATE INDEX idx_chat_groups_owner ON chat_groups(owner_user_id) WHERE owner_user_id IS NOT NULL;

-- The historical creator remains the idempotency subject after an exit or transfer.
UPDATE chat_groups g SET owner_user_id = (
  SELECT m.user_id
  FROM chat_group_members m
  JOIN users u ON u.id = m.user_id
  WHERE m.group_id = g.id AND m.left_at IS NULL
  ORDER BY (u.status = 'active') DESC,
    (m.user_id IS NOT DISTINCT FROM g.creator_user_id) DESC, m.joined_at, m.user_id
  LIMIT 1
);

UPDATE chat_threads t SET group_management_revision = g.management_revision,
  management_updated_at = clock_timestamp()
FROM chat_group_members m
JOIN chat_groups g ON g.id = m.group_id
WHERE t.group_id = m.group_id AND t.user_id = m.user_id;

-- Call with the group row locked. Former members keep their last projection.
CREATE FUNCTION refresh_chat_group_management(group_key char(36), departing_user char(36) DEFAULT NULL)
RETURNS TABLE(affected_user_id char(36))
LANGUAGE sql AS $$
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
$$;

-- The account foreign key cascades through membership here. Cover direct
-- database deletion as well as the application account-deletion route.
CREATE FUNCTION refresh_chat_group_after_member_deletion()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_owner char(36);
  successor char(36);
BEGIN
  IF OLD.left_at IS NOT NULL THEN
    RETURN OLD;
  END IF;

  SELECT owner_user_id INTO current_owner
  FROM chat_groups WHERE id = OLD.group_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN OLD;
  END IF;

  -- ON DELETE SET NULL may run before or after this membership cascade.
  IF current_owner IS NULL OR current_owner = OLD.user_id THEN
    SELECT m.user_id INTO successor
    FROM chat_group_members m
    JOIN users u ON u.id = m.user_id
    WHERE m.group_id = OLD.group_id AND m.left_at IS NULL
    ORDER BY (u.status = 'active') DESC, (m.role = 'admin') DESC, m.joined_at, m.user_id
    LIMIT 1;

    UPDATE chat_group_members SET role = 'member'
    WHERE group_id = OLD.group_id AND user_id = successor AND role = 'admin';

    UPDATE chat_groups SET owner_user_id = successor WHERE id = OLD.group_id;
  END IF;

  PERFORM refresh_chat_group_management(OLD.group_id);
  RETURN OLD;
END;
$$;

CREATE TRIGGER chat_group_member_delete_refresh
AFTER DELETE ON chat_group_members
FOR EACH ROW EXECUTE FUNCTION refresh_chat_group_after_member_deletion();
