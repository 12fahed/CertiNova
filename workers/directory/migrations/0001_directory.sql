-- Issuer directory (P8). Times are Unix milliseconds unless the column says "day":
-- whole days since 1970-01-01 UTC, as in the signed record's `t`.

-- One issuer per team. The name is copied from Supabase on every authenticated call.
CREATE TABLE issuers (
  team_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE keys (
  -- Lower-case hex of SHA-256(public key)[0..8].
  key_id TEXT PRIMARY KEY CHECK (length(key_id) = 16),
  -- base64url of the raw 32-byte Ed25519 public key.
  public_key TEXT NOT NULL UNIQUE CHECK (length(public_key) = 43),
  team_id TEXT NOT NULL REFERENCES issuers (team_id),
  label TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired', 'compromised')),
  retired_at INTEGER,
  compromised_from INTEGER CHECK (compromised_from >= 0),
  CHECK ((status = 'compromised') = (compromised_from IS NOT NULL))
);
CREATE INDEX keys_team ON keys (team_id, status);

CREATE TABLE domains (
  team_id TEXT NOT NULL REFERENCES issuers (team_id),
  -- Lower-case ASCII (punycode), no trailing dot.
  domain TEXT NOT NULL,
  token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'failed')),
  created_at INTEGER NOT NULL,
  verified_at INTEGER,
  last_checked_at INTEGER,
  PRIMARY KEY (team_id, domain)
) WITHOUT ROWID;
-- A verified domain belongs to one team at a time.
CREATE UNIQUE INDEX domains_verified ON domains (domain) WHERE status = 'verified';

CREATE TABLE revocations (
  key_id TEXT NOT NULL REFERENCES keys (key_id),
  -- Lower-case hex of the record's 16-byte `id`.
  certificate_id TEXT NOT NULL CHECK (length(certificate_id) = 32),
  team_id TEXT NOT NULL,
  revoked_at INTEGER NOT NULL,
  reason TEXT CHECK (
    reason IN ('unspecified', 'issued_in_error', 'superseded', 'withdrawn', 'key_compromise', 'fraud')
  ),
  PRIMARY KEY (key_id, certificate_id)
) WITHOUT ROWID;

-- Version of each key's revocation list. Bumped in the same batch as every change.
CREATE TABLE revocation_lists (
  key_id TEXT PRIMARY KEY REFERENCES keys (key_id),
  sequence INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE published_designs (
  team_id TEXT NOT NULL REFERENCES issuers (team_id),
  -- Lower-case hex of SHA-256(snapshot)[0..16], the record's `d`.
  hash TEXT NOT NULL CHECK (length(hash) = 32),
  object_key TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (team_id, hash)
) WITHOUT ROWID;
CREATE INDEX published_designs_hash ON published_designs (hash);

-- Kept for later review by an admin. No admin UI yet.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  key_id TEXT,
  team_id TEXT,
  reason TEXT NOT NULL CHECK (
    reason IN ('impersonation', 'fraudulent_certificates', 'compromised_key', 'spam', 'other')
  ),
  message TEXT CHECK (message IS NULL OR length(message) <= 1000),
  -- SHA-256 of the IP with that day's salt. Unlinkable once the salt is deleted.
  reporter_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at INTEGER NOT NULL,
  CHECK ((key_id IS NULL) <> (team_id IS NULL))
);
CREATE INDEX reports_reporter ON reports (reporter_hash, created_at);

-- One random salt per day for hashing IPs. Older days are deleted.
CREATE TABLE ip_salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
);
