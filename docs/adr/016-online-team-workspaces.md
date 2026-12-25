# 016. Keep team workspaces online in Supabase, personal workspaces on the device

- Status: Accepted
- Date: 2026-12-25

## Context

ADR [006](006-use-supabase-with-own-sync.md) planned an optional Cloud Sync: each workspace lives in SQLite on the device and our own protocol syncs it to Supabase. The protocol needs row versions, tombstones, push and pull, conflict checks, an upload step for existing workspaces and two-client tests. It is the largest and riskiest part of the plan.

Most people use CertiNova alone. Teams need shared data, and team members are almost always online when they work together.

Options that we considered:

- Local-first with our own sync (ADR 006). Works offline for teams, but costs the most work and risk.
- Online team workspaces. The app reads and writes team data in Supabase directly. No sync engine.

## Decision

A workspace is one of two kinds:

- **Personal workspace.** No account needed. Data stays in SQLite on the device (ADR [001](001-build-local-first.md)). It works offline.
- **Team workspace.** Needs an account. Data lives in Supabase Postgres with row-level security (ADR [007](007-plain-rows-with-rls.md)). Files live in Supabase Storage. The app reads and writes through the Supabase client. Realtime tells open clients that data changed.

Rules:

- Every account has a team of one. Inviting people adds members to that team or to a new team.
- Roles stay Owner, Admin, Editor and Viewer. Only Owners and Admins issue.
- Designs use a soft lock. One editor holds the lock. Others see the design as read-only.
- A user can copy a personal project to a team. The copy is one-way.
- Both kinds of workspace use the same repository interfaces in `packages/storage`, with a SQLite adapter and a Supabase adapter.
- Certificates are drawn on the device in both kinds. We never store generated files (ADR [002](002-no-server-certificate-storage.md)).
- Team workspaces exist only in the web app (ADR [018](018-desktop-generates-plain-certificates.md)).

This ADR supersedes ADR 006.

## Consequences

- We do not build or maintain a sync engine. No tombstones, no conflict merge, no upload step.
- Team workspaces do not work offline. The app shows a clear offline state for them.
- The Supabase free plan pauses idle projects, and a paused project needs a manual restore. During the beta we run a keep-alive job. We move to Supabase Pro when teams depend on it.
- Team files and published design snapshots (ADR [015](015-use-supabase-storage-until-r2.md)) share the free 1 GB of storage. We enforce the 200 MB limit per team and watch the total.
- Verification never depends on Supabase. It reads only the directory on Cloudflare (ADR [005](005-use-cloudflare-for-public-data.md)).
