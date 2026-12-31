# Contributing to CertiNova

Thank you for your interest in CertiNova. We welcome contributions from the community.

CertiNova version 2 is a new build from scratch. Read the [README](./README.md) and the [architecture decision records](./docs/adr/README.md) before you start.

## Version 1 is archived

The old code (Express, MongoDB, Next.js, and the Flask and Hasura revamp) is archived under the git tags `archive/legacy` and `archive/server-revamp`. We do not accept changes to the old code. Do not open issues or pull requests for it.

## How you can contribute

### Report a bug

1. Search the [GitHub Issues](https://github.com/12fahed/CertiNova/issues) for the same bug.
2. If you find no match, open a new issue with the bug report form.
3. Give the steps to reproduce the bug.
4. Give your environment: operating system, browser, and app version or commit.

Do not report security problems in a public issue. Follow the [security policy](./SECURITY.md).

### Suggest a feature

1. Open an issue with the feature request form.
2. Describe the problem that the feature solves.
3. Wait for a maintainer to reply before you start work.

### Work on an issue

1. Ask in the issue to work on it.
2. Wait for a maintainer to assign the issue to you.
3. Start work only after you are assigned.

This prevents duplicate work. It also makes sure that the change fits the project goals.

## Development setup

You need:

- Node.js 24 or later.
- Git.
- Docker, only to run Supabase locally.

Do these steps:

1. Fork the repository on GitHub.
2. Clone your fork.

   ```bash
   git clone https://github.com/<your-username>/CertiNova.git
   cd CertiNova
   ```

3. Turn on Corepack. Corepack installs the pnpm version that the project uses.

   ```bash
   corepack enable
   ```

4. Install the dependencies. This also installs the git hooks.

   ```bash
   pnpm install
   ```

5. Start the apps and the Worker.

   ```bash
   pnpm dev
   ```

To work on accounts or team workspaces, start the local Supabase stack with `pnpm db:start`. This needs Docker. Stop it with `pnpm db:stop`.

Use pnpm only. Do not use npm or yarn. They create a different lock file.

### Desktop app

Only to work on the desktop shell in `apps/desktop` (ADR [009](./docs/adr/009-tauri-desktop-windows-linux-first.md)). You also need:

- Rust, stable, from [rustup](https://rustup.rs). The crate needs Rust 1.85 or later.
- On Linux, WebKitGTK 4.1 and the build tools. On Debian and Ubuntu:

  ```bash
  sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev \
    libssl-dev build-essential pkg-config
  ```

- On Windows, the Microsoft C++ Build Tools and WebView2 (included in Windows 10 and 11).

Then:

```bash
pnpm desktop dev     # the app with hot reload
pnpm desktop build   # installers in apps/desktop/src-tauri/target/release/bundle
```

On Linux, `pnpm desktop build` renames the Debian package with `dpkg-deb` (part of Debian and Ubuntu).

Run the Rust checks in `apps/desktop/src-tauri`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` and `cargo test`. See [`apps/desktop/README.md`](./apps/desktop/README.md) for releases, updates and the 20,000-row measurement.

### Common commands

| Command          | Action                                                  |
| ---------------- | ------------------------------------------------------- |
| `pnpm dev`       | Starts the apps and the Worker                          |
| `pnpm test`      | Runs all tests                                          |
| `pnpm lint`      | Checks the code with ESLint                             |
| `pnpm typecheck` | Checks the TypeScript types                             |
| `pnpm format`    | Formats the code with Prettier                          |
| `pnpm build`     | Builds all packages and apps                            |
| `pnpm e2e`       | Runs the end-to-end tests (needs `pnpm db:start`)       |
| `pnpm desktop`   | Runs the Tauri CLI for the desktop app (needs Rust)     |
| `pnpm db:start`  | Starts the local Supabase stack                         |
| `pnpm db:reset`  | Resets the local database and runs the migrations again |

To run a command in one package, use `--filter`. For example: `pnpm --filter @certinova/record test`.

## Branches

Create one branch for each change. Start from the latest `main`.

Name the branch `<type>/<short-description>`. Use the same types as the commit messages. Examples:

- `feat/csv-import`
- `fix/qr-code-size`
- `docs/adr-template`

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/). The git hooks check each commit message. A commit with a bad message fails.

Write the message as `<type>(<scope>): <summary>`. The scope is optional. Write the summary in lower case and in the imperative mood. Examples:

- `feat(render): wrap long names to two lines`
- `fix(verify): show an error for a revoked key`
- `docs: add adr for the sync protocol`

Use one of these types:

| Type       | Use it for                                   |
| ---------- | -------------------------------------------- |
| `feat`     | A new feature                                |
| `fix`      | A bug fix                                    |
| `docs`     | Documentation only                           |
| `test`     | Tests only                                   |
| `refactor` | A code change that does not change behaviour |
| `chore`    | Tooling, dependencies and other maintenance  |
| `ci`       | CI workflows                                 |
| `revamp`   | A large rework of an area                    |

## Pull requests

- Make one change in each pull request. Do not mix a feature, a refactor and a format change.
- Link the issue. Write `Closes #<number>` in the description.
- Add or update tests for each change. We do not merge code changes without tests.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you open the pull request.
- Fill in the pull request template.
- Keep the pull request small. Small pull requests get a faster review.

### Architecture changes

Some changes need an architecture decision record (ADR). Examples:

- A new framework, a new hosted service, or a library with wide use.
- A change to how data is stored, synced, signed or verified.
- A change to a public format, such as the signed record.

Write the ADR first. Follow the steps in [docs/adr/README.md](./docs/adr/README.md). Open it as its own pull request, or put it at the start of your pull request. Do not change an accepted decision without a new ADR.

## Code style

- Write TypeScript. Define correct types. Do not use `any` without a reason.
- Prettier formats the code. ESLint checks it. Run `pnpm format` and `pnpm lint` before you commit.
- Follow the patterns in the package that you change.
- Use the shared components in `packages/ui` for UI work.
- Write UI text in English only. See [ADR 013](./docs/adr/013-support-english-only.md).

## AI Code Acceptance Policy

We welcome the use of AI tools (e.g., Copilot, ChatGPT, Cursor, Antigravity) to help you write, refactor, or debug code, they can improve productivity and learning. However, we do not accept issues or pull requests that are generated or submitted entirely by bots, automation scripts, or autonomous agents without meaningful human oversight. You, as the contributor, must take full ownership of every line of code you submit. This means: understanding how it works, testing it, verifying it fits the project’s goals, and being able to explain or defend it during review. AI can assist, but it cannot be your proxy.

Examples of what is / isn’t accepted

- Accepted: You use Copilot to auto-complete a function, then you review, test, and adjust it before opening the PR.
- Accepted: You ask ChatGPT for a regex pattern, understand what it does, and integrate it responsibly.
- Not accepted: An automated bot creates an issue titled “Fix bug” with AI-generated logs and no reproduction steps.
- Not accepted: A PR submitted by a GitHub Actions bot or script with AI-generated code that you haven’t personally verified or even run locally.
- Not accepted: Copy-pasting large AI-generated refactors without understanding side effects, error handling, or performance impact.
- Not accepted: Using an AI agent to automatically comment on or close issues without human triage.

> Bottom line: AI can write code, but you are responsible for it. If you can’t explain what the PR does, don’t open it.

## Licence of contributions

CertiNova is licensed under AGPL-3.0-only. `packages/record` is licensed under MIT. Your contribution uses the licence of the package that you change. See [ADR 011](./docs/adr/011-license-agpl-and-mit.md).

## Join the community

If you have questions or want to discuss the project, join our [Discord Server](https://discord.gg/MURy4QARpd).

---

By contributing, you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md).
