export type Clock = () => number

export const MS_PER_DAY = 86_400_000

export const systemClock: Clock = () => Date.now()

/** Whole days since 1970-01-01 UTC, as in the record's `t`. */
export const toDay = (ms: number): number => Math.floor(ms / MS_PER_DAY)

export const toIso = (ms: number): string => new Date(ms).toISOString()

export const toIsoOrNull = (ms: number | null): string | null => (ms === null ? null : toIso(ms))
