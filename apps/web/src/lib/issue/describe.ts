import type { GenerateProgress, RowFailure, RowOutcome } from '@/lib/generate/index.ts'
import { plural } from '@/lib/format.ts'

const FAILURE_TEXT: Readonly<Record<string, string>> = {
  photo_missing: 'No matching photo',
  name_missing: 'No name',
  url_too_long: 'The verify link is too long for a QR code',
  asset_missing: 'An image or font of the design is missing',
  record_invalid: 'The stored record is damaged',
  render_failed: 'Could not be drawn',
}

/** One row's failure for people: "No matching photo". */
export function failureText(failure: RowFailure | undefined): string {
  if (!failure) return FAILURE_TEXT['render_failed']!
  return FAILURE_TEXT[failure.code] ?? failure.message
}

export interface FailureLine {
  readonly number: number
  readonly name: string
  readonly reason: string
}

export function failureLines(rows: readonly RowOutcome[]): FailureLine[] {
  return rows
    .filter((row) => row.status === 'failed')
    .map((row) => ({ number: row.number, name: row.name, reason: failureText(row.failure) }))
}

/** "about 40 a second" */
export function rateText(rate: number | null): string | null {
  if (rate === null || !Number.isFinite(rate) || rate <= 0) return null
  const rounded = rate >= 10 ? Math.round(rate) : Math.round(rate * 10) / 10
  return `about ${rounded.toLocaleString('en-US')} a second`
}

/** "About 3 seconds left", "About 2 minutes left". */
export function timeLeftText(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null
  if (seconds < 1) return 'Almost done'
  if (seconds < 90) return `About ${plural(Math.max(1, Math.round(seconds)), 'second')} left`
  if (seconds < 90 * 60) return `About ${plural(Math.round(seconds / 60), 'minute')} left`
  return `About ${plural(Math.round(seconds / 3600), 'hour')} left`
}

/** "4 threads · about 40 a second" */
export function throughputText(progress: GenerateProgress): string {
  const threads = progress.threads > 0 ? plural(progress.threads, 'thread') : 'Starting'
  const rate = rateText(progress.ratePerSecond)
  return rate ? `${threads} · ${rate}` : threads
}

/** The right side of the progress line. */
export function statusText(progress: GenerateProgress): string {
  switch (progress.state) {
    case 'starting':
      return 'Getting ready…'
    case 'paused':
      return 'Paused'
    case 'finishing':
      return 'Saving the file…'
    default:
      return timeLeftText(progress.secondsLeft) ?? 'Working out the time left…'
  }
}
