const MS_PER_DAY = 86_400_000

/** Whole days since 1970-01-01 UTC, rounded down. */
export function toEpochDays(date: Date): number {
  const ms = date.getTime()
  if (!Number.isFinite(ms)) throw new RangeError('invalid date')
  const days = Math.floor(ms / MS_PER_DAY)
  if (days < 0) throw new RangeError('dates before 1970-01-01 are not supported')
  return days
}

/** UTC midnight of the given day number. */
export function fromEpochDays(days: number): Date {
  return new Date(days * MS_PER_DAY)
}
