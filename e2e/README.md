# End-to-end tests

Playwright tests of the web app and the verify page as people use them, in Chromium and Firefox.
They run against production builds served with the real `_headers` (CSP and security headers), the
directory Worker under `wrangler dev`, and the local Supabase stack.

## Run them locally

Prerequisites: Docker (for Supabase) and the Playwright browsers.

```bash
pnpm db:start                                              # once; needs Docker
pnpm --filter @certinova/e2e exec playwright install chromium firefox
pnpm e2e                                                   # Chromium and Firefox
pnpm e2e:ui                                                # Playwright UI mode, for debugging
pnpm --filter @certinova/e2e exec playwright test --project=chromium specs/issue.spec.ts
```

Each run:

1. reads the Supabase URL and keys from `supabase status` (nothing is stored in the repo);
2. starts `wrangler dev` for the directory on its own D1 state in `e2e/.cache/`, with throwaway
   vars written there. The directory signing key is derived at run time; your
   `workers/directory/.dev.vars` is never read;
3. builds the web app and the verify page with only the test variables (`apps/*/.env.local` is
   ignored) and serves them with their `_headers`;
4. runs the specs. Each spec makes its own `e2e-…@example.test` accounts through the Supabase admin
   API and deletes them afterwards.

Ports: web 5371, verify 5372, directory 5373. Set `E2E_PORT_BASE` to move them (base + 1, 2, 3)
and `E2E_CACHE` to use another cache folder, for example to run two suites side by side.

| Variable                   | Effect                                                      |
| -------------------------- | ----------------------------------------------------------- |
| `E2E_REUSE_BUILDS=1`       | Skips the builds when `e2e/.cache/builds` has them          |
| `E2E_PORT_BASE`            | First of four ports (default 5370)                          |
| `E2E_CACHE`                | Cache folder (default `e2e/.cache`)                         |
| `E2E_PERF_BROWSER=firefox` | Runs the performance project in Firefox instead of Chromium |

`pnpm --filter @certinova/e2e serve` keeps the servers up until Ctrl+C; runs started meanwhile use
them. Reports, traces and server logs are in `e2e/.cache/report`, `test-results` and `logs`.

## What every test checks

The fixture in `fixtures/test.ts` fails a test on any console error, uncaught page error or CSP
violation (`securitypolicyviolation` events and CSP console messages). The servers add a
`report-uri` to the CSP, and the run fails if any report arrives, which also catches violations in
workers. `specs/guard.spec.ts` proves the guard sees a violation. A test that expects an error
allows it with `guard.allow(pattern)`.

Locale `en-US` and time zone UTC are pinned. Assertions never depend on today's date.

## Specs

| Spec               | Covers                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `design.spec.ts`   | New project, starter design, placing a field, moving it by typing and with arrow keys      |
| `import.spec.ts`   | CSV and paste, column matching, a blocking problem fixed in the grid                       |
| `generate.spec.ts` | ZIP of PDFs and of PNGs, test export with SAMPLE that the verify page calls a sample       |
| `issue.spec.ts`    | Sign in, device signing, verifiable batch with hidden names, download again byte for byte  |
| `verify.spec.ts`   | Verified by link, PDF and PNG upload; hidden name check; a changed link is not valid       |
| `revoke.spec.ts`   | Revoking one certificate of a batch; the verify page shows it revoked, the others verified |
| `teams.spec.ts`    | Invite links, editor's design lock seen by the owner, viewer can't issue, deletion refused |
| `a11y.spec.ts`     | Skip link, dialog focus return, keyboard-only issuing with the usage notice on screen      |
| `guard.spec.ts`    | The guard itself                                                                           |

## Performance

`perf/rows-2000.perf.ts` imports 2,000 rows, scrolls the grid, generates a ZIP of PDFs and a
combined PDF, pauses and cancels a run, and issues 2,000 verifiable certificates. It is not part of
`pnpm e2e`; run it with `pnpm e2e:perf`. CI runs it nightly and on demand (`e2e-perf` workflow).
Numbers and budgets: [`docs/performance.md`](../docs/performance.md).
