# Threat model

This document covers CertiNova version 2 as built on `main` before the web launch (phase P12). It
lists what we protect, where trust changes hands, who might attack, what they could do to each
part, what stops them today, and what is still open. Every mitigation names the file that does
it. When the code changes, update the matching section.

Report a problem through [SECURITY.md](../../SECURITY.md). The browser security headers are
described in [headers.md](headers.md).

## Summary

- Certificates are signed on the device with a key that never leaves it. The verify page checks
  the signature, the issuer key, the key's status and the signed revocation list. The server never
  signs certificates and stores no recipient data.
- The strongest issues were about identity over time, not about cryptography. A deleted team's ID
  can no longer be re-created ([F1](#findings), fixed). A stolen or departed key can still
  backdate certificates ([F2](#findings)); the verify page now warns on every certificate from a
  key reported compromised, and the directory retires keys of deleted teams and of members who
  left within a day ([F5](#findings)). The full fix, an issuance log, is future work
  ([ADR 020](../adr/020-warn-on-keys-reported-compromised.md)).
- P12 added strict CSP and security headers on the three static sites, security headers on the
  Worker, an encrypted nightly D1 backup and a daily re-check of verified domains.

## Assets

| Asset                                      | Where it lives                                                   | Why it matters                                 |
| ------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------- |
| Issuer signing keys (Ed25519)              | Browser IndexedDB, non-extractable (`apps/web/src/lib/signing/`) | Whoever holds one can issue "verified" records |
| Recipient data (names, emails, CSV/Sheets) | Device SQLite (OPFS); Supabase only with Cloud Sync              | Personal data of third parties                 |
| Team content (designs, files, batches)     | Device; Supabase Postgres and Storage with Cloud Sync            | Confidential to the team until published       |
| Supabase session                           | `localStorage` (`packages/storage/src/supabase/client.ts`)       | Acts as the user for Cloud Sync and the Worker |
| Directory data (issuers, keys, domains)    | D1 `DB` (`workers/directory/migrations/`)                        | What verifiers trust                           |
| Revocation lists                           | D1 `DB`, signed by `DIRECTORY_SIGNING_KEY` on request            | A dropped revocation makes a revoked cert pass |
| Directory signing key                      | Worker secret                                                    | Signs revocation lists that verifiers pin      |
| Reconcile token                            | Worker secret; its SHA-256 in Supabase `private`                 | Reads team states and member IDs (F5)          |
| Published designs                          | `design-snapshots` bucket, `v1/<hash>`                           | Public by design; integrity checked by hash    |
| Usage metrics                              | D1 `METRICS`                                                     | Anonymous, but still ours to protect           |
| D1 backups                                 | `backups` bucket, encrypted to `BACKUP_PUBLIC_KEY`               | A full copy of both databases                  |
| Backup private key                         | Offline, held by the operator                                    | Opens every backup                             |
| Abuse reports                              | D1 `DB` `reports`                                                | May name people                                |

## Trust boundaries

```
 Device ─────────── Browser origin (web app) ───────── Supabase (Auth, Postgres+RLS, Storage, Realtime)
   │                 │   │   │                              ▲
   │ OPFS SQLite,    │   │   └─ Google Sheets (CSV fetch)   │ PostgREST with the user's token
   │ IndexedDB key   │   └──── Turnstile, Google OAuth      │
   │                 └──────── Directory Worker (Hono) ─────┘── D1 DB, D1 METRICS
   │                                   │                        Object storage (designs, backups)
 Verify page (other origin) ───────────┘ public reads, reports
   └─ LinkedIn link (user click)        Site (static) ── Cloudflare Web Analytics
```

1. **Device ↔ browser.** We trust the device and the browser. Attacks that need control of either
   are out of scope ([SECURITY.md](../../SECURITY.md)). Inside the browser, the origin is the
   boundary: the web app, the verify page and the site are separate origins.
2. **Web app ↔ Supabase.** The browser holds only the anon key and the user's session. Row-level
   security decides every read and write (`supabase/migrations/`). The app is not trusted by
   the database.
3. **Apps ↔ directory Worker.** Public routes take no account. Team routes take the Supabase
   access token, and the Worker asks PostgREST for the caller's role with that token, so RLS
   decides membership (`workers/directory/src/auth/team-authority.ts`). The Worker holds no
   service-role key. Its nightly reconcile calls one token-gated, read-only function as anon
   (`public.directory_reconcile`, `supabase/migrations/20261228130000_directory_reconcile.sql`;
   `workers/directory/src/reconcile/team-states.ts`).
4. **Worker ↔ D1 and object storage.** Bindings and S3 keys are Worker secrets. Nothing else
   writes D1.
5. **Verify page ↔ directory.** The verify page trusts the directory for key status and names,
   and trusts the revocation list only when its signature checks against the pinned
   `VITE_DIRECTORY_KEY` (`apps/verify/src/lib/check.ts`). The certificate's record is in the URL
   fragment, which the browser never sends.
6. **Third parties.**
   - Google OAuth: through Supabase Auth with PKCE (`flowType: 'pkce'` in
     `packages/storage/src/supabase/client.ts`).
   - Cloudflare Turnstile: the sign-up and sign-in widget (`apps/web/src/lib/accounts/turnstile.ts`).
     Supabase checks the token only when captcha is on in the project.
   - Google Sheets: the web app fetches a public sheet's CSV with `credentials: 'omit'`
     (`apps/web/src/lib/recipients/google-sheets.ts`). The sheet's content is untrusted input.
   - LinkedIn: the verify page offers an "Add to profile" link
     (`apps/verify/src/lib/linkedin.ts`). It carries the full verify link, fragment included, and
     only leaves when the holder clicks it. It opens with `rel="noopener noreferrer"`.
   - Cloudflare Web Analytics: on the site only, and only in builds with
     `CF_WEB_ANALYTICS_TOKEN`. Cookieless.

## Attackers

| Attacker                  | Can do                                                        | Wants                                                   |
| ------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Forger                    | Make files, links and QR codes; register a team; publish keys | A fake certificate that shows as verified               |
| Impersonator              | Create a team with any name                                   | Look like a known issuer                                |
| Malicious teammate        | Any role in a team; keeps devices after leaving               | Read or change team data; keep issuing after removal    |
| Other signed-in user      | A valid Supabase session in another team                      | Read or change another team's data or directory entries |
| Script injector           | Content in sheets, CSV, team names, release notes, URLs       | Run script in an app origin; steal the session or key   |
| Network attacker          | Sit between the user and any server                           | Read or change traffic                                  |
| Abuser                    | Many requests, many accounts                                  | Exhaust limits, run up storage, spam reports            |
| Insider with cloud access | Cloudflare or Supabase dashboard, a leaked S3 key             | Read or change directory data or backups                |

## Threats and mitigations by component

### Signed record and verify page (`packages/record`, `apps/verify`)

| Threat                                                      | Mitigation as built                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spoofing**: forge a record                                | Ed25519 over `certinova:v1:` ‖ CBOR record (`packages/record/src/sign.ts`). The verifier looks up the full public key by key ID and always checks the signature ([SPEC §11](../../packages/record/SPEC.md#11-security-notes)).                                                                                             |
| Reuse a signature across message kinds                      | Distinct prefixes: `certinova:v1:` (records), `certinova:revocations:v1:` (`packages/record/src/revocations.ts`), `certinova:register:` (key proofs).                                                                                                                                                                      |
| Pass a sample as real                                       | `z = 1` records always show as samples (SPEC §11).                                                                                                                                                                                                                                                                         |
| **Tampering**: swap the redrawn design                      | The downloaded design must hash to the record's `d` (`apps/verify/src/lib/design.ts`).                                                                                                                                                                                                                                     |
| Drop a revocation                                           | The list is signed by the directory key, pinned at build (`VITE_DIRECTORY_KEY`). Without a pinned key the page never says "not revoked" (`apps/verify/README.md`). A list older than one the browser accepted for the key gives "revocation not checked" (`apps/verify/src/lib/revocation-sequences.ts`, [F7](#findings)). |
| Use a key after it was marked compromised                   | `t ≥ compromisedFrom` fails. `t` is chosen by the signer, so earlier-dated records get the amber `key_reported` result, never "verified" (`apps/verify/src/lib/verdict.ts`, [ADR 020](../adr/020-warn-on-keys-reported-compromised.md), [F2](#findings)).                                                                  |
| Keep issuing after leaving the team, or after it is deleted | The nightly reconcile retires the leaver's or the deleted team's keys (`workers/directory/src/services/reconcile.ts`, [F5](#findings)). Backdating before the retire day still verifies ([F2](#findings)).                                                                                                                 |
| Look like a known issuer                                    | Names are self-declared. Domain badges show only for domains proven by DNS and re-checked daily (see the Worker below). Bidi and invisible characters are dropped from directory names ([F4](#findings)).                                                                                                                  |
| **Information disclosure**: the record leaks to the server  | The record sits in the URL fragment. Requests carry only the key ID or design hash. `Referrer-Policy: no-referrer` on the verify page.                                                                                                                                                                                     |
| Privacy mode names guessed                                  | Salted hashes stop lookup tables, not a guess of a known name (SPEC §11). Accepted.                                                                                                                                                                                                                                        |
| **Elevation**: script injection through record fields       | Vue text interpolation only; no `v-html` in `apps/verify`. Strict CSP with no inline script except hashed ones ([headers.md](headers.md)). pdf.js 6 has no `eval` path, so CSP needs no `'unsafe-eval'`.                                                                                                                   |
| Clickjacking the verify result                              | `frame-ancestors 'none'`.                                                                                                                                                                                                                                                                                                  |

### Web app (`apps/web`)

| Threat                                                       | Mitigation as built                                                                                                                                                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spoofing**: steal the issuer key                           | Generated non-extractable in Web Crypto (`apps/web/src/lib/signing/ed25519.ts`) and kept in IndexedDB (`device-key-store.ts`). Script in the origin could still sign with it, so CSP matters.                                     |
| Steal the session                                            | The session is in `localStorage`, readable by any script in the origin. Strict CSP: `script-src 'self'` plus hashes, no `unsafe-inline` or `unsafe-eval`, and `connect-src` limited to Supabase, the directory and Google Sheets. |
| Open redirect after sign-in                                  | `safeNext()` accepts only same-app paths (`apps/web/src/lib/accounts/redirect.ts`).                                                                                                                                               |
| Misleading text on the sign-in callback                      | Known error codes map to our own sentences; URL text is never shown (`apps/web/src/lib/accounts/callback-errors.ts`, [F11](#findings)).                                                                                           |
| Bots creating accounts                                       | Turnstile on sign-up and sign-in, enforced by Supabase captcha. Captcha is off in the local config (`supabase/config.jsonc`); it must be on in production.                                                                        |
| **Tampering**: malicious CSV or sheet                        | Parsed as data and shown with text interpolation. Formula injection matters only if exported CSV is opened in a spreadsheet; exports are PDF and PNG.                                                                             |
| Malicious PDF template                                       | pdf.js 6 parses without `eval`; rendering runs under CSP.                                                                                                                                                                         |
| **Information disclosure**: recipient data leaves the device | Without Cloud Sync, recipient data stays in OPFS SQLite. `connect-src` stops script from sending it anywhere but the listed origins. Anonymous usage events carry counts only (ADR 019).                                          |
| Referrer leaks                                               | `strict-origin-when-cross-origin`: other origins see the app origin only (Turnstile needs it).                                                                                                                                    |
| **Elevation**: framing                                       | `frame-ancestors 'none'`, COOP `same-origin`.                                                                                                                                                                                     |

### Supabase (Auth, Postgres, Storage, Realtime)

| Threat                                           | Mitigation as built                                                                                                                                                                 |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Elevation**: read or write another team's rows | RLS on every table, with role checks through `private.teams_with_role()` and `private.has_role()` (`supabase/migrations/20261227100000_team_core.sql`, `…100100_team_content.sql`). |
| Abuse `SECURITY DEFINER` functions               | Every one sets `search_path = ''`. Grants are explicit (`…100300_team_grants.sql`); `anon` can call only `keep_alive()` and the token-gated `directory_reconcile()`.                |
| Take over a deleted team's ID                    | Deleted team IDs are kept in `private.deleted_teams`; any insert of one fails with `CN045` (`…20261228110000_team_tombstones.sql`, [F1](#findings)).                                |
| **Information disclosure**: teammate emails      | Teammates can read each other's profiles, emails included (`…100000_team_core.sql`, policy "see own and teammates' profiles"). Accepted for now ([F15](#findings)).                 |
| Realtime leaks                                   | Subscriptions are filtered by team; deletes on tables keyed only by `id` are not ([F8](#findings)).                                                                                 |
| **Denial of service**: storage                   | The limit counts stored objects, leftovers included, plus declared files (`private.team_stored_bytes`, `…20261228120000_team_stored_bytes.sql`, [F3](#findings)).                   |
| Invites                                          | Invite links are bearer tokens and are not bound to an email ([F15](#findings)).                                                                                                    |

### Directory Worker (`workers/directory`)

| Threat                                       | Mitigation as built                                                                                                                                                                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spoofing**: forged access token            | JWKS only, `ES256`/`RS256`/`EdDSA`, checks `iss`, `aud = authenticated`, `exp`; anonymous accounts refused; HS256 never accepted (`src/auth/tokens.ts`).                                                                                                                        |
| Register someone else's key                  | Proof of possession: the new key signs `certinova:register:<team>:<key>:<issuedAt>`, valid for 5 minutes; the public key is unique (`src/services/keys.ts`).                                                                                                                    |
| Claim another team's domain                  | DNS TXT proof over DoH (`src/dns/resolver.ts`); one team per verified domain. Verified domains are re-checked daily and lose the badge after 3 failed days (`src/services/domain-recheck.ts`).                                                                                  |
| Fake the admin page                          | Cloudflare Access, then the Worker checks the Access JWT again (`src/auth/access.ts`).                                                                                                                                                                                          |
| **Tampering**: edit another team's data      | Every team route checks membership through PostgREST with the caller's token (`src/http/middleware.ts`); writes need owner or admin.                                                                                                                                            |
| Revocation list rollback by the server       | Sequence numbers are signed into the list; the verify page keeps the highest per key in `localStorage` and refuses lower ones ([F7](#findings)). A first visit, or cleared storage, accepts any valid list.                                                                     |
| Stale keys of deleted teams or leavers       | Nightly reconcile with Supabase through a token-gated read-only RPC; retires, never un-retires, never touches compromised keys; teams Supabase never saw are left alone (`src/services/reconcile.ts`, [F5](#findings)).                                                         |
| **Repudiation**                              | JSON logs per request with route, status and error code, no personal data (`src/log.ts`). Workers invocation logs are off (`wrangler.toml`).                                                                                                                                    |
| **Information disclosure**: IPs              | Rate limits and reports use `SHA-256(daily salt : IP)`; salts are deleted after the day (`src/limits/ip-hash.ts`). The metrics database stores no IP or hash.                                                                                                                   |
| Cross-origin reads of team data              | CORS `*` only for public GETs; team, report and event routes allow only `ALLOWED_ORIGINS` (`src/app.ts`).                                                                                                                                                                       |
| Content sniffing or framing of API responses | Every response gets `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `nosniff` and `no-referrer` unless the route set its own (`DEFAULT_HEADERS` in `src/app.ts`).                                                                                        |
| **Denial of service**                        | Workers rate-limit bindings: per IP on public reads, reports, events and now all team routes; per user on writes; per install on events. Limits on body size, list sizes, keys, domains and designs (`src/limits.ts`). A missing binding allows all requests ([F9](#findings)). |
| Cached deleted data                          | Published designs are cached `immutable` for a year and purged only in the local colo ([F10](#findings)).                                                                                                                                                                       |
| **Elevation**: SQL injection                 | All queries are prepared with bound parameters (`src/stores/d1/`).                                                                                                                                                                                                              |

### Object storage and backups

| Threat                        | Mitigation as built                                                                                                                                                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read a backup from the bucket | Each file is encrypted to `BACKUP_PUBLIC_KEY` with an ephemeral X25519 key, HKDF-SHA-256 and AES-256-GCM. The Worker holds only the public key, so a Worker or bucket compromise cannot read old backups (`workers/directory/src/backup/format.ts`). |
| Change or cut a backup        | The header is authenticated with every chunk; chunk numbers and a final flag are in the nonce, so reordered, dropped, truncated or appended data fails. The restore script decrypts fully before it writes anything (`scripts/backup-restore.ts`).   |
| Lose the backups              | 30 daily and 12 monthly copies. Old copies are deleted only after a good upload, and never the one just written (`src/backup/retention.ts`).                                                                                                         |
| Lose the backup private key   | Out of our hands: the key is offline. The README asks for two copies and a restore drill.                                                                                                                                                            |
| Wrong design bytes served     | Verifiers check the hash, so changed bytes fail.                                                                                                                                                                                                     |

### Site (`apps/site`)

| Threat                                 | Mitigation as built                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Script injection through release notes | Release notes are our own Markdown rendered at build (`ChangelogList.vue` is the only `v-html`). CSP allows only hashed inline scripts and `'self'`. |
| Third-party script                     | Only Cloudflare's beacon, and only in builds with the analytics token.                                                                               |
| Framing, sniffing                      | `frame-ancestors 'none'`, `nosniff`.                                                                                                                 |

## Residual risks

These are accepted, or wait on the open findings below.

- **CSP allowances.** `'wasm-unsafe-eval'` on the web app and verify page (SQLite, HarfBuzz,
  zxing). `style-src-attr 'unsafe-inline'` on the site (VitePress sets style attributes in the
  pre-rendered HTML). `connect-src https://*.googleusercontent.com` on the web app, because a
  public sheet's CSV redirects there; script would have to run first to use it.
- **Session in `localStorage`.** Any script injection in the web app can act as the user. CSP is
  the main defence.
- **Self-declared names.** A team can call itself anything; only domains are proven.
- **Device trust.** A compromised device can sign with the key until the key is retired or marked
  compromised, and can backdate ([F2](#findings)). Once marked compromised, every certificate of
  the key shows a warning. A retired key's backdated certificates still verify.
- **Reconcile token.** A leaked `DIRECTORY_RECONCILE_TOKEN` reveals member user IDs of known
  teams. Rotate it by adding a new hash and deleting the old one (`supabase/README.md`).
- **Cloudflare and Supabase.** We trust both platforms and the people with dashboard access.
  Backups are safe from them; live data is not.
- **Fail-open limits.** Rate limits fail open when a binding is missing, by design for local
  tools; production has all bindings in `wrangler.toml`.

## Findings

From the P12 review. Severity is the effect if exploited times how easy it is. Fixed items were
fixed in P12.

| ID  | Severity      | Finding                                                                                                                                                                                                                                                                  | Where                                                                                                                                                    | Status and suggested fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | High          | `create_team(name, id)` takes a caller-chosen ID. Team IDs are public in the directory. After an owner deletes a team, anyone can create a team with the same ID and inherit its directory entry: keys, verified domains and published designs.                          | `supabase/migrations/20261227100000_team_core.sql` (`create_team`), grant in `…100300_team_grants.sql`                                                   | **Fixed** (P12): a trigger keeps every deleted team's ID in `private.deleted_teams` (no grants, RLS on) and refuses to insert one again with `CN045` (`supabase/migrations/20261228110000_team_tombstones.sql`, `supabase/tests/11_team_tombstones.sql`). The app keeps sending its own UUIDv7 IDs. The Worker needs no change: it only accepts team IDs that exist in Supabase.                                                                                                                                                                           |
| F2  | High (design) | The record's `t` is chosen by the signer. A stolen key, or one kept by a removed teammate, can sign records dated before `compromisedFrom` or `retiredOn`, and they verify. ADR 017's "a stolen key is marked compromised from a date" does not hold against backdating. | `apps/verify/src/lib/verdict.ts` (`untrustedBy`)                                                                                                         | **Mitigated** (P12, [ADR 020](../adr/020-warn-on-keys-reported-compromised.md)): any record from a key marked compromised gets the amber `key_reported` result (no LinkedIn), never "verified" (`apps/verify/src/lib/verdict.ts`, `copy.ts`); keys of leavers and deleted teams are retired nightly (F5). Open: backdating before a retire day; the issuance log is the full fix.                                                                                                                                                                          |
| F3  | Medium        | Editors can delete `team_files` rows, leaving the storage objects. Usage is counted from rows, so a team can grow past its storage limit.                                                                                                                                | `supabase/migrations/20261227100100_team_content.sql` (editor delete policies), `…100200_team_storage_realtime.sql` ("team editors delete unused files") | **Fixed** (P12): usage counts objects under the team's prefix plus declared files, recounted by triggers on `team_files` and `storage.objects` (`supabase/migrations/20261228120000_team_stored_bytes.sql`). `orphan_files()` lists leftovers; the adapter removes them when an upload hits `CN002` (`packages/storage/src/supabase/files.ts`). Roles unchanged.                                                                                                                                                                                           |
| F4  | Medium        | Issuer names are self-declared and shown on the verify page; bidi and invisible characters could make a name read as another.                                                                                                                                            | `workers/directory/src/auth/team-authority.ts`, `apps/verify/src/components/CertificateDetails.vue`                                                      | Partly fixed: the Worker drops bidi and invisible characters from names. Open: wrap record and issuer text in `<bdi>` on the verify page, and make "name not verified" clear next to issuers without a domain.                                                                                                                                                                                                                                                                                                                                             |
| F5  | Medium        | The directory is never reconciled with Supabase: deleted teams keep their issuer entry, keys and domains; removed members' keys stay active.                                                                                                                             | `workers/directory` (no reconcile job)                                                                                                                   | **Fixed** (P12): nightly reconcile (`workers/directory/src/services/reconcile.ts`, cron `37 3`) retires keys of deleted teams and of members who left (`retired_reason`, `migrations/0003_reconcile.sql`). Supabase answers through `directory_reconcile(token, team_ids)`, granted to anon and gated by a token hash, instead of a service-role key (`supabase/migrations/20261228130000_directory_reconcile.sql`). Domains are not released: another team can still take a domain by proving DNS. Open: keys of members demoted below admin stay active. |
| F6  | Low–Medium    | No CSP or security headers on the web app, verify page or site.                                                                                                                                                                                                          | `apps/*`                                                                                                                                                 | **Fixed** (P12.2): generated `_headers` per build; see [headers.md](headers.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| F7  | Low           | The verify page accepts any validly signed revocation list, including an older one; there is no sequence high-water mark.                                                                                                                                                | `apps/verify/src/lib/check.ts`                                                                                                                           | **Fixed** (P12): the highest accepted sequence per key is kept in `localStorage` (200 keys, `apps/verify/src/lib/revocation-sequences.ts`); a lower one gives "revocation not checked" (`stale`). Open: a first visit accepts any valid list; a maximum age on the signed `issuedAt` would close that.                                                                                                                                                                                                                                                     |
| F8  | Low           | Realtime DELETE subscriptions for tables keyed only by `id` cannot be filtered by team, so clients receive the IDs of other teams' deleted rows.                                                                                                                         | `packages/storage/src/supabase/changes.ts`                                                                                                               | Open. A delete event carries only the primary key and RLS does not apply to it; put `team_id` in those keys, use soft deletes, or use a team-scoped broadcast channel.                                                                                                                                                                                                                                                                                                                                                                                     |
| F9  | Low           | Team read routes had no rate limit; limiters allow everything when a binding is missing.                                                                                                                                                                                 | `workers/directory/src/routes/team.ts`, `src/limits/rate-limiter.ts`                                                                                     | **Fixed** for routes: every team route is now limited per IP before the token check. Fail-open kept on purpose (local tools); production declares all bindings.                                                                                                                                                                                                                                                                                                                                                                                            |
| F10 | Low           | Deleting a design purges only the local colo's cache; copies elsewhere live up to a year.                                                                                                                                                                                | `workers/directory/src/http/public-response.ts`, `src/services/designs.ts`                                                                               | Open. Purge by URL through the Cloudflare API with a scoped token, or shorten `max-age` and rely on ETags. Documented in the Worker README: publish only what may stay public.                                                                                                                                                                                                                                                                                                                                                                             |
| F11 | Low           | The auth callback shows the `error_description` query text, so a crafted link can show misleading text in the app's UI.                                                                                                                                                  | `apps/web/src/pages/auth/AuthCallbackPage.vue`                                                                                                           | **Fixed** (P12): `error_code` and `error` map to our own sentences, anything else to a generic one; URL text is never shown (`apps/web/src/lib/accounts/callback-errors.ts`).                                                                                                                                                                                                                                                                                                                                                                              |
| F12 | Info          | pdf.js might compile PDF functions with `eval`.                                                                                                                                                                                                                          | `packages/render/src/canvas/pdf-raster.ts`                                                                                                               | **Not an issue**: pdfjs-dist 6.5 has no `isEvalSupported` option and no `new Function` in its build; CSP blocks `eval` anyway.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F13 | Info          | Workers invocation logs keep request metadata beyond the Worker's own logs.                                                                                                                                                                                              | `workers/directory/wrangler.toml`                                                                                                                        | **Fixed**: `[observability.logs] invocation_logs = false`. Only the Worker's own JSON logs remain.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| F14 | Info          | API responses had no security headers.                                                                                                                                                                                                                                   | `workers/directory/src/app.ts`                                                                                                                           | **Fixed**: `DEFAULT_HEADERS` on every response.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F15 | Info          | Smaller items, listed below.                                                                                                                                                                                                                                             |                                                                                                                                                          |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

F15 items:

- The per-key revocation limit is checked before the insert, not in it, so parallel requests can
  pass 100,000 by a few batches (`workers/directory/src/services/revocations.ts`). Open; make the
  insert conditional.
- A record dated in the future is accepted. Open; warn when `t` is after today.
- Verified domains were never re-checked. **Fixed** (P12.19): daily re-check.
- Team file bytes are not checked against the SHA-256 in the object name. Open; check on download
  in the app.
- Deleting a design can race with a concurrent publish of the same bytes, removing an object
  another team just referenced (`workers/directory/src/services/designs.ts`). Open; delete the
  object only when a conditional delete of the last reference succeeds.
- Captcha is off in the local Supabase config. Production must turn it on.
- Invite links are bearer tokens, not bound to an email. Open; accepted for now, they expire.
- Teammates can see each other's emails. Accepted; say so in the privacy policy.
