# Directory Worker

The public issuer directory (ADR [005](../../docs/adr/005-use-cloudflare-for-public-data.md), [017](../../docs/adr/017-verification-needs-an-account.md)). A Cloudflare Worker with Hono and D1.

- The issuer is a team. Signed-in owners and admins register keys, revoke certificates, verify domains and publish designs.
- Private keys never leave the device. The Worker never signs certificates. It signs only revocation lists, with its own key.
- Verifiers read keys, revocation lists and designs without an account.
- It also takes the apps' anonymous usage events (ADR [019](../../docs/adr/019-count-usage-anonymously-per-install.md)) into a separate D1 database, rolls them up nightly and shows the totals on `/admin` behind Cloudflare Access.

The typed client and the API contract (types, error codes, limits) are in [`@certinova/directory-client`](../../packages/directory-client). The revocation list format is in [`packages/record/SPEC.md`, Appendix A](../../packages/record/SPEC.md#appendix-a-signed-revocation-lists-version-1).

## Layout

```
src/
  app.ts          routes, CORS, error handler
  index.ts        fetch and the scheduled handler (scheduled.ts: rollup, domain re-check, reconcile, backup)
  deps.ts         production wiring from the bindings
  routes/         public.ts (no account), team.ts (signed in), events.ts (usage), admin.ts
  services/       keys, domains, domain-recheck, revocations, designs, reports, metrics, backup
  stores/         storage interfaces (types.ts) and their D1 implementations (d1/)
  auth/           TokenVerifier (Supabase JWKS), TeamAuthority (PostgREST with the user's token),
                  AccessVerifier (Cloudflare Access JWT for /admin)
  admin/          the server-rendered /admin page
  dns/            DnsResolver (DNS over HTTPS)
  storage/        ObjectStore (S3 now, R2 later; in-memory for tests)
  limits/         rate limiters and the day-salted IP hash
  backup/         D1 dump (dump.ts), the encrypted .cnbak format (format.ts), retention, config
migrations/       D1 schema of the directory (DB)
migrations-metrics/  D1 schema of the usage metrics (METRICS)
scripts/          backup-keygen and backup-restore (Node)
test/             Vitest in workerd, with fakes for Supabase, DNS and storage
```

Routes call services. Services use only the small interfaces in `stores/types.ts`, `auth/`, `dns/` and `storage/`, so tests swap any of them.

## API

All bodies are JSON unless stated. Errors are `{ "error": { "code", "message" } }`; the codes are stable (`ErrorCode` in the client package). IDs: key IDs are 16 lower-case hex characters (`SHA-256(public key)[0..8]`), design hashes 32 lower-case hex characters, certificate IDs base64url of the record's 16-byte `id`, team IDs Supabase UUIDs. Times are ISO 8601; `createdOn`, `retiredOn`, `compromisedFrom` and `from` are day numbers (days since 1970-01-01 UTC, the record's `t`).

### Public

No account. CORS allows any origin. Rate-limited per IP (`RL_PUBLIC`, 300 a minute).

| Route                             | Returns                                                                                                                            | Cache                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `GET /health`                     | `{ status: 'ok' }`                                                                                                                 | none                                                       |
| `GET /v1/directory-key`           | `{ algorithm: 'Ed25519', keyId, publicKey }`: the key that signs revocation lists. Pin it.                                         | 1 hour                                                     |
| `GET /v1/keys/:keyId`             | `{ key: { keyId, publicKey, status, createdOn, retiredOn, compromisedFrom, issuer: { id, name, domains } } }`. 404 `key_not_found` | `max-age=60, stale-while-revalidate=600`, ETag, edge cache |
| `GET /v1/keys/:keyId/revocations` | The signed list (`application/cbor`). `ETag: "<keyId>.<sequence>"`, `X-Revocation-Sequence`. 404 `key_not_found`                   | `max-age=60, stale-while-revalidate=60`, edge cache        |
| `GET /v1/designs/:hash`           | The snapshot bytes (`application/octet-stream`). 404 `design_not_found`                                                            | `max-age=31536000, immutable`, edge cache                  |
| `POST /v1/reports`                | `{ keyId }` or `{ teamId }`, `reason`, optional `message` (≤ 1,000 characters). 201 `{ report: { id } }`                           | none                                                       |

