-- Anonymous usage metrics (ADR 019), in their own D1 database. No IP addresses or IP hashes.
-- Days are whole days since 1970-01-01 UTC; months are 'YYYY-MM' (UTC).

-- Raw events, kept 12 months. The client's event ID makes a resend a no-op.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('generate', 'app_opened')),
  count INTEGER CHECK (count IS NULL OR count > 0),
  format TEXT,
  platform TEXT NOT NULL,
  os TEXT NOT NULL,
  version TEXT NOT NULL,
  install_id TEXT NOT NULL,
  time INTEGER NOT NULL,
  day INTEGER NOT NULL,
  CHECK ((kind = 'generate') = (count IS NOT NULL AND format IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX events_day ON events (day);

-- Kept forever. format is '' for app_opened.
CREATE TABLE daily_totals (
  day INTEGER NOT NULL,
  kind TEXT NOT NULL,
  platform TEXT NOT NULL,
  os TEXT NOT NULL,
  version TEXT NOT NULL,
  format TEXT NOT NULL,
  events INTEGER NOT NULL,
  certificates INTEGER NOT NULL,
  installs INTEGER NOT NULL,
  PRIMARY KEY (day, kind, platform, os, version, format)
) WITHOUT ROWID;

-- Distinct active installs, overall (dimension 'all', value '') and split by one dimension:
-- platform, os, version, or format (installs that generated that format). Kept forever.
CREATE TABLE daily_installs (
  day INTEGER NOT NULL,
  dimension TEXT NOT NULL,
  value TEXT NOT NULL,
  installs INTEGER NOT NULL,
  PRIMARY KEY (day, dimension, value)
) WITHOUT ROWID;

CREATE TABLE monthly_installs (
  month TEXT NOT NULL,
  dimension TEXT NOT NULL,
  value TEXT NOT NULL,
  installs INTEGER NOT NULL,
  PRIMARY KEY (month, dimension, value)
) WITHOUT ROWID;

-- The last nightly rollup, for the admin page.
CREATE TABLE rollups (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  ran_at INTEGER NOT NULL,
  from_day INTEGER NOT NULL,
  to_day INTEGER NOT NULL,
  deleted INTEGER NOT NULL
);
