import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { ApiError, ErrorCode, errorBody } from './errors.ts'
import type { Bindings } from './bindings.ts'
import type { Deps } from './deps.ts'
import type { AppEnv } from './env.ts'
import { adminRoutes } from './routes/admin.ts'
import { eventRoutes } from './routes/events.ts'
import { publicRoutes } from './routes/public.ts'
import { teamRoutes } from './routes/team.ts'

const EXPOSED = ['ETag', 'Retry-After', 'X-Revocation-Sequence']
/** Origins of the Tauri webview: macOS and Linux, then Windows. */
export const DESKTOP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost']

/** On every response unless a route set its own (the /admin page has a CSP with a hash). */
export const DEFAULT_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

export function createApp(resolveDeps: (env: Bindings) => Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use('*', async (c, next) => {
    const started = Date.now()
    c.set('deps', resolveDeps(c.env))
    await next()
    // A copy: responses from the edge cache have immutable headers.
    const headers = new Headers(c.res.headers)
    for (const [name, value] of Object.entries(DEFAULT_HEADERS)) {
      if (!headers.has(name)) headers.set(name, value)
    }
    c.res = new Response(c.res.body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    })
    c.get('deps').log.info('request', {
      method: c.req.method,
      route: c.req.routePath,
      status: c.res.status,
      ms: Date.now() - started,
    })
  })

  // Public data may be read from any origin; account routes only from our apps.
  const anyOrigin = cors({ origin: '*', allowMethods: ['GET', 'HEAD'], exposeHeaders: EXPOSED })
  app.use('/v1/keys/*', anyOrigin)
  app.use('/v1/designs/*', anyOrigin)
  app.use('/v1/directory-key', anyOrigin)
  const ourApps = (extra: readonly string[] = []) =>
    cors({
      origin: (origin, c) =>
        (c.get('deps') as Deps).config.allowedOrigins.includes(origin) || extra.includes(origin)
          ? origin
          : null,
      allowMethods: ['GET', 'POST', 'DELETE'],
      allowHeaders: ['Authorization', 'Content-Type', 'X-CertiNova-Font-Licence'],
      exposeHeaders: EXPOSED,
      maxAge: 600,
    })
  app.use('/v1/teams/*', ourApps())
  app.use('/v1/reports', ourApps())
  // The desktop app only sends usage counts; it has no accounts (ADR 018).
  app.use('/v1/events', ourApps(DESKTOP_ORIGINS))

  app.get('/health', (c) => c.json({ status: 'ok' }))
  publicRoutes(app)
  teamRoutes(app)
  eventRoutes(app)
  adminRoutes(app)

  app.notFound((c) => c.json(errorBody(ErrorCode.NotFound, 'no such route'), 404))

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status, error.headers)
    }
    if (error instanceof HTTPException) {
      return c.json(errorBody(ErrorCode.BadRequest, error.message), error.status)
    }
    c.get('deps')?.log.error('unhandled_error', { name: error.name, route: c.req.routePath })
    return c.json(errorBody(ErrorCode.Internal, 'something went wrong'), 500)
  })

  return app
}
