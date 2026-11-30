-- Manual invoice confirmation is independent of provider callback receipts.
-- Keep the audit after ordinary 180-day run/ledger retention; account deletion
-- still removes the subject's audit together with the other cost records.
CREATE TABLE media_retrieval_cost_reconciliations (
  id CHAR(36) PRIMARY KEY,
  ledger_id CHAR(36) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_run_id CHAR(36) NOT NULL,
  job_id CHAR(36),
  operation VARCHAR(40) NOT NULL CHECK (operation IN (
    'query-parse', 'query-embedding', 'query-rerank', 'image-description', 'image-embedding'
  )),
  legacy_class VARCHAR(40) NOT NULL CHECK (legacy_class IN (
    'image-index', 'video-index', 'legacy-search', 'legacy-mixed-video-embedding'
  )),
  operator_id CHAR(36) NOT NULL,
  database_role TEXT NOT NULL,
  ticket_reference VARCHAR(120) NOT NULL CHECK (ticket_reference ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$'),
  evidence_sha256 CHAR(64) NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  match_sha256 CHAR(64) NOT NULL UNIQUE CHECK (match_sha256 ~ '^[a-f0-9]{64}$'),
  verification_source VARCHAR(40) NOT NULL DEFAULT 'manual-provider-bill'
    CHECK (verification_source = 'manual-provider-bill'),
  result VARCHAR(20) NOT NULL CHECK (result IN ('charged', 'uncharged')),
  original_amount_fen BIGINT NOT NULL CHECK (original_amount_fen >= 0),
  verified_amount_fen BIGINT NOT NULL CHECK (verified_amount_fen >= 0),
  ledger_created_at TIMESTAMPTZ NOT NULL,
  unknown_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK ((result = 'charged' AND verified_amount_fen > 0)
    OR (result = 'uncharged' AND verified_amount_fen = 0)),
  CHECK (ledger_created_at <= unknown_at AND unknown_at <= confirmed_at)
);

CREATE INDEX idx_media_retrieval_reconciliations_retention
  ON media_retrieval_cost_reconciliations (confirmed_at);

CREATE INDEX idx_media_retrieval_reconciliations_user
  ON media_retrieval_cost_reconciliations (user_id);

CREATE INDEX idx_media_retrieval_cost_unsettled_run_owner
  ON media_retrieval_cost_ledger (agent_run_id, user_id)
  WHERE disposition IN ('reserved', 'unknown');

-- A manual decision is immutable. Account deletion and authorized retention
-- may remove it through the normal database lifecycle.
CREATE FUNCTION prevent_media_retrieval_cost_reconciliation_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Manual cost confirmation is immutable' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER trg_media_retrieval_cost_reconciliation_immutable
BEFORE UPDATE ON media_retrieval_cost_reconciliations
FOR EACH ROW EXECUTE FUNCTION prevent_media_retrieval_cost_reconciliation_update();

-- Existing automatic settlement can transition reserved to unknown, but an
-- unknown charge can change only in the same transaction as its manual audit.
CREATE FUNCTION require_media_retrieval_unknown_cost_confirmation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.disposition, NEW.amount_fen, NEW.settled_at)
      IS DISTINCT FROM (OLD.disposition, OLD.amount_fen, OLD.settled_at)
    AND (OLD.disposition = 'unknown' OR EXISTS (
      SELECT 1 FROM media_retrieval_cost_reconciliations audit WHERE audit.ledger_id = OLD.id
    ))
    AND NOT EXISTS (
      SELECT 1 FROM media_retrieval_cost_reconciliations audit
      WHERE OLD.disposition = 'unknown' AND audit.ledger_id = OLD.id AND audit.user_id = OLD.user_id
        AND audit.agent_run_id = OLD.agent_run_id
        AND audit.job_id IS NOT DISTINCT FROM OLD.job_id
        AND audit.operation = OLD.operation AND audit.original_amount_fen = OLD.amount_fen
        AND audit.ledger_created_at = OLD.created_at AND audit.unknown_at = OLD.settled_at
        AND audit.verified_amount_fen = NEW.amount_fen AND audit.confirmed_at = NEW.settled_at
        AND NEW.disposition = CASE audit.result WHEN 'charged' THEN 'estimated' ELSE 'released' END
    ) THEN
    RAISE EXCEPTION 'Unknown retrieval charge requires manual invoice confirmation'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_media_retrieval_unknown_cost_confirmation
BEFORE UPDATE OF disposition, amount_fen, settled_at ON media_retrieval_cost_ledger
FOR EACH ROW EXECUTE FUNCTION require_media_retrieval_unknown_cost_confirmation();


-- An audit insert is valid only if the matching ledger and confirmed result
-- also commit. Ordinary run retention can later remove the ledger itself.
CREATE FUNCTION require_media_retrieval_reconciled_ledger()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM media_retrieval_cost_ledger ledger
    WHERE ledger.id = NEW.ledger_id AND ledger.user_id = NEW.user_id
      AND ledger.agent_run_id = NEW.agent_run_id
      AND ledger.job_id IS NOT DISTINCT FROM NEW.job_id
      AND ledger.operation = NEW.operation AND ledger.created_at = NEW.ledger_created_at
      AND ledger.amount_fen = NEW.verified_amount_fen AND ledger.settled_at = NEW.confirmed_at
      AND ledger.disposition = CASE NEW.result WHEN 'charged' THEN 'estimated' ELSE 'released' END
  ) THEN
    RAISE EXCEPTION 'Manual cost confirmation requires the matching settled ledger'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_media_retrieval_reconciled_ledger
AFTER INSERT ON media_retrieval_cost_reconciliations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION require_media_retrieval_reconciled_ledger();
