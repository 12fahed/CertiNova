import {
  OS_FAMILIES,
  USAGE_FORMATS,
  USAGE_LIMITS,
  USAGE_PLATFORMS,
  type OsFamily,
  type UsageEvent,
  type UsageFormat,
  type UsagePlatform,
} from '@certinova/directory-client'
import type { JsonValue, OutboxEvent } from '@certinova/storage'

/** The same for every event from this app. */
export interface UsageSource {
  readonly platform: UsagePlatform
  readonly os: OsFamily
  readonly version: string
}

/** What the outbox keeps per event. The row's ID and creation time become `id` and `time`. */
export type QueuedPayload = UsageSource & {
  readonly installId: string
  readonly count?: number
  readonly format?: UsageFormat
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value)

export function queuedPayload(
  source: UsageSource,
  installId: string,
  generate?: { count: number; format: UsageFormat },
): JsonValue {
  const payload: Record<string, JsonValue> = {
    platform: source.platform,
    os: source.os,
    version: source.version,
    installId,
  }
  if (generate) {
    payload['count'] = generate.count
    payload['format'] = generate.format
  }
  return payload
}

/** The event as sent, holding only the allowed fields. Null for a row that cannot be one. */
export function wireEvent(row: OutboxEvent): UsageEvent | null {
  const p = row.payload
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return null
  const { platform, os, version, installId, count, format } = p as Record<string, unknown>
  if (
    !UUID.test(row.id) ||
    !oneOf(USAGE_PLATFORMS, platform) ||
    !oneOf(OS_FAMILIES, os) ||
    typeof version !== 'string' ||
    version.length === 0 ||
    version.length > USAGE_LIMITS.versionLength ||
    typeof installId !== 'string' ||
    !UUID.test(installId)
  ) {
    return null
  }
  const base = { id: row.id, platform, os, version, installId, time: row.createdAt }
  if (row.kind === 'app_opened') return { ...base, kind: 'app_opened' }
  if (
    row.kind === 'generate' &&
    Number.isSafeInteger(count) &&
    (count as number) >= 1 &&
    (count as number) <= USAGE_LIMITS.maxCount &&
    oneOf(USAGE_FORMATS, format)
  ) {
    return { ...base, kind: 'generate', count: count as number, format }
  }
  return null
}
