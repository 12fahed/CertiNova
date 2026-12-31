import type { Started } from '@/bootstrap.ts'
import { button, byTestId, waitFor } from './perf/dom.ts'
import type { Invoke } from './platform/ipc.ts'
import { blobSaver } from './platform/outputs.ts'

/**
 * Update test builds only (`VITE_DESKTOP_SMOKE=update`, debug Rust build with
 * `CERTINOVA_UPDATE_ENDPOINT` and `CERTINOVA_SMOKE_DIR`): lets the start-up check run, presses
 * Install on the notice, and restarts into the new version. Each launch writes
 * `update-report-<time>.json` with what it saw.
 */
export async function runUpdateSmoke(invoke: Invoke, started: Started): Promise<void> {
  const report: Record<string, unknown> = {}
  let restart = false
  try {
    await waitFor('the database', () => started.database.state.value.status === 'ready')
    const outcome = await waitFor(
      'the update check',
      () => {
        // The update notice waits for the first-run usage notice, shown on a fresh install.
        button('Dismiss usage notice')?.click()
        const waited = Date.now() - performance.timeOrigin > 20_000
        return byTestId('update-notice') ?? (waited ? 'no-notice' : null)
      },
      30_000,
    )
    if (outcome === 'no-notice') {
      report['notice'] = null
    } else {
      report['notice'] = outcome.querySelector('h2')?.textContent?.trim()
      report['notes'] = byTestId('update-notes')?.textContent?.trim() ?? null
      // A package manager owns this copy: the notice links to the release instead.
      report['releasePage'] = button('Open release page', outcome) !== null
      const install = button('Install', outcome)
      if (install) {
        install.click()
        const end = await waitFor(
          'the install',
          () =>
            button('Restart now', outcome) ??
            outcome.querySelector('[role="alert"]')?.textContent?.trim(),
          120_000,
        )
        if (typeof end === 'string') report['installError'] = end
        else {
          report['installed'] = outcome.querySelector('h2')?.textContent?.trim()
          restart = true
        }
      }
    }
    report['ok'] = true
  } catch (error) {
    report['ok'] = false
    report['error'] = error instanceof Error ? error.message : String(error)
  }
  const name = `update-report-${Date.now()}.json`
  await blobSaver(invoke)(new Blob([JSON.stringify(report, null, 2)]), name)
  if (restart) button('Restart now')?.click()
}
