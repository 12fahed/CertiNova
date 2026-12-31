import { inject } from 'vue'
import { useAccounts } from '@/composables/accounts/useAccounts.ts'
import { useSigningServices } from '@/composables/signing/useSigningServices.ts'
import { useOptionalCapabilities } from '@/composables/useCapabilities.ts'
import { useOptionalDatabaseContext, type DatabaseState } from '@/database/database.ts'
import { sessionKey } from '@/database/session.ts'
import { checkBrowserSupport } from '@/lib/browser-support.ts'
import { browserName } from '@/lib/diagnostics/browser.ts'
import { appErrors, type ErrorLog } from '@/lib/diagnostics/error-log.ts'
import { formatDiagnosticReport, type DiagnosticFacts } from '@/lib/diagnostics/report.ts'
import { currentOsFamily } from '@/lib/usage/index.ts'

function databaseStatus(state: DatabaseState | undefined): string {
  if (!state) return 'unknown'
  switch (state.status) {
    case 'ready':
      return 'open'
    case 'busy':
      return `busy (${state.cause})`
    case 'unsupported':
      return `unsupported: ${state.reason}`
    default:
      return state.status
  }
}

const settle = <T>(work: (() => Promise<T>) | undefined): Promise<T | null> =>
  work ? work().catch(() => null) : Promise.resolve(null)

/** Builds the "Copy diagnostic report" text from what this page can see. Works without a session. */
export function useDiagnosticReport(errors: ErrorLog = appErrors) {
  const capabilities = useOptionalCapabilities()
  const database = useOptionalDatabaseContext()
  const session = inject(sessionKey, null)
  const accounts = useAccounts()
  const signing = useSigningServices()

  async function facts(): Promise<DiagnosticFacts> {
    const state = database?.state.value
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
    const [persisted, estimate, ed25519, summary] = await Promise.all([
      settle(storage?.persisted ? () => storage.persisted() : undefined),
      settle(storage?.estimate ? () => storage.estimate() : undefined),
      settle(() => signing.ed25519()),
      settle(session ? () => session.db.local.stats.summary() : undefined),
    ])
    const workspaces = summary?.workspaces ?? []
    const sum = (pick: (counts: (typeof workspaces)[number]['counts']) => number) =>
      workspaces.reduce((total, w) => total + pick(w.counts), 0)
    return {
      generatedAt: new Date(),
      app: { version: __APP_VERSION__, mode: import.meta.env.MODE },
      browser: browserName(navigator as Parameters<typeof browserName>[0]),
      os: currentOsFamily(),
      online: navigator.onLine,
      crossOriginIsolated: globalThis.crossOriginIsolated === true,
      workers: typeof Worker === 'function',
      threads: navigator.hardwareConcurrency || null,
      ed25519,
      missingFeatures: checkBrowserSupport().missing,
      storage: {
        persisted,
        usage: estimate?.usage ?? null,
        quota: estimate?.quota ?? null,
        database: databaseStatus(state),
        schemaVersion: state?.status === 'ready' ? state.db.schemaVersion : null,
      },
      capabilities: capabilities?.value ?? null,
      accountsConfigured: accounts !== null,
      directoryConfigured: signing.directory !== null,
      signedIn: capabilities?.value.signedIn ?? false,
      workspace: session?.workspace.value ? session.kind.value : null,
      counts: summary
        ? {
            workspaces: workspaces.length,
            projects: sum((c) => c.projects),
            designs: sum((c) => c.designs),
            lists: sum((c) => c.recipientLists),
            batches: sum((c) => c.batches),
          }
        : null,
      errors: errors.entries(),
    }
  }

  return { text: async () => formatDiagnosticReport(await facts()) }
}
