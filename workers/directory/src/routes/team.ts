import type { Hono } from 'hono'
import { ApiError, ErrorCode } from '../errors.ts'
import type { AppContext, AppEnv } from '../env.ts'
import { readLimited } from '../http/body.ts'
import { authenticate, limitByIp, limitWrites, requireIssuer } from '../http/middleware.ts'
import { purge } from '../http/public-response.ts'
import {
  onlyKeys,
  optionalString,
  readJsonObject,
  requireArray,
  requireEnum,
  requireInteger,
  requireString,
  requireText,
} from '../http/validate.ts'
import { LIMITS } from '../limits.ts'
import { createServices, type Services } from '../services/index.ts'
import { tooLarge } from '../services/designs.ts'
import { REVOCATION_REASONS, type RevocationReason } from '../stores/types.ts'

const TEAM = '/v1/teams/:teamId'
const services = (c: AppContext): Services => createServices(c.get('deps'))
const json = (c: AppContext) => readJsonObject(c.req.raw, LIMITS.jsonBytes)
const param = (c: AppContext, name: string): string => c.req.param(name) ?? ''

/** Routes for signed-in members. Reads need any role; writes need owner or admin. */
export function teamRoutes(app: Hono<AppEnv>): void {
  // Per-IP limit before the token check bounds the work of any caller, reads included.
  app.use(
    `${TEAM}/*`,
    limitByIp((limits) => limits.publicReads),
    authenticate,
  )
  const write = [requireIssuer, limitWrites] as const

  // Keys
  app.get(`${TEAM}/keys`, async (c) =>
    c.json({ keys: await services(c).keys.list(c.get('caller')) }),
  )

  app.post(`${TEAM}/keys`, ...write, async (c) => {
    const body = await json(c)
    onlyKeys(body, ['publicKey', 'label', 'issuedAt', 'signature'])
    const key = await services(c).keys.register(c.get('caller'), {
      publicKey: requireString(body, 'publicKey'),
      label: requireText(body, 'label', LIMITS.keyLabelLength),
      issuedAt: requireInteger(body, 'issuedAt', 0, Number.MAX_SAFE_INTEGER),
      signature: requireString(body, 'signature'),
    })
    purge(c, [`/v1/keys/${key.keyId}`])
    return c.json({ key }, 201)
  })

  app.post(`${TEAM}/keys/:keyId/retire`, ...write, async (c) => {
    const key = await services(c).keys.retire(c.get('caller'), param(c, 'keyId'))
    purge(c, [`/v1/keys/${key.keyId}`])
    return c.json({ key })
  })

  app.post(`${TEAM}/keys/:keyId/compromise`, ...write, async (c) => {
    const body = await json(c)
    onlyKeys(body, ['from'])
    const from = requireInteger(body, 'from', 0, Number.MAX_SAFE_INTEGER)
    const key = await services(c).keys.compromise(c.get('caller'), param(c, 'keyId'), from)
    purge(c, [`/v1/keys/${key.keyId}`])
    return c.json({ key })
  })

  // Domains
  app.get(`${TEAM}/domains`, async (c) =>
    c.json({ domains: await services(c).domains.list(c.get('caller')) }),
  )

  app.post(`${TEAM}/domains`, ...write, async (c) => {
    const body = await json(c)
    onlyKeys(body, ['domain'])
    const { view, created } = await services(c).domains.add(
      c.get('caller'),
      requireString(body, 'domain'),
    )
    return c.json({ domain: view }, created ? 201 : 200)
  })

  app.post(`${TEAM}/domains/:domain/check`, ...write, async (c) => {
    const view = await services(c).domains.check(c.get('caller'), param(c, 'domain'))
    await purgeTeamKeys(c)
    return c.json({ domain: view })
  })

  app.delete(`${TEAM}/domains/:domain`, ...write, async (c) => {
    await services(c).domains.remove(c.get('caller'), param(c, 'domain'))
    await purgeTeamKeys(c)
    return c.body(null, 204)
  })

  // Revocations
  app.post(`${TEAM}/revocations`, ...write, async (c) => {
    const body = await json(c)
    onlyKeys(body, ['keyId', 'ids', 'reason'])
    const reason: RevocationReason | null =
      optionalString(body, 'reason') === undefined
        ? null
        : requireEnum(body, 'reason', REVOCATION_REASONS)
    const result = await services(c).revocations.revoke(
      c.get('caller'),
      requireString(body, 'keyId'),
      requireArray(body, 'ids', 1, LIMITS.revocationsPerCall),
      reason,
    )
    purge(c, [`/v1/keys/${result.keyId}/revocations`])
    return c.json(result)
  })

  app.post(`${TEAM}/revocations/undo`, ...write, async (c) => {
    const body = await json(c)
    onlyKeys(body, ['keyId', 'ids'])
    const result = await services(c).revocations.undo(
      c.get('caller'),
      requireString(body, 'keyId'),
      requireArray(body, 'ids', 1, LIMITS.revocationsPerCall),
    )
    purge(c, [`/v1/keys/${result.keyId}/revocations`])
    return c.json(result)
  })

  // Published designs
  app.get(`${TEAM}/designs`, async (c) =>
    c.json({ designs: await services(c).designs.list(c.get('caller')) }),
  )

  app.post(`${TEAM}/designs`, ...write, async (c) => {
    if (!fontLicenceConfirmed(c)) {
      throw new ApiError(
        400,
        ErrorCode.FontLicenceRequired,
        'confirm that the fonts in this design may be shared (fontLicence=true)',
      )
    }
    const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase()
    if (type !== 'application/octet-stream') {
      throw new ApiError(415, ErrorCode.UnsupportedMediaType, 'send application/octet-stream')
    }
    const bytes = await readLimited(c.req.raw, LIMITS.designBytes, tooLarge)
    const { view, created } = await services(c).designs.publish(c.get('caller'), bytes)
    return c.json({ design: view }, created ? 201 : 200)
  })

  app.delete(`${TEAM}/designs/:hash`, ...write, async (c) => {
    const hash = param(c, 'hash')
    await services(c).designs.remove(c.get('caller'), hash)
    purge(c, [`/v1/designs/${hash}`])
    return c.body(null, 204)
  })
}

function fontLicenceConfirmed(c: AppContext): boolean {
  return (
    c.req.query('fontLicence') === 'true' || c.req.header('x-certinova-font-licence') === 'true'
  )
}

// Key lookups carry the verified domains, so domain changes purge them.
async function purgeTeamKeys(c: AppContext): Promise<void> {
  const keys = await c.get('deps').stores.keys.listByTeam(c.get('caller').teamId)
  purge(
    c,
    keys.map((key) => `/v1/keys/${key.keyId}`),
  )
}
