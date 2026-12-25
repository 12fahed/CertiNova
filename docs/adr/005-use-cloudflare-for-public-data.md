# 005. Use Cloudflare for public data (Pages, Workers, D1, R2, Turnstile)

- Status: Accepted. Storage amended by [015](015-use-supabase-storage-until-r2.md), registration by [017](017-verification-needs-an-account.md)
- Date: 2026-12-08

## Context

Some data must be public and always available:

- Issuers and their public keys, for signature checks.
- Domain checks, so that an issuer can prove it owns a domain.
- Revocation lists.
- Anonymous usage counts (ADR [010](010-count-batches-anonymously.md)).
- Published design snapshots, so that the verify page can draw a preview.
- Encrypted backups that the user asks for.

This data is small and read often. Reads must be fast in every region. The project is free, so the hosting must cost nothing or close to nothing at our scale.

Options that we considered:

- Supabase only. One vendor, but the free plan pauses idle projects. A paused project breaks verification.
- A VPS. Low cost, but we must run, patch and watch it.
- Cloudflare. A large free tier, global edge, no idle pause, and the static site, the API and the storage are on one platform.

## Decision

We host public data on Cloudflare:

- Pages serves the site (`apps/site`), the app (`apps/web`) and the verify page (`apps/verify`).
- A Worker with Hono (`workers/directory`) serves the directory API.
- D1 stores issuers, keys, domain checks, revocation lists and usage counts.
- R2 stores published design snapshots and encrypted backups.
- Turnstile protects issuer registration from bots.

## Consequences

- Verification does not depend on Cloud Sync or on Supabase.
- The free tier covers our expected load. We must watch the D1 and Worker request limits.
- We depend on Cloudflare-specific APIs (D1, R2 bindings). A move to another host needs an adapter layer.
- We run two backends: Cloudflare for public data and Supabase for Cloud Sync (ADR [006](006-use-supabase-with-own-sync.md)). Each has its own deploy and its own secrets.
- D1 is SQLite. Its SQL is close to the device schema, so shared code is simple.
