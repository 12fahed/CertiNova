# Architecture decision records

An architecture decision record (ADR) records one important decision about the design of CertiNova. It states the context, the decision and the consequences. ADRs help new contributors understand why the project works as it does.

We use the format from Michael Nygard. Each record is one Markdown file in this folder.

## When to write an ADR

Write an ADR when a change does one of these:

- Adds, removes or replaces a framework, a library with wide use, or a hosted service.
- Changes how data is stored, synced, signed or verified.
- Changes a public format, such as the signed record or the directory API.
- Changes the licence, the environments or the release targets.

Do not write an ADR for a bug fix or a small refactor.

## How to add an ADR

1. Copy `000-template.md` to a new file.
2. Give the file the next free number and a short name, for example `015-use-x-for-y.md`.
3. Write the title as an action, for example "Use X for Y".
4. Set the status to `Proposed`.
5. Fill in the Context, Decision and Consequences sections.
6. Add a row to the index table below.
7. Open a pull request. Discuss the ADR in the pull request.
8. Set the status to `Accepted` when a maintainer approves it.

Do not edit the decision of an accepted ADR. To change a decision, write a new ADR. Set the old ADR status to `Superseded by NNN`.

## Index

| ADR                                                | Title                                                                      | Status                           |
| -------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------- |
| [001](001-build-local-first.md)                    | Build local-first with SQLite on the device                                | Accepted, amended by 016         |
| [002](002-no-server-certificate-storage.md)        | Do not store generated certificates on servers                             | Accepted                         |
| [003](003-signed-record-in-qr-code.md)             | Put a signed record in the QR code (Ed25519, deterministic CBOR)           | Accepted                         |
| [004](004-one-layout-engine-two-painters.md)       | Use one layout engine with two painters                                    | Accepted                         |
| [005](005-use-cloudflare-for-public-data.md)       | Use Cloudflare for public data (Pages, Workers, D1, R2, Turnstile)         | Accepted, amended by 015 and 017 |
| [006](006-use-supabase-with-own-sync.md)           | Use Supabase with our own sync instead of PowerSync                        | Superseded by 016                |
| [007](007-plain-rows-with-rls.md)                  | Store recipient data as plain rows with RLS when synced                    | Accepted                         |
| [008](008-use-vue-tailwind-shadcn.md)              | Use Vue 3, Tailwind 4 and shadcn-vue                                       | Accepted                         |
| [009](009-tauri-desktop-windows-linux-first.md)    | Ship a Tauri desktop app, Windows and Linux first                          | Accepted, amended by 018         |
| [010](010-count-batches-anonymously.md)            | Count issued batches anonymously, always on                                | Superseded by 019                |
| [011](011-license-agpl-and-mit.md)                 | License apps under AGPL-3.0 and the record library under MIT               | Accepted                         |
| [012](012-two-environments.md)                     | Run two environments: local and production                                 | Accepted                         |
| [013](013-support-english-only.md)                 | Support English only                                                       | Accepted                         |
| [014](014-no-legacy-migration.md)                  | Do not migrate legacy data                                                 | Accepted                         |
| [015](015-use-supabase-storage-until-r2.md)        | Use Supabase Storage over S3 until R2 is available                         | Accepted                         |
| [016](016-online-team-workspaces.md)               | Keep team workspaces online in Supabase, personal workspaces on the device | Accepted                         |
| [017](017-verification-needs-an-account.md)        | Require an account to issue verifiable certificates                        | Accepted, amended by 020         |
| [018](018-desktop-generates-plain-certificates.md) | Make the desktop app a local generator without accounts or verification    | Accepted                         |
| [019](019-count-usage-anonymously-per-install.md)  | Count generated certificates and app opens anonymously per install         | Accepted                         |
| [020](020-warn-on-keys-reported-compromised.md)    | Warn on certificates from keys reported compromised, retire leavers' keys  | Accepted                         |
