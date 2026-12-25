# 007. Store recipient data as plain rows with RLS when synced

- Status: Accepted
- Date: 2026-12-08

## Context

When Cloud Sync is on (ADR [006](006-use-supabase-with-own-sync.md)), recipient data (names, emails, ranks) goes to Supabase Postgres.

The first version encrypted recipient data with the user's password. This caused problems:

- The server could not search, so the app decrypted all data in memory.
- A lost password lost the data. There was no recovery.
- Team members could not share data without sharing a password.

End-to-end encryption (E2EE) with key exchange can fix sharing. But it adds key management for each team member, device keys, key rotation when a member leaves, and recovery keys. It also blocks server-side search and RLS on content. The gain is small: the data is names on certificates that the issuer gives to the recipients.

## Decision

When Cloud Sync is on, we store recipient data as plain rows in Postgres.
We protect the rows with row-level security. Only members of the team can read them.
We do not use end-to-end encryption for synced data.
We state on the privacy page that the platform operators (CertiNova maintainers and Supabase) can read synced data.
When Cloud Sync is off, recipient data stays on the device only.

## Consequences

- Team features, search and account recovery work with plain SQL and RLS.
- The platform operators can read synced recipient data. Users who do not accept this must keep Cloud Sync off.
- RLS policies are the main access control. We must test each policy for each role.
- A database leak exposes synced recipient data. We must keep secrets safe and limit service-role use.
- Encrypted backups to R2 (ADR [005](005-use-cloudflare-for-public-data.md)) are a separate feature. They stay encrypted with a user key.
