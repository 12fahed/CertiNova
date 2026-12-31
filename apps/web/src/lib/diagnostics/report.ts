import type { Capabilities } from '@/lib/capabilities.ts'
import { formatBytes, plural } from '@/lib/format.ts'
import type { LoggedError } from './error-log.ts'

/** Everything a diagnostic report says. Counts and yes/no only: no names, titles, IDs or URLs. */
export interface DiagnosticFacts {
  readonly generatedAt: Date
  readonly app: { readonly version: string; readonly mode: string }
  readonly browser: string
  readonly os: string
  readonly online: boolean
  readonly crossOriginIsolated: boolean
  readonly workers: boolean
  readonly threads: number | null
  readonly ed25519: boolean | null
  /** Features the app needs that this browser lacks (browser-support.ts). */
  readonly missingFeatures: readonly string[]
  readonly storage: {
    readonly persisted: boolean | null
    readonly usage: number | null
    readonly quota: number | null
    /** `open`, `opening`, `busy`, or `unsupported: <reason>`. */
    readonly database: string
    readonly schemaVersion: number | null
  }
  readonly capabilities: Capabilities | null
  readonly accountsConfigured: boolean
  readonly directoryConfigured: boolean
  readonly signedIn: boolean
  readonly workspace: 'personal' | 'team' | null
  /** Personal workspaces on this device. */
  readonly counts: {
    readonly workspaces: number
    readonly projects: number
    readonly designs: number
    readonly lists: number
    readonly batches: number
  } | null
  readonly errors: readonly LoggedError[]
}

const yesNo = (value: boolean | null) => (value === null ? 'unknown' : value ? 'yes' : 'no')
const bytes = (value: number | null) => (value === null ? 'unknown' : formatBytes(value, 'en-US'))

const CAPABILITY_FLAGS = [
  'signIn',
  'teams',
  'verifiableCertificates',
  'plainQr',
  'exportToFolder',
  'systemFonts',
] as const satisfies readonly (keyof Capabilities)[]

/** Plain text for a bug report. Same facts, same text. */
export function formatDiagnosticReport(facts: DiagnosticFacts): string {
  const { storage, capabilities, counts } = facts
  const on = capabilities ? CAPABILITY_FLAGS.filter((flag) => capabilities[flag]) : []
  const lines = [
    'CertiNova diagnostic report',
    `Generated: ${facts.generatedAt.toISOString()}`,
    '',
    'App',
    `  Version: ${facts.app.version}`,
    `  Build: ${facts.app.mode}`,
    `  Platform: ${capabilities?.platform ?? 'unknown'}`,
    `  Capabilities: ${on.length ? on.join(', ') : 'none'}`,
    '',
    'Browser',
    `  Browser: ${facts.browser}`,
    `  OS: ${facts.os}`,
    `  Online: ${yesNo(facts.online)}`,
    `  Cross-origin isolated: ${yesNo(facts.crossOriginIsolated)}`,
    `  Workers: ${yesNo(facts.workers)}${facts.threads ? ` (${facts.threads} threads)` : ''}`,
    `  Web Crypto Ed25519: ${yesNo(facts.ed25519)}`,
    `  Missing features: ${facts.missingFeatures.length ? facts.missingFeatures.join(', ') : 'none'}`,
    '',
    'Storage',
    `  Persistent storage: ${storage.persisted === null ? 'unknown' : storage.persisted ? 'granted' : 'not granted'}`,
    `  Used: ${bytes(storage.usage)} of ${bytes(storage.quota)}`,
    `  Device database (SQLite in OPFS): ${storage.database}`,
    `  Schema version: ${storage.schemaVersion ?? 'unknown'}`,
    '',
    'Accounts',
    `  Accounts configured: ${yesNo(facts.accountsConfigured)}`,
    `  Directory configured: ${yesNo(facts.directoryConfigured)}`,
    `  Signed in: ${yesNo(facts.signedIn)}`,
    `  Open workspace: ${facts.workspace ?? 'none'}`,
    '',
    'On this device',
    counts
      ? `  ${[
          plural(counts.workspaces, 'personal workspace'),
          plural(counts.projects, 'project'),
          plural(counts.designs, 'design'),
          plural(counts.lists, 'recipient list'),
          plural(counts.batches, 'batch', 'batches'),
        ].join(', ')}`
      : '  unknown',
    '',
    `Recent errors (${facts.errors.length})`,
    ...(facts.errors.length
      ? facts.errors.map(
          (e) => `  ${new Date(e.time).toISOString()} ${e.code ? `[${e.code}] ` : ''}${e.message}`,
        )
      : ['  none']),
  ]
  return `${lines.join('\n')}\n`
}

/** What the "What's in it" list tells people before they copy. */
export const REPORT_CONTENTS =
  'The app version, your browser and operating system, which browser features work, storage use, whether you’re signed in, how many projects, designs, lists and batches this device holds, and the last 20 errors with names, emails, links and IDs removed. It never includes recipients, names, emails, titles or IDs.'
