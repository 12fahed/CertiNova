import type { Hono } from 'hono'
import { badBody, errorBody, ErrorCode } from '../errors.ts'
import type { AppEnv } from '../env.ts'
import { CachePolicy } from '../http/cache.ts'
import { limitByIp } from '../http/middleware.ts'
import { cachedGet, etagFor } from '../http/public-response.ts'
import { isUuid, onlyKeys, optionalString, readJsonObject, requireEnum } from '../http/validate.ts'
import { LIMITS } from '../limits.ts'
import { createServices } from '../services/index.ts'
import type { ReportTarget } from '../services/reports.ts'
import { REPORT_REASONS } from '../stores/types.ts'

const notFoundJson = (code: ErrorCode, message: string): Response =>
  Response.json(errorBody(code, message), {
    status: 404,
    headers: { 'cache-control': CachePolicy.notFound },
  })

/** Unauthenticated routes. Reads are public and cache-friendly. */
export function publicRoutes(app: Hono<AppEnv>): void {
  const reads = limitByIp((limits) => limits.publicReads)

  app.get('/v1/directory-key', reads, async (c) => {
    const key = c.get('deps').directoryKey
    const body = JSON.stringify({
      algorithm: 'Ed25519',
      keyId: key.keyId,
      publicKey: key.publicKey,
    })
    return new Response(body, {
      headers: {
        'content-type': 'application/json',
        'cache-control': CachePolicy.directoryKey,
        etag: await etagFor(body),
      },
    })
  })

  app.get('/v1/keys/:keyId', reads, (c) =>
    cachedGet(c, async () => {
      const view = await createServices(c.get('deps')).keys.lookup(c.req.param('keyId'))
      if (!view) return notFoundJson(ErrorCode.KeyNotFound, 'no such key')
      const body = JSON.stringify({ key: view })
      return new Response(body, {
        headers: {
          'content-type': 'application/json',
          'cache-control': CachePolicy.key,
          etag: await etagFor(body),
        },
      })
    }),
  )

  app.get('/v1/keys/:keyId/revocations', reads, (c) =>
    cachedGet(c, async () => {
      const keyId = c.req.param('keyId')
      const list = await createServices(c.get('deps')).revocations.signedList(keyId)
      if (!list) return notFoundJson(ErrorCode.KeyNotFound, 'no such key')
      return new Response(list.bytes, {
        headers: {
          'content-type': 'application/cbor',
          'cache-control': CachePolicy.revocations,
          etag: `"${keyId}.${list.sequence}"`,
          'x-revocation-sequence': String(list.sequence),
        },
      })
    }),
  )

  app.get('/v1/designs/:hash', reads, (c) =>
    cachedGet(c, async () => {
      const hash = c.req.param('hash')
      const bytes = await createServices(c.get('deps')).designs.read(hash)
      if (!bytes) return notFoundJson(ErrorCode.DesignNotFound, 'no such design')
      return new Response(bytes, {
        headers: {
          'content-type': 'application/octet-stream',
          'cache-control': CachePolicy.design,
          etag: `"${hash}"`,
          'x-content-type-options': 'nosniff',
          'content-disposition': 'attachment',
        },
      })
    }),
  )

  app.post(
    '/v1/reports',
    limitByIp((limits) => limits.reports),
    async (c) => {
      const body = await readJsonObject(c.req.raw, 16 * 1024)
      onlyKeys(body, ['keyId', 'teamId', 'reason', 'message'])
      const keyId = optionalString(body, 'keyId')
      const teamId = optionalString(body, 'teamId')?.toLowerCase()
      if ((keyId === undefined) === (teamId === undefined)) {
        throw badBody('send exactly one of "keyId" and "teamId"')
      }
      if (teamId !== undefined && !isUuid(teamId)) throw badBody('"teamId" must be a UUID')
      const target: ReportTarget = keyId !== undefined ? { keyId } : { teamId: teamId! }
      const message = optionalString(body, 'message')?.trim() || null
      if (message !== null && message.length > LIMITS.reportMessageLength) {
        throw badBody(`"message" can be at most ${LIMITS.reportMessageLength} characters`)
      }
      const report = await createServices(c.get('deps')).reports.create(c.get('ipHash'), {
        target,
        reason: requireEnum(body, 'reason', REPORT_REASONS),
        message,
      })
      return c.json({ report }, 201)
    },
  )
}
