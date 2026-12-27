import { fromEpochDays, toEpochDays } from '@certinova/record'

/** `yyyy-mm-dd` of a day number (days since 1970-01-01 UTC). */
export function dayToIso(day: number): string {
  return fromEpochDays(day).toISOString().slice(0, 10)
}

/** The day number of `yyyy-mm-dd`, or null when it is not a date. */
export function isoToDay(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const date = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? null : toEpochDays(date)
}

export function todayNumber(now: Date = new Date()): number {
  return toEpochDays(now)
}

/** "5 Mar 2026" for a day number, read in UTC like the record's `t`. */
export function formatDayNumber(day: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(fromEpochDays(day))
}
