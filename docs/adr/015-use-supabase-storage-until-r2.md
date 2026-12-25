# 015. Use Supabase Storage over S3 until R2 is available

- Status: Accepted
- Date: 2026-12-25

## Context

ADR [005](005-use-cloudflare-for-public-data.md) puts published design snapshots and encrypted backups in Cloudflare R2.

R2 needs a payment card on the Cloudflare account, even on the free tier. We cannot add an international card yet. Workers, D1, Pages and Turnstile do not need a card.

Design snapshots are optional for verification. The verify page checks the signature, the key and the revocation list without a snapshot. It needs the snapshot only to redraw the certificate.

Options that we considered:

- Wait for R2. This blocks P7 deploys and the nightly backup.
- Supabase Storage. We already use Supabase (ADR [006](006-use-supabase-with-own-sync.md)). The free plan gives 1 GB of storage and needs no card. It has an S3-compatible API.
- Backblaze B2. Free 10 GB and S3-compatible, but it adds a third vendor and another account.

## Decision

We store design snapshots and backups in Supabase Storage until R2 is available.

- The directory Worker uses the S3 API. It does not use the Supabase client or the database API.
- The Worker uses Supabase S3 access keys. These keys give access to Storage only, not to the database.
- Two private buckets: `design-snapshots` and `backups`.
- Clients never read the buckets directly. The verify page gets a snapshot from the Worker at a content-hash URL. The Worker sets a long, immutable cache header and uses the Cloudflare cache.
- The Worker code reaches storage through one small interface. The S3 endpoint, region, bucket names and keys are configuration.

When R2 is available, we create the same buckets in R2, copy the objects and change the configuration. Clients do not change.

## Consequences

- P7 and the nightly backup are not blocked by the payment card.
- One more secret pair in the Worker: the S3 access key ID and secret.
- The free plan holds 1 GB. At 10 MB per snapshot and 25 versions per issuer, few large issuers fill it. We must watch usage and move to R2 before the limit.
- Supabase pauses a free project after 7 days without activity. A paused project stops snapshot reads that are not cached. Verification still works, but without the redrawn certificate. The nightly backup also counts as activity.
- The Cloudflare cache keeps Supabase egress low, because snapshots never change.
- ADR [005](005-use-cloudflare-for-public-data.md) stays valid for Pages, Workers, D1 and Turnstile.
