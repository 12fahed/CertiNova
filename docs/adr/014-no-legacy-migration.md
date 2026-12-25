# 014. Do not migrate legacy data

- Status: Accepted
- Date: 2026-12-08

## Context

Two earlier versions exist:

- The first version: Express, MongoDB and Next.js. Recipient data is encrypted with each user's password (AES-256 with PBKDF2).
- The server revamp: Flask, Hasura and Supabase Postgres. It was not released to users.

Version 2 has a different model. Data lives on the device, and certificates carry a signed record instead of a server UUID.

A migration would need each user's password to decrypt old data. It would also need a converter from server rows to device SQLite. Old certificates have UUID-based QR codes, and the new verify page cannot check them.

## Decision

We do not migrate data from the first version or from the server revamp.
We archive the old code under the git tags `archive/legacy` and `archive/server-revamp`.
Version 2 starts with empty data.

## Consequences

- No migration code to write, test or keep.
- Old users must create their designs again in version 2.
- Old certificate QR codes point to the old verify URLs. If the old service shuts down, these links stop working. We must announce the shutdown date before we turn the old service off.
- The archive tags keep the old code available for reference.
