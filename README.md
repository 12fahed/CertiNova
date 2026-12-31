# CertiNova

CertiNova is a free tool to generate certificates in bulk and to verify them.
It draws every certificate on your device. Each certificate has a QR code with a signed record. Anyone can scan the code and verify the certificate in a browser.

<p>
  <a href="https://discord.gg/MURy4QARpd"><img src="https://img.shields.io/badge/Discord-Join%20Discord-5865F2?logo=discord&logoColor=white" alt="Join Discord"></a>
  <a href="https://github.com/12fahed/CertiNova/issues"><img src="https://img.shields.io/github/issues/12fahed/CertiNova" alt="GitHub issues"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
</p>

CertiNova is part of GSSoC 2026 and SSoC 2026.

## Status

Version 2 is in development. It is a new build from scratch. It is not ready for use.

Version 1 is archived. The code is under these git tags:

- `archive/legacy`: the first version (Express, MongoDB, Next.js).
- `archive/server-revamp`: the unreleased server revamp (Flask, Hasura, Supabase).

Version 2 does not import data from these versions. See [ADR 014](./docs/adr/014-no-legacy-migration.md).

## Key ideas

- **No sign-in needed.** Make certificates without an account. Your personal workspace stays in SQLite on your device. The app works offline and installs as a PWA. See [ADR 001](./docs/adr/001-build-local-first.md).
- **Teams when you sign in.** Sign in to work with a team in a shared online workspace and to issue verifiable certificates. See [ADR 016](./docs/adr/016-online-team-workspaces.md) and [ADR 017](./docs/adr/017-verification-needs-an-account.md).
- **No certificate storage on servers.** Your device draws the PDFs. We never upload them. See [ADR 002](./docs/adr/002-no-server-certificate-storage.md).
- **Signed QR codes.** Each verifiable certificate holds a record signed with the issuer's Ed25519 key. Anyone can check it in a browser. See [ADR 003](./docs/adr/003-signed-record-in-qr-code.md).
- **Free.** No paid plans. Public data runs on the Cloudflare free tier.
- **Desktop app.** A Tauri app for Windows and Linux comes after the web launch. It makes unlimited plain certificates, fully offline, without verification. See [ADR 018](./docs/adr/018-desktop-generates-plain-certificates.md).

## Repository layout

| Path                        | Contents                                                          |
| --------------------------- | ----------------------------------------------------------------- |
| `apps/web`                  | The main app: design editor, recipients, batches (Vue 3, PWA)     |
| `apps/verify`               | The public verify page                                            |
| `apps/site`                 | The website and the docs (VitePress)                              |
| `apps/desktop`              | The desktop app (Tauri 2): the web app with native SQLite         |
| `packages/directory-client` | Typed client and API contract for the directory Worker            |
| `packages/record`           | Signed record format: CBOR encoding and Ed25519 signatures (MIT)  |
| `packages/render`           | Layout engine with canvas and PDF painters                        |
| `packages/storage`          | SQLite schema and data access for the browser and the desktop     |
| `packages/sync`             | Supabase access for accounts and team workspaces                  |
| `packages/ui`               | Shared UI components (shadcn-vue, Tailwind 4)                     |
| `workers/directory`         | Cloudflare Worker for issuers, keys, revocations and usage counts |
| `e2e`                       | Playwright end-to-end tests and the 2,000-row performance check   |
| `supabase`                  | Supabase migrations and config for accounts and teams             |
| `docs/adr`                  | Architecture decision records                                     |

## Getting started

You need:

- Node.js 24 or later.
- Git.
- Docker, only to run Supabase locally.

Do these steps:

1. Clone the repository.

   ```bash
   git clone https://github.com/12fahed/CertiNova.git
   cd CertiNova
   ```

2. Turn on Corepack. Corepack installs the pnpm version that the project uses.

   ```bash
   corepack enable
   ```

3. Install the dependencies.

   ```bash
   pnpm install
   ```

4. Start the apps and the Worker.

   ```bash
   pnpm dev
   ```

5. Run the tests.

   ```bash
   pnpm test
   ```

To work on accounts or team workspaces, start the local Supabase stack. This needs Docker.

```bash
pnpm db:start
```

Stop it with `pnpm db:stop`.

The web app counts certificates generated and app opens anonymously (ADR
[019](./docs/adr/019-count-usage-anonymously-per-install.md)) and sends the counts to the directory
Worker set in `VITE_DIRECTORY_URL`. Before the first `pnpm dev`, create the Worker's two local
databases:

```bash
cp workers/directory/.dev.vars.example workers/directory/.dev.vars
pnpm --filter @certinova/directory exec wrangler d1 migrations apply certinova-directory --local
pnpm --filter @certinova/directory exec wrangler d1 migrations apply certinova-metrics --local
```

The totals are on `http://localhost:8787/admin` with `ADMIN_DEV_BYPASS=true` in `.dev.vars`. The
production steps (the metrics database, Cloudflare Access and the nightly cron) are in
[`workers/directory/README.md`](./workers/directory/README.md#production-setup-for-usage-metrics).

The verify page runs at `http://localhost:5174`. To check certificates it needs the directory Worker
and the Worker's revocation list key: set `VITE_DIRECTORY_URL` and `VITE_DIRECTORY_KEY` in
`apps/verify/.env.local`. See [`apps/verify/README.md`](./apps/verify/README.md).

## Documentation

- [Architecture decision records](./docs/adr/README.md)
- [Contributing guide](./CONTRIBUTING.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Security policy](./SECURITY.md)

## Community

- Ask questions on [Discord](https://discord.gg/MURy4QARpd).
- Report bugs and request features in [GitHub Issues](https://github.com/12fahed/CertiNova/issues).
- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before you open a pull request.

## Licence

CertiNova is licensed under the [GNU Affero General Public License v3.0 only](./LICENSE) (AGPL-3.0-only).

`packages/record` is licensed under the [MIT License](./packages/record/LICENSE). Other tools can use it to verify CertiNova certificates.

See [ADR 011](./docs/adr/011-license-agpl-and-mit.md) for the reasons.
