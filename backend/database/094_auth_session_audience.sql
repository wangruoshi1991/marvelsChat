ALTER TABLE auth_sessions
  ADD COLUMN audience VARCHAR(16) NOT NULL DEFAULT 'app',
  ADD CONSTRAINT chk_auth_sessions_audience CHECK (audience IN ('app', 'admin'));