All cached routes answer `If-None-Match` with 304. 404s carry `max-age=30`. Report reasons: `impersonation`, `fraudulent_certificates`, `compromised_key`, `spam`, `other`. Reports are kept for later admin review (no admin UI yet). Errors: `invalid_body`, `report_target_not_found` (404), `rate_limited` (429, `RL_REPORT`: 5 a minute per IP), `report_limit` (429, 10 a day per IP).

### Usage events

`POST /v1/events` takes anonymous usage events from the web and desktop apps (ADR [019](../../docs/adr/019-count-usage-anonymously-per-install.md)). No account. CORS allows only `ALLOWED_ORIGINS`. The contract (`UsageEvent`, `USAGE_LIMITS`) is in the client package.

Body: `{ "events": [...] }`, 1 to 50 events, at most 32 KiB, all from one install. Each event has exactly these fields:

| Field       | Value                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------- |
| `id`        | UUID. A repeated ID is stored once                                                       |
| `kind`      | `generate` or `app_opened`                                                               |
| `count`     | `generate` only: certificates in the run, an integer from 1 to 50,000                    |
| `format`    | `generate` only: `pdf-zip`, `pdf-combined` or `png-zip`                                  |
| `platform`  | `web` or `desktop`                                                                       |
| `os`        | `windows`, `macos`, `linux`, `android`, `ios`, `chromeos` or `other`                     |
| `version`   | App version, `MAJOR.MINOR.PATCH` with an optional pre-release tag, at most 32 characters |
| `installId` | UUID made on the device's first run                                                      |
| `time`      | Unix ms. At most 1 hour ahead of the Worker's clock and at most 30 days old              |

The answer is `200 { "results": [{ "status": "accepted" | "duplicate" | "rejected", "reason"? }] }`, one per event in order. The client deletes all three: a rejected event is never sent again. A malformed request as a whole is `400` (or `413` when too large), which the client also drops. `429 rate_limited` (`Retry-After: 60`) comes from `RL_EVENTS_IP` (120 requests a minute per day-salted IP hash) or `RL_EVENTS_INSTALL` (30 a minute per install ID); the client keeps its events and waits.

Why these limits: a run draws one recipient list, and a list holds at most 50,000 rows, so a larger `count` is impossible. The app's outbox drops events older than 30 days, and the nightly rollup recomputes the last 31 days, so every accepted event lands in its own day even when an offline device delivers it late. An hour of skew allows for device clocks that are a little off.

The metrics database stores only the fields above plus the UTC day. No IP, no IP hash, no user agent. The IP hash is only the rate-limit key.

### Admin

`GET /admin` (and `?days=90`) is an HTML page: certificates generated per day (last 30 or 90 days) and per month (last 12), active installs per day and per month, and both split by platform, OS family, app version and format. Plain tables with inline SVG bars; no scripts, no external requests, and a CSP that allows only the page's own stylesheet by hash. Days and months are UTC.

Cloudflare Access protects it, and the Worker checks again: it verifies the `Cf-Access-Jwt-Assertion` token against `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` (`RS256`, `iss`, `aud = ACCESS_AUD`, `exp`). Without both variables, or without a valid token, the answer is `403` and no data. For local development only, `ADMIN_DEV_BYPASS=true` skips the check for requests to `localhost` or `127.0.0.1`; on any other host it is ignored.

### Scheduled jobs

Four cron triggers (UTC) run the `scheduled` handler. Each job is separate: one failing is logged
(`scheduled_job_failed`) and never stops the others.

