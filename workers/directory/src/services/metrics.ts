import {
  OS_FAMILIES,
  USAGE_EVENT_KINDS,
  USAGE_FORMATS,
  USAGE_LIMITS,
  USAGE_PLATFORMS,
  type UsageEventResult,
} from '@certinova/directory-client'
import { isUuid, type JsonObject } from '../http/validate.ts'
import type {
  InstallSplit,
  MetricsDimension,
  MetricsStore,
  MonthRange,
  RollupRun,
  SplitTotal,
  UsageEventRow,
} from '../stores/types.ts'
import { MS_PER_DAY, toDay } from '../time.ts'

const BASE_KEYS = ['id', 'kind', 'platform', 'os', 'version', 'installId', 'time']
const GENERATE_KEYS = [...BASE_KEYS, 'count', 'format']
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[0-9A-Za-z.-]{1,20})?$/

/** Raw events are kept 12 months; totals forever. */
export const RAW_RETENTION_DAYS = 365
/**
 * Days the nightly rollup recomputes, back from today. Covers the oldest event the Worker takes
 * (30 days) plus a day of clock skew, so late outbox deliveries land in their own day.
 */
export const ROLLUP_WINDOW_DAYS = Math.ceil(USAGE_LIMITS.maxAgeMs / MS_PER_DAY) + 1

export type ParsedEvent =
  | { readonly ok: true; readonly row: UsageEventRow }
  | { readonly ok: false; readonly reason: string }

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value)

/** Checks one event against ADR 019's fields and limits. `now` is the Worker's clock. */
export function parseUsageEvent(value: unknown, now: number): ParsedEvent {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'not_an_object' }
  }
  const event = value as JsonObject
  const kind = event['kind']
  if (!oneOf(USAGE_EVENT_KINDS, kind)) return { ok: false, reason: 'kind' }
  const allowed = kind === 'generate' ? GENERATE_KEYS : BASE_KEYS
  if (Object.keys(event).some((key) => !allowed.includes(key))) {
    return { ok: false, reason: 'unknown_field' }
  }
  const id = event['id']
  const installId = event['installId']
  if (typeof id !== 'string' || !isUuid(id)) return { ok: false, reason: 'id' }
  if (typeof installId !== 'string' || !isUuid(installId)) return { ok: false, reason: 'install' }
  if (!oneOf(USAGE_PLATFORMS, event['platform'])) return { ok: false, reason: 'platform' }
  if (!oneOf(OS_FAMILIES, event['os'])) return { ok: false, reason: 'os' }
  const version = event['version']
  if (
    typeof version !== 'string' ||
    version.length > USAGE_LIMITS.versionLength ||
    !VERSION.test(version)
  ) {
    return { ok: false, reason: 'version' }
  }
  const time = event['time']
  if (
    typeof time !== 'number' ||
    !Number.isSafeInteger(time) ||
    time > now + USAGE_LIMITS.maxSkewMs ||
    time < now - USAGE_LIMITS.maxAgeMs
  ) {
    return { ok: false, reason: 'time' }
  }

  let count: number | null = null
  let format: string | null = null
  if (kind === 'generate') {
    const value = event['count']
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > USAGE_LIMITS.maxCount
    ) {
      return { ok: false, reason: 'count' }
    }
    if (!oneOf(USAGE_FORMATS, event['format'])) return { ok: false, reason: 'format' }
    count = value
    format = event['format']
  }

  return {
    ok: true,
    row: {
      id,
      kind,
      count,
      format,
      platform: event['platform'],
      os: event['os'],
      version,
      installId,
      time,
      day: toDay(time),
    },
  }
}

/** `YYYY-MM` of a day number. */
export const monthOf = (day: number): string => new Date(day * MS_PER_DAY).toISOString().slice(0, 7)

/** The calendar months a span of days touches. */
export function monthsBetween(fromDay: number, toDay: number): MonthRange[] {
  const months: MonthRange[] = []
  let start = fromDay
  while (start <= toDay) {
    const date = new Date(start * MS_PER_DAY)
    const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / MS_PER_DAY
    const last = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / MS_PER_DAY - 1
    months.push({ month: monthOf(start), fromDay: first, toDay: last })
    start = last + 1
  }
  return months
}

export interface RecordOutcome {
  /** One per event, in order. */
  readonly results: UsageEventResult[]
  /** The install the batch came from, for the rate limit. Null when no event was valid. */
  readonly installId: string | null
}

export class MetricsService {
  constructor(
    private readonly store: MetricsStore,
    private readonly clock: () => number,
  ) {}

