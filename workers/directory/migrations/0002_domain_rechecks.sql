-- Nightly re-check of verified domains (P12). A domain loses its verified status only after
-- three failed checks on different UTC days in a row; a DNS outage does not count.

-- Failed re-checks in a row, at most one per day. A successful check resets it.
ALTER TABLE domains ADD COLUMN failed_checks INTEGER NOT NULL DEFAULT 0 CHECK (failed_checks >= 0);
-- Day (days since 1970-01-01 UTC) of the last counted failure.
ALTER TABLE domains ADD COLUMN last_failed_day INTEGER;
-- Last scheduled attempt, whatever the outcome. Orders the queue, oldest first.
ALTER TABLE domains ADD COLUMN rechecked_at INTEGER;

CREATE INDEX domains_recheck ON domains (status, rechecked_at);
