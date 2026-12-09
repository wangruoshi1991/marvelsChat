ALTER TABLE users
  ADD COLUMN friend_code VARCHAR(16),
  ADD CONSTRAINT users_friend_code_key UNIQUE (friend_code),
  ADD CONSTRAINT chk_users_friend_code_format CHECK (friend_code ~ '^[0-9]{16}$');

CREATE FUNCTION allocate_user_friend_code(lock_candidate BOOLEAN DEFAULT TRUE) RETURNS VARCHAR(16)
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  entropy BIGINT;
  candidate VARCHAR(16);
BEGIN
  FOR attempt IN 1..10 LOOP
    entropy := ('x' || left(encode(sha256(uuid_send(gen_random_uuid())), 'hex'), 14))::bit(56)::bigint;
    -- Keep seven complete ranges of 10^16 outcomes to avoid modulo bias.
    CONTINUE WHEN entropy >= 70000000000000000;
    candidate := lpad((entropy % 10000000000000000)::text, 16, '0');

    -- Serialize allocation of a candidate without waiting on another insert.
    CONTINUE WHEN lock_candidate AND NOT pg_try_advisory_xact_lock(hashtextextended('marvels-chat:user-friend-code:' || candidate, 0));
    IF NOT EXISTS (SELECT FROM users WHERE friend_code = candidate) THEN
      RETURN candidate;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Could not allocate a unique friend code';
END;
$$;

-- The ALTER TABLE protects this backfill from concurrent user inserts, so
-- backfilling every account does not need to hold per-candidate locks.
DO $$
DECLARE
  user_row RECORD;
BEGIN
  FOR user_row IN SELECT id FROM users WHERE friend_code IS NULL LOOP
    UPDATE users SET friend_code = allocate_user_friend_code(FALSE) WHERE id = user_row.id;
  END LOOP;
END
$$;

ALTER TABLE users
  ALTER COLUMN friend_code SET DEFAULT allocate_user_friend_code(),
  ALTER COLUMN friend_code SET NOT NULL;