  /** Validates every event; the first valid one's install ID is the batch's. */
  parse(events: readonly unknown[]): { parsed: ParsedEvent[]; installId: string | null } {
    const now = this.clock()
    let installId: string | null = null
    const parsed = events.map((value): ParsedEvent => {
      const result = parseUsageEvent(value, now)
      if (!result.ok) return result
      installId ??= result.row.installId
      if (result.row.installId !== installId) return { ok: false, reason: 'install_mismatch' }
      return result
    })
    return { parsed, installId }
  }

  /** Stores the valid events once each. */
  async record(parsed: readonly ParsedEvent[]): Promise<UsageEventResult[]> {
    const rows = parsed.flatMap((event) => (event.ok ? [event.row] : []))
    const inserted = await this.store.insert(rows)
    let next = 0
    return parsed.map((event) => {
      if (!event.ok) return { status: 'rejected', reason: event.reason }
      return { status: inserted[next++] ? 'accepted' : 'duplicate' }
    })
  }

  /** The nightly job: recompute recent totals, then drop raw events past retention. */
  async rollup(): Promise<RollupRun> {
    const now = this.clock()
    const today = toDay(now)
    const fromDay = today - ROLLUP_WINDOW_DAYS
    // Events may be up to an hour ahead of the clock: include tomorrow.
    const toDayIncl = today + 1
    await this.store.rollup(fromDay, toDayIncl, monthsBetween(fromDay, toDayIncl))
    const deleted = await this.store.deleteBefore(today - RAW_RETENTION_DAYS)
    const run: RollupRun = { ranAt: now, fromDay, toDay: toDayIncl, deleted }
    await this.store.recordRun(run)
    return run
  }
}

export const DASHBOARD_RANGES = [30, 90] as const
export type DashboardRange = (typeof DASHBOARD_RANGES)[number]

export const DIMENSIONS: readonly MetricsDimension[] = ['platform', 'os', 'version', 'format']

export interface Dashboard {
  readonly now: number
  readonly range: DashboardRange
  readonly lastRun: RollupRun | null
  /** Newest first, every day of the range, zeros included. */
  readonly days: readonly { day: number; certificates: number; runs: number; installs: number }[]
  /** The last 12 months, oldest first, zeros included. */
  readonly months: readonly {
    month: string
    certificates: number
    runs: number
    installs: number
  }[]
  /** Certificates in the range, by dimension. */
  readonly generated: Readonly<Record<MetricsDimension, readonly SplitTotal[]>>
  /** Active installs by dimension in `installMonth`. */
  readonly installMonth: string
  readonly installs: Readonly<Record<MetricsDimension, readonly InstallSplit[]>>
}

export async function loadDashboard(
  store: MetricsStore,
  now: number,
  range: DashboardRange,
): Promise<Dashboard> {
  const today = toDay(now)
  const fromDay = today - range + 1
  const monthDays = monthsBetween(today - 400, today).slice(-12)
  const firstMonth = monthDays[0]!
  const thisMonth = monthDays.at(-1)!.month

  const [lastRun, byDay, installsByDay, byMonth, installsByMonth] = await Promise.all([
    store.lastRun(),
    store.generatedByDay(fromDay, today),
    store.installsByDay(fromDay, today),
    store.generatedByMonth(firstMonth.fromDay),
    store.installsByMonth(firstMonth.month),
  ])
  const generated = {} as Record<MetricsDimension, readonly SplitTotal[]>
  const installs = {} as Record<MetricsDimension, readonly InstallSplit[]>
  await Promise.all(
    DIMENSIONS.map(async (dimension) => {
      generated[dimension] = await store.generatedBy(dimension, fromDay, today)
      installs[dimension] = await store.installsInMonthBy(dimension, thisMonth)
    }),
  )

  const dayTotals = new Map(byDay.map((row) => [row.day, row]))
  const dayInstalls = new Map(installsByDay.map((row) => [Number(row.period), row.installs]))
  const days = []
  for (let day = today; day >= fromDay; day--) {
    const total = dayTotals.get(day)
    days.push({
      day,
      certificates: total?.certificates ?? 0,
      runs: total?.events ?? 0,
      installs: dayInstalls.get(day) ?? 0,
    })
  }
  const monthTotals = new Map(byMonth.map((row) => [row.month, row]))
  const monthInstalls = new Map(installsByMonth.map((row) => [String(row.period), row.installs]))
  const months = monthDays.map(({ month }) => ({
    month,
    certificates: monthTotals.get(month)?.certificates ?? 0,
    runs: monthTotals.get(month)?.events ?? 0,
    installs: monthInstalls.get(month) ?? 0,
  }))

  return { now, range, lastRun, days, months, generated, installMonth: thisMonth, installs }
}
