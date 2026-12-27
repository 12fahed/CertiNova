import type { Hono, MiddlewareHandler } from 'hono'
import { adminCsp, renderDashboard } from '../admin/page.ts'
import { devBypassApplies } from '../auth/access.ts'
import type { AppEnv } from '../env.ts'
import { DASHBOARD_RANGES, loadDashboard, type DashboardRange } from '../services/metrics.ts'

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
}

/**
 * Cloudflare Access in front, checked again here. Fails closed: without the Access settings or
 * a valid token the answer is 403 and no data.
 */
const requireAccess: MiddlewareHandler<AppEnv> = async (c, next) => {
  const deps = c.get('deps')
  if (devBypassApplies(c.env?.ADMIN_DEV_BYPASS, c.req.url)) {
    deps.log.warn('admin_dev_bypass')
    return next()
  }
  const token = c.req.header('cf-access-jwt-assertion')
  const access = deps.access
  if (!access || !token || !(await access.verify(token))) {
    deps.log.warn('admin_forbidden', { configured: access !== null, token: Boolean(token) })
    return c.text('Forbidden', 403, SECURITY_HEADERS)
  }
  await next()
}

export function adminRoutes(app: Hono<AppEnv>): void {
  app.get('/admin', requireAccess, async (c) => {
    const deps = c.get('deps')
    const asked = Number(c.req.query('days'))
    const range: DashboardRange = (DASHBOARD_RANGES as readonly number[]).includes(asked)
      ? (asked as DashboardRange)
      : 30
    const data = await loadDashboard(deps.metrics, deps.clock(), range)
    return c.html(renderDashboard(data), 200, {
      ...SECURITY_HEADERS,
      'content-security-policy': await adminCsp(),
    })
  })
}
