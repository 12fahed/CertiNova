import type { Hono } from 'hono'
import { USAGE_EVENTS_PATH, USAGE_LIMITS } from '@certinova/directory-client'
import type { AppEnv } from '../env.ts'
import { enforce, limitByIp } from '../http/middleware.ts'
import { onlyKeys, readJsonObject, requireArray } from '../http/validate.ts'
import { MetricsService } from '../services/metrics.ts'

/**
 * Anonymous usage events (ADR 019). Rate-limited per day-salted IP hash and per install; the
 * hash is a limiter key only and never reaches the metrics database.
 */
export function eventRoutes(app: Hono<AppEnv>): void {
  app.post(
    USAGE_EVENTS_PATH,
    limitByIp((limits) => limits.eventsByIp),
    async (c) => {
      const deps = c.get('deps')
      const body = await readJsonObject(c.req.raw, USAGE_LIMITS.requestBytes)
      onlyKeys(body, ['events'])
      const events = requireArray(body, 'events', 1, USAGE_LIMITS.eventsPerRequest)
      const service = new MetricsService(deps.metrics, deps.clock)
      const { parsed, installId } = service.parse(events)
      if (installId !== null) await enforce(deps.limits.eventsByInstall, `install:${installId}`)
      const results = await service.record(parsed)
      const tally = { accepted: 0, duplicate: 0, rejected: 0 }
      for (const result of results) tally[result.status]++
      deps.log.info('usage_events', tally)
      return c.json({ results })
    },
  )
}
