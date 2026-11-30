-- Consent invalidation and an operator's pause have different lifecycles.
-- Opting in again can enroll an unpaused profile in the unified backend.
-- Preserve older rolled-back markers conservatively; their original cause
-- cannot be inferred from the pre-091 schema.
CREATE OR REPLACE FUNCTION invalidate_media_retrieval_clip_consent() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.index_epoch IS DISTINCT FROM OLD.index_epoch
      OR (OLD.index_state = 'enabled' AND NEW.index_state <> 'enabled')
      OR NEW.consent_version IS DISTINCT FROM OLD.consent_version THEN
    DELETE FROM media_retrieval_clip_accounts
      WHERE user_id = OLD.user_id AND state <> 'rolled-back';
    -- Cascades delete derivatives for removed accounts. Explicit operator
    -- pauses survive, but their derivatives are also invalidated.
    DELETE FROM media_retrieval_clip_images WHERE user_id = OLD.user_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
