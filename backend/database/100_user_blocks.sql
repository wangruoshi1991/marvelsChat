CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CONSTRAINT user_blocks_distinct_users CHECK (blocker_user_id <> blocked_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks (blocked_user_id, blocker_user_id);

ALTER TABLE users ADD COLUMN IF NOT EXISTS block_revision BIGINT NOT NULL DEFAULT 0;
