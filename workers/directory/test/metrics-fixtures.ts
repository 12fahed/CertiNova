import { env } from 'cloudflare:workers'
import { NOW } from './harness.ts'

export const METRICS_TABLES = [
  'events',
  'daily_totals',
  'daily_installs',
  'monthly_installs',
  'rollups',
]

export async function clearMetrics(): Promise<void> {
  await env.METRICS.batch(
    METRICS_TABLES.map((table) => env.METRICS.prepare(`DELETE FROM ${table}`)),
  )
}

let serial = 0
/** A fresh UUID with a readable counter. */
export const uuid = () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`

export function generate(overrides: Record<string, unknown> = {}) {
  return {
    id: uuid(),
    kind: 'generate',
    count: 25,
    format: 'pdf-zip',
    platform: 'web',
    os: 'windows',
    version: '2.0.0',
    installId: '00000000-0000-4000-8000-0000000000aa',
    time: NOW - 60_000,
    ...overrides,
  }
}

export function opened(overrides: Record<string, unknown> = {}) {
  const { count: _, format: __, ...event } = generate({ kind: 'app_opened', ...overrides })
  return event
}
