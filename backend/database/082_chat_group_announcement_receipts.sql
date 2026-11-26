ALTER TABLE chat_groups
  ADD COLUMN announcement_version bigint NOT NULL DEFAULT 0
    CHECK (announcement_version BETWEEN 0 AND 9007199254740991),
  ADD COLUMN announcement_updated_at timestamptz,
  ADD CONSTRAINT chat_groups_announcement_version_timestamp
    CHECK ((announcement_version = 0) = (announcement_updated_at IS NULL));

ALTER TABLE chat_group_members
  ADD COLUMN announcement_read_version bigint NOT NULL DEFAULT 0
    CHECK (announcement_read_version BETWEEN 0 AND 9007199254740991);