| Cron         | Job                                                         |
| ------------ | ----------------------------------------------------------- |
| `17 3 * * *` | Usage rollup and retention (below)                          |
| `27 3 * * *` | Domain re-check ([Domains](#domains))                       |
| `37 3 * * *` | Reconcile with Supabase ([below](#reconcile-with-supabase)) |
| `47 3 * * *` | Encrypted D1 backup ([Backups](#backups))                   |

The usage rollup:

1. Recomputes `daily_totals` (per day × kind × platform × OS × version × format: events, certificates, distinct installs) and `daily_installs` (distinct installs per day, overall and per dimension) for the last 31 days and tomorrow, with upserts, so it is safe to run again and late events are counted.
2. Recomputes `monthly_installs` for the calendar months those days touch.
3. Deletes raw events older than 365 days. Totals are kept forever.

### Team

`Authorization: Bearer <Supabase access token>`. CORS allows only `ALLOWED_ORIGINS`. Every call:

1. Verifies the token against the Supabase JWKS (`ES256`, `RS256` or `EdDSA`; `iss`, `aud = authenticated`, `exp`; anonymous accounts refused). `401 missing_token`, `401 invalid_token`, `503 auth_unavailable`.
2. Reads the caller's `team_members.role` and `teams.name` through PostgREST with the caller's own token, so RLS applies. No service-role key. `403 not_member`.
3. Copies the team name into the directory.

Reads need any role. Writes need owner or admin (`403 forbidden` for editors and viewers) and are rate-limited per user (`RL_WRITE`, 60 a minute; `429 rate_limited`).

| Route                                             | Who          | Body → result                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/teams/:teamId/keys`                      | member       | `{ keys: TeamKey[] }`                                                                                                                                                                                                                                                         |
| `POST /v1/teams/:teamId/keys`                     | owner, admin | `{ publicKey, label, issuedAt, signature }` → 201 `{ key }`. `400 proof_expired`, `400 proof_invalid`, `409 key_exists` (any team), `409 key_limit` (20 active keys)                                                                                                          |
| `POST /v1/teams/:teamId/keys/:keyId/retire`       | owner, admin | → `{ key }`. Stops new use; old certificates still verify. Repeats are harmless. `404 key_not_found`, `409 key_compromised`                                                                                                                                                   |
| `POST /v1/teams/:teamId/keys/:keyId/compromise`   | owner, admin | `{ from: day }` → `{ key }`. Certificates with `t ≥ from` stop verifying. `from` can only move earlier (`409 compromise_later`) and not past today (`400 invalid_body`)                                                                                                       |
| `GET /v1/teams/:teamId/domains`                   | member       | `{ domains: TeamDomain[] }`                                                                                                                                                                                                                                                   |
| `POST /v1/teams/:teamId/domains`                  | owner, admin | `{ domain }` → 201 (or 200 if it exists) `{ domain }` with `record: { type: 'TXT', name: '_certinova.<domain>', value: 'certinova-verify=<token>' }`. `400 domain_invalid`, `409 domain_limit` (10)                                                                           |
| `POST /v1/teams/:teamId/domains/:domain/check`    | owner, admin | → `{ domain }` with `verified` or `failed`. `429 check_too_soon` (30 s, `Retry-After`), `409 domain_taken`, `502 dns_unavailable`                                                                                                                                             |
| `DELETE /v1/teams/:teamId/domains/:domain`        | owner, admin | 204. `404 domain_not_found`                                                                                                                                                                                                                                                   |
| `POST /v1/teams/:teamId/revocations`              | owner, admin | `{ keyId, ids: base64url[] (1–5,000), reason? }` → `{ keyId, changed, sequence }`. Idempotent. `404 key_not_found` (key of another team), `409 revocation_limit` (100,000 per key)                                                                                            |
| `POST /v1/teams/:teamId/revocations/undo`         | owner, admin | `{ keyId, ids }` → `{ keyId, changed, sequence }`                                                                                                                                                                                                                             |
| `GET /v1/teams/:teamId/designs`                   | member       | `{ designs: PublishedDesign[] }`                                                                                                                                                                                                                                              |
| `POST /v1/teams/:teamId/designs?fontLicence=true` | owner, admin | Raw bytes, `application/octet-stream`, ≤ 10 MiB → 201 (or 200 if already published) `{ design: { hash, size, createdAt, createdBy } }`. `400 font_licence_required`, `415 unsupported_media_type`, `413 design_too_large`, `409 design_limit` (25), `502 storage_unavailable` |
| `DELETE /v1/teams/:teamId/designs/:hash`          | owner, admin | 204. `404 design_not_found`                                                                                                                                                                                                                                                   |

Revocation reasons: `unspecified`, `issued_in_error`, `superseded`, `withdrawn`, `key_compromise`, `fraud`. No free text.

### Key registration proof

The new key signs, with Ed25519, the UTF-8 text

```
certinova:register:<teamId>:<publicKey>:<issuedAt>
```

- `teamId`: the lower-case team UUID.
- `publicKey`: the base64url (no padding) of the raw 32-byte public key, exactly as sent.
- `issuedAt`: Unix milliseconds as a decimal integer, exactly as sent. It must be within 5 minutes of the Worker's clock.

`registrationMessage()` in the client package builds it, and `keys.register(signer, label)` does the whole call. A non-extractable Web Crypto key works: `crypto.subtle.sign('Ed25519', privateKey, message)`. A replay is refused: the public key is unique, the message names the team, and it expires after 5 minutes.

### Reconcile with Supabase

Teams are deleted and members leave in Supabase; the directory would never hear of it. Every night `src/services/reconcile.ts` asks Supabase about the teams in `issuers` and retires keys (threat model F5, [ADR 020](../../docs/adr/020-warn-on-keys-reported-compromised.md)):

- Up to 500 teams a run, never reconciled first, then the oldest, each at most once in 20 hours. Supabase gets one call per 100 teams.
- A team Supabase remembers deleting: every `active` key is retired with `retired_reason = 'team_deleted'`.
- A team that exists: every `active` key whose `created_by` is no longer a member is retired with `member_left`.
- `retired_at` is the run's time, so the public lookup shows today as `retiredOn` and the reason as `retiredReason`. Certificates dated on or before it keep verifying.
- Retired keys are never un-retired. Compromised keys are never changed. Verified domains and published designs stay.
- A team Supabase never saw (`unknown`) is left alone, so a wrong `SUPABASE_URL` cannot retire every key.
- If Supabase refuses or does not answer, the run stops, logs `reconcile_stopped`, and those teams are tried the next night. Each run logs `reconcile` with the counts; each retired key logs `key_retired` with its reason.

**Least privilege.** The Worker has no service-role key. It calls one function, `public.directory_reconcile(token, team_ids)`, as `anon` with the `DIRECTORY_RECONCILE_TOKEN` secret, and Supabase checks the token's SHA-256 against `private.directory_reconcile_tokens` ([`supabase/README.md`](../../supabase/README.md#directory-reconcile)). The token opens only a read-only answer (team state and member user IDs) for team IDs that are already public in the directory. A service-role key would open the whole database, bypassing RLS, from a Worker that also serves public traffic. Without the token, the job logs `reconcile_skipped` and does nothing.

### Domains

Names are lower-cased and IDNs become punycode. IP addresses, wildcards, single labels, ports and paths are refused. The check looks up `_certinova.<domain>` TXT over DNS over HTTPS (`cloudflare-dns.com`, JSON API). A verified domain belongs to one team at a time: another team can take it only after the first team's record is gone. A check that no longer finds the record sets the domain to `failed`.

Verified domains are re-checked every day (`src/services/domain-recheck.ts`):

- Up to 25 domains a run, the ones checked longest ago first, each at most once in 20 hours.
- A domain loses `verified` only after 3 failed checks on 3 different UTC days, with no success
  in between. A second failure on the same day does not count. One success resets the count.
- A DNS outage (DoH unreachable, an HTTP error or a bad answer) counts as nothing: the domain goes
  to the back of the queue. After 3 outages in a row the run stops. A `SERVFAIL` answer from the
  domain's own servers counts as a failure.
- A domain that lost `verified` this way is still re-checked for 30 days, and comes back on its own
  when the record is back (unless another team verified it meanwhile).
- A manual check resets the count. Each run logs `domain_recheck` with the counts.

### Published designs

The Worker treats a snapshot as opaque bytes. It checks only the size (1 byte to 10 MiB). The hash is `SHA-256(bytes)[0..16]`, the record's `d`. Objects are stored once per hash (`v1/<hash>` in the `design-snapshots` bucket) and shared by teams that publish the same bytes. Deleting removes the team's entry, and the object when no team uses it. Copies already in caches can live on; publish only what may stay public.

## Rate limits and privacy

- Per-IP limits use the Workers rate-limit binding with a key derived from the IP: `SHA-256(salt:IP)`, where the salt is random per UTC day and older salts are deleted. Raw IPs are never stored or logged.
- Reports store that hash, so the daily report cap works and is unlinkable after the day.
- Team routes are also limited per IP (`RL_PUBLIC`) before the token is checked.
- Logs are JSON with the route pattern, status, timing and error codes. No IPs, tokens, user IDs, emails or report text. Workers invocation logs are off (`wrangler.toml`), so Cloudflare keeps only these.
- Usage events never store the IP or its hash (see [Usage events](#usage-events)).

## Security headers

Every response gets `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` (`DEFAULT_HEADERS` in `src/app.ts`). A route that sets its own value keeps it: `/admin` has its own CSP. Team names are stored without bidi and invisible characters.

The threat model for the whole system is in [`docs/security/threat-model.md`](../../docs/security/threat-model.md).

## D1 schema

[`migrations/0001_directory.sql`](migrations/0001_directory.sql) (`DB`): `issuers`, `keys`, `domains`, `revocations`, `revocation_lists` (sequence per key, bumped in the same batch as each change), `published_designs`, `reports`, `ip_salts`.

[`migrations/0002_domain_rechecks.sql`](migrations/0002_domain_rechecks.sql) adds `failed_checks`, `last_failed_day` and `rechecked_at` to `domains` for the daily re-check.

[`migrations/0003_reconcile.sql`](migrations/0003_reconcile.sql) adds `reconciled_at` to `issuers` and `retired_reason` to `keys` for the nightly reconcile.

[`migrations-metrics/0001_metrics.sql`](migrations-metrics/0001_metrics.sql) (`METRICS`, a separate database): `events` (raw, 12 months), `daily_totals`, `daily_installs`, `monthly_installs` (forever), `rollups` (the last run).

## Configuration

| Name                        | Kind   | Value                                                              |
| --------------------------- | ------ | ------------------------------------------------------------------ |
| `ALLOWED_ORIGINS`           | var    | Web and verify app origins, comma-separated                        |
| `SUPABASE_URL`              | var    | `https://<project>.supabase.co`                                    |
| `SUPABASE_ANON_KEY`         | var    | The anon or publishable key. Public                                |
| `SUPABASE_JWT_ISSUER`       | var    | Optional. Defaults to `${SUPABASE_URL}/auth/v1`                    |
| `STORAGE_S3_ENDPOINT`       | var    | `https://<project>.supabase.co/storage/v1/s3`                      |
| `STORAGE_S3_REGION`         | var    | The project region                                                 |
| `STORAGE_BUCKET_DESIGNS`    | var    | `design-snapshots`                                                 |
| `STORAGE_BUCKET_BACKUPS`    | var    | `backups`                                                          |
| `BACKUP_PUBLIC_KEY`         | var    | X25519 public key for backups (base64url). Unset: no backups       |
| `DIRECTORY_SIGNING_KEY`     | secret | base64url 32-byte Ed25519 seed. Changing it changes the pinned key |
| `STORAGE_ACCESS_KEY_ID`     | secret | Supabase Storage S3 access key                                     |
| `STORAGE_SECRET_ACCESS_KEY` | secret | Supabase Storage S3 secret                                         |
| `DIRECTORY_RECONCILE_TOKEN` | secret | Token for `directory_reconcile` in Supabase. Unset: no reconcile   |
| `ACCESS_TEAM_DOMAIN`        | var    | `<team>.cloudflareaccess.com`. Unset: `/admin` always answers 403  |
| `ACCESS_AUD`                | var    | The Access application's audience (AUD) tag                        |
| `ADMIN_DEV_BYPASS`          | var    | Local only. `true` skips Access for requests to localhost          |
| `DB`                        | D1     | `certinova-directory`                                              |
| `METRICS`                   | D1     | `certinova-metrics`                                                |
| `RL_PUBLIC`                 | limit  | 300 a minute per IP on public reads                                |
| `RL_WRITE`                  | limit  | 60 a minute per user on team writes                                |
| `RL_REPORT`                 | limit  | 5 a minute per IP on reports                                       |
| `RL_EVENTS_IP`              | limit  | 120 a minute per IP on usage events                                |
| `RL_EVENTS_INSTALL`         | limit  | 30 a minute per install on usage events                            |
| cron `17 3 * * *`           | cron   | The nightly usage rollup and retention                             |
| cron `27 3 * * *`           | cron   | The daily domain re-check                                          |
| cron `37 3 * * *`           | cron   | The nightly reconcile with Supabase                                |
| cron `47 3 * * *`           | cron   | The nightly encrypted D1 backup                                    |

Production vars are set in the Cloudflare dashboard (`keep_vars = true` keeps them on deploy). Secrets: `wrangler secret put <NAME>`. Supabase must sign access tokens with asymmetric keys (Authentication → JWT signing keys; the default for new projects). The Worker reads `/auth/v1/.well-known/jwks.json` and never accepts HS256. The local Supabase CLI already signs with ES256, so there is no shared-secret mode.

### Production setup for usage metrics

1. Create the database and paste its ID into `wrangler.toml` (`METRICS`):
   `pnpm --filter @certinova/directory exec wrangler d1 create certinova-metrics`
2. Apply its migrations:
   `pnpm --filter @certinova/directory exec wrangler d1 migrations apply certinova-metrics --remote`
3. In Cloudflare Zero Trust → Access → Applications, add a self-hosted application for the Worker's hostname with the path `admin`, and a policy that allows only the admins. Copy its Application Audience (AUD) tag.
4. Set `ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`) and `ACCESS_AUD` as vars on the Worker. Never set `ADMIN_DEV_BYPASS` in production (it only works on localhost anyway).
5. Deploy. The cron trigger in `wrangler.toml` is created with the deploy; check it under the Worker's Settings → Triggers.
6. Build the web app with `VITE_DIRECTORY_URL` pointing at the Worker, and make sure its origin is in `ALLOWED_ORIGINS`.

## Backups

Every night (`47 3 * * *`) the Worker dumps both D1 databases (`DB` as `directory`, `METRICS` as `metrics`), encrypts each dump and uploads it to the `STORAGE_BUCKET_BACKUPS` bucket over S3:

```
d1/directory/<yyyy>/<mm>/<dd>.cnbak
d1/metrics/<yyyy>/<mm>/<dd>.cnbak
```

- **Dump.** Table by table, 500 rows a query, in `rowid` order (primary key order for `WITHOUT ROWID` tables). The SQL is what `wrangler d1 execute --file` takes: the `CREATE` statements, one multi-row `INSERT` per line, then indexes, triggers and views, with `PRAGMA defer_foreign_keys = on`. Cloudflare's own `_cf_` tables are left out. Rows are read in pages, not in one transaction, so a row written during the dump may be in or out.
- **Encryption.** The Worker holds only the public key. For each file it makes a new X25519 key pair, derives an AES-256-GCM key with HKDF-SHA-256 from the shared secret (salt random per file, info `certinova:backup:v1` ‖ both public keys), and encrypts the dump in 1 MiB chunks. The file header (magic `CNBK`, version 1, key ID, ephemeral public key, salt, time, chunk size, database name) is authenticated with every chunk, and each chunk's nonce carries its number and a last-chunk flag, so a changed, reordered, cut or extended file fails to decrypt. The key ID is the first 8 bytes of `SHA-256(public key)`.
- **Retention.** After a good upload, the job keeps the newest 30 backups and the first backup of each of the newest 12 months, and deletes the rest. It counts backups, not days: if the cron stops, nothing more is deleted. It never deletes the file it just wrote, and other keys in the bucket are never touched.
- **Not configured.** Without `BACKUP_PUBLIC_KEY`, the bucket, the S3 endpoint, region or keys, the job logs `backup_skipped` and does nothing. A bad public key logs `backup_skipped` with `bad_public_key`. A failed upload logs `backup_failed` and keeps every old backup. The cron never fails.

Each run logs `backup_done` per database with the key, bytes, tables, rows and queries.

### Set up backups

1. On a trusted computer, make the key pair. The private key file is written with mode `0600` and never overwritten; the public key is printed:
   ```sh
   node workers/directory/scripts/backup-keygen.ts ~/certinova-backup.pem
   ```
2. Keep two offline copies of the private key file (for example a password manager and an encrypted USB drive). Without it no backup can be read. Never put it in Cloudflare, Supabase or the repository.
3. Create the private `backups` bucket in Supabase Storage, as `supabase/config.jsonc` declares it locally: not public, no RLS policies for users, 50 MiB file limit. The Worker's S3 keys already reach it. When a backup nears 50 MiB (see `bytes` in `backup_done`), raise the limit, or uploads fail with `backup_failed`.
4. Set `BACKUP_PUBLIC_KEY` (the printed line) and `STORAGE_BUCKET_BACKUPS` as vars on the Worker, and deploy so the `47 3 * * *` trigger exists.
5. The next morning, check the Worker logs for `backup_done` twice, and the bucket for both files.

To rotate the key, make a new pair and change `BACKUP_PUBLIC_KEY`. Keep the old private key until its last backup has aged out (12 months).

### Restore drill

Do this once after setup and then every few months, into a scratch database, never into production:

```sh
# 1. Download a backup from the backups bucket (Supabase dashboard → Storage), e.g. 28.cnbak
# 2. Decrypt it. Nothing is written unless the whole file checks out.
node workers/directory/scripts/backup-restore.ts 28.cnbak --key ~/certinova-backup.pem --out directory.sql
# 3. Load it into a new, empty database and compare a few counts with production
pnpm --filter @certinova/directory exec wrangler d1 create certinova-restore-drill
pnpm --filter @certinova/directory exec wrangler d1 execute certinova-restore-drill --remote --file "$PWD/directory.sql"
pnpm --filter @certinova/directory exec wrangler d1 execute certinova-restore-drill --remote --command "SELECT count(*) FROM keys"
pnpm --filter @certinova/directory exec wrangler d1 delete certinova-restore-drill
```

`wrangler d1 execute` needs the database in `wrangler.toml` or `--config`; for a drill add a temporary `[[d1_databases]]` entry and do not commit it. To restore production for real, create a new database, load the file, point the `DB` (or `METRICS`) binding at the new database ID and deploy. Delete the decrypted `.sql` file afterwards: it holds the whole database in the clear. `backup-restore` exits 1 with a message for a damaged file, a wrong key or a file that is not a backup.

## Local development

```sh
pnpm db:start                                  # local Supabase (Auth, PostgREST, Storage)
cp workers/directory/.dev.vars.example workers/directory/.dev.vars
# fill in SUPABASE_ANON_KEY and the S3 keys from `pnpm exec supabase status`,
# and a DIRECTORY_SIGNING_KEY (the file says how)
pnpm --filter @certinova/directory exec wrangler d1 migrations apply certinova-directory --local
pnpm --filter @certinova/directory exec wrangler d1 migrations apply certinova-metrics --local
pnpm --filter @certinova/directory dev         # http://localhost:8787
```

To see the usage page locally, set `ADMIN_DEV_BYPASS=true` in `.dev.vars` and open `http://localhost:8787/admin`. To run a scheduled job by hand, start the Worker with `pnpm --filter @certinova/directory exec wrangler dev --test-scheduled` and open `http://localhost:8787/__scheduled?cron=17+3+*+*+*` (rollup), `cron=27+3+*+*+*` (domain re-check), `cron=37+3+*+*+*` (reconcile) or `cron=47+3+*+*+*` (backup). For a local backup, make a test key pair with `backup-keygen`, put its public key in `BACKUP_PUBLIC_KEY` in `.dev.vars`, and create a `backups` bucket in the local Supabase Storage.

## Tests

```sh
pnpm --filter @certinova/directory test
```

The tests run in workerd through `@cloudflare/vitest-plugin`, with both sets of D1 migrations applied and the rate-limit bindings from `wrangler.toml`. Supabase, DNS and object storage are fakes; Supabase and Access JWTs are signed with keys made in the test. No Docker and no network.
