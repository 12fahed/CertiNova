-- Nightly reconcile with Supabase (P12, threat model F5). Keys of deleted teams, and keys whose
-- registering member left the team, are retired by the directory itself.

-- Last reconcile of the team, Unix ms. Orders the queue, oldest first; NULL first of all.
ALTER TABLE issuers ADD COLUMN reconciled_at INTEGER;
CREATE INDEX issuers_reconcile ON issuers (reconciled_at);

-- Why the directory retired the key. NULL when the team retired it.
ALTER TABLE keys ADD COLUMN retired_reason TEXT
  CHECK (retired_reason IS NULL OR retired_reason IN ('team_deleted', 'member_left'));
