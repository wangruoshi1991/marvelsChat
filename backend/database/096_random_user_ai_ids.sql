CREATE FUNCTION generate_random_user_ai_id() RETURNS VARCHAR(12)
LANGUAGE SQL VOLATILE AS $$
  SELECT chr(65 + get_byte(random_bytes, 0) % 26)
      || left(translate(encode(substring(random_bytes FROM 2), 'base64'), '+/', 'xy'), 11)
  FROM (SELECT sha256(uuid_send(gen_random_uuid())) AS random_bytes) AS entropy;
$$;

ALTER TABLE users
  ADD COLUMN ai_id_random VARCHAR(12),
  ADD CONSTRAINT users_ai_id_random_key UNIQUE (ai_id_random),
  ADD CONSTRAINT chk_users_ai_id_random_format CHECK (ai_id_random ~ '^[A-Za-z][A-Za-z0-9]{11}$');

-- The ALTER TABLE above serializes the backfill with concurrent user inserts.
DO $$
DECLARE
  user_row RECORD;
  candidate VARCHAR(12);
BEGIN
  FOR user_row IN SELECT id FROM users WHERE ai_id_random IS NULL LOOP
    LOOP
      candidate := generate_random_user_ai_id();
      EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE ai_id_random = candidate);
    END LOOP;
    UPDATE users SET ai_id_random = candidate WHERE id = user_row.id;
  END LOOP;
END
$$;

ALTER TABLE users
  ALTER COLUMN ai_id_random SET DEFAULT generate_random_user_ai_id(),
  ALTER COLUMN ai_id_random SET NOT NULL;
