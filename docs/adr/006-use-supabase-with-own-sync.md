# 006. Use Supabase with our own sync instead of PowerSync

- Status: Superseded by [016](016-online-team-workspaces.md)
- Date: 2026-12-08

## Context

Local-first (ADR [001](001-build-local-first.md)) keeps data on one device. Teams need to share designs and batches, and one user can have more than one device. We need an optional Cloud Sync.

Cloud Sync needs auth, a server database with access rules, file storage and change events.
Supabase gives all four: Auth, Postgres with row-level security (RLS), Storage and Realtime.

For the sync engine, we looked at PowerSync. It syncs Postgres to SQLite on the client and fits our stack well. But:

- The free plan deactivates an instance after one week with no use.
- The free plan allows 50 concurrent clients.
- The paid plan starts at $49 per month.

CertiNova is free and has uneven use. A deactivated instance stops sync for all users. A fixed monthly cost does not fit a project with no income.

Our conflict rules are simple:

- Issued batches are immutable. They never conflict.
- Designs are soft-locked. One editor holds the lock. Others see the design as read-only.
- Recipient rows use last-write-wins per row.

These rules do not need a general sync engine.

## Decision

We use Supabase for Cloud Sync: Auth, Postgres with RLS, Storage and Realtime.
We write our own sync protocol in `packages/sync`:

- Each synced row has a version number that the server sets.
- Deletes are tombstones. We do not delete synced rows in place.
- The client pulls rows with a version higher than its last seen version.
- The client pushes local changes. The server applies the conflict rules above.
- Realtime events tell the client to pull. They do not carry the data.

Team roles are Owner, Admin, Editor and Viewer. Only Owners and Admins issue batches. RLS enforces the roles.

## Consequences

- No fixed monthly cost. Sync stays on the Supabase free plan until usage grows.
- We own the sync code. We must test it well: offline edits, retries, clock skew and partial pushes.
- The Supabase free plan pauses idle projects. A paused project stops sync, but local work and verification continue (ADR [005](005-use-cloudflare-for-public-data.md)).
- If our conflict rules become complex (for example, live co-editing of a design), we must review this decision.
- Tombstones grow over time. We must compact them after all devices have pulled them.
