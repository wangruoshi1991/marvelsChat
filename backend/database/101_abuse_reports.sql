CREATE TABLE IF NOT EXISTS abuse_reports (
  id CHAR(36) PRIMARY KEY,
  reporter_user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id CHAR(36) REFERENCES users(id) ON DELETE SET NULL,
  target_type VARCHAR(10) NOT NULL CHECK (target_type IN ('user', 'message')),
  target_id CHAR(36) NOT NULL,
  reason VARCHAR(20) NOT NULL CHECK (reason IN ('spam', 'harassment', 'other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT abuse_reports_distinct_user CHECK (reporter_user_id <> reported_user_id),
  CONSTRAINT abuse_reports_unique_target UNIQUE (reporter_user_id, target_type, target_id)
);
