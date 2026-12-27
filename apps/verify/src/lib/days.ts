import { fromEpochDays, toEpochDays } from '@certinova/record'

/** Today's day number (days since 1970-01-01 UTC), the unit of the record's `t` and `x`. */
export function todayNumber(now: Date = new Date()): number {
  return toEpochDays(now)
}

/** "5 March 2026" for a day number, read in UTC like the record. */
export function formatDay(day: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(fromEpochDays(day))
}
