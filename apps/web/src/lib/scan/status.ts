import { issueTotal } from './notices.ts'
import type { ScanResult } from './protocol.ts'

export type ScanState =
  | { readonly status: 'off' }
  | {
      readonly status: 'running'
      readonly done: number
      readonly total: number
      /** The last finished result, shown until this scan ends. */
      readonly result: ScanResult | null
    }
  | { readonly status: 'done'; readonly result: ScanResult; readonly ms: number }
  | { readonly status: 'failed'; readonly message: string }

const count = (n: number): string => n.toLocaleString('en-US')

function duration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** One line for the row picker, e.g. "Checked 2,000 rows in 1.4 s · 7 issues". */
export function scanStatusText(state: ScanState): string {
  switch (state.status) {
    case 'off':
      return ''
    case 'running':
      return `Checking every row… ${count(state.done)} of ${count(state.total)}`
    case 'failed':
      return `Couldn't check every row${state.message ? `: ${state.message}` : ''}`
    case 'done': {
      const issues = issueTotal(state.result)
      const rows = `${count(state.result.rows)} row${state.result.rows === 1 ? '' : 's'}`
      const found = issues === 0 ? 'no issues' : `${count(issues)} issue${issues === 1 ? '' : 's'}`
      return `Checked ${rows} in ${duration(state.ms)} · ${found}`
    }
  }
}
