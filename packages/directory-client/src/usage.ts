// Anonymous usage events (ADR 019). Every field is listed on the privacy page: change both.

export const USAGE_EVENTS_PATH = '/v1/events'

export const USAGE_EVENT_KINDS = ['generate', 'app_opened'] as const
export type UsageEventKind = (typeof USAGE_EVENT_KINDS)[number]

/** The generator's output formats (`OutputFormat['type']` in the web app). */
export const USAGE_FORMATS = ['pdf-zip', 'pdf-combined', 'png-zip'] as const
export type UsageFormat = (typeof USAGE_FORMATS)[number]

export const USAGE_PLATFORMS = ['web', 'desktop'] as const
export type UsagePlatform = (typeof USAGE_PLATFORMS)[number]

export const OS_FAMILIES = [
  'windows',
  'macos',
  'linux',
  'android',
  'ios',
  'chromeos',
  'other',
] as const
export type OsFamily = (typeof OS_FAMILIES)[number]

const DAY_MS = 86_400_000

export const USAGE_LIMITS = {
  eventsPerRequest: 50,
  requestBytes: 32 * 1024,
  /** Certificates in one `generate` event: a run draws one recipient list, at most 50,000 rows. */
  maxCount: 50_000,
  /** The Worker refuses older events and the outbox drops them. */
  maxAgeMs: 30 * DAY_MS,
  /** How far ahead of the Worker's clock an event's time may be. */
  maxSkewMs: 60 * 60_000,
  /** Events a device keeps while it cannot send. */
  outboxSize: 1_000,
  versionLength: 32,
} as const

interface UsageEventBase {
  /** UUID, for de-duplication. */
  readonly id: string
  readonly platform: UsagePlatform
  readonly os: OsFamily
  /** App version, e.g. `2.0.0`. */
  readonly version: string
  /** Random UUID made on first run. */
  readonly installId: string
  /** Unix ms. */
  readonly time: number
}

export interface GenerateUsageEvent extends UsageEventBase {
  readonly kind: 'generate'
  readonly count: number
  readonly format: UsageFormat
}

export interface AppOpenedUsageEvent extends UsageEventBase {
  readonly kind: 'app_opened'
}

export type UsageEvent = GenerateUsageEvent | AppOpenedUsageEvent

/** `POST /v1/events` body. All events come from one install. */
export interface UsageBatch {
  readonly events: readonly UsageEvent[]
}

export type UsageEventStatus = 'accepted' | 'duplicate' | 'rejected'

export interface UsageEventResult {
  readonly status: UsageEventStatus
  /** Why a rejected event was refused. Rejected events must not be sent again. */
  readonly reason?: string
}

/** `POST /v1/events` answer: one result per sent event, in the order sent. */
export interface UsageBatchResult {
  readonly results: readonly UsageEventResult[]
}

/** A UTC calendar day, `YYYY-MM-DD`. `app_opened` is counted once per install per UTC day. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
