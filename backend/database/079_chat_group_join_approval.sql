CREATE TABLE chat_group_join_codes (
  group_id char(36) PRIMARY KEY REFERENCES chat_groups(id) ON DELETE CASCADE,
  code_hash char(64) NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL
);

CREATE TABLE chat_group_join_requests (
  id uuid PRIMARY KEY,
  group_id char(36) NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  applicant_user_id char(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_title varchar(80) NOT NULL CHECK (length(trim(group_title)) > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE UNIQUE INDEX uniq_chat_group_pending_join_request
  ON chat_group_join_requests (group_id, applicant_user_id) WHERE status = 'pending';
CREATE INDEX idx_chat_group_join_requests_group
  ON chat_group_join_requests (group_id);
CREATE INDEX idx_chat_group_join_requests_applicant
  ON chat_group_join_requests (applicant_user_id, (status = 'pending') DESC, updated_at DESC, id DESC);
