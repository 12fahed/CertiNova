import type { MiddlewareHandler } from 'hono'
import { ApiError, ErrorCode } from '../errors.ts'
import type { AppEnv } from '../env.ts'
import type { RateLimiter, RateLimiters } from '../limits/rate-limiter.ts'
import { parseTeamId } from './validate.ts'

const BEARER = /^Bearer\s+(\S+)$/i

/**
 * Checks the Supabase access token, then the caller's role in the team through PostgREST with
 * the caller's own token. Copies the team name into the directory on every call.
 */
export const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const deps = c.get('deps')
  const token = BEARER.exec(c.req.header('authorization') ?? '')?.[1]
  if (!token) {
    throw new ApiError(401, ErrorCode.MissingToken, 'sign in first', {
      'www-authenticate': 'Bearer',
    })
  }
  const teamId = parseTeamId(c.req.param('teamId'))
  const { userId } = await deps.tokens.verify(token)
  const membership = await deps.teams.membership({ accessToken: token, userId, teamId })
  if (!membership) throw new ApiError(403, ErrorCode.NotMember, 'you are not in this team')
  await deps.stores.issuers.upsert(teamId, membership.teamName, deps.clock())
  c.set('caller', { teamId, userId, role: membership.role, teamName: membership.teamName })
  await next()
}

/** Owners and admins only: the roles that issue (ADR 016). */
export const requireIssuer: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { role } = c.get('caller')
  if (role !== 'owner' && role !== 'admin') {
    throw new ApiError(403, ErrorCode.Forbidden, 'only owners and admins can do this')
  }
  await next()
}

export const limitWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  const deps = c.get('deps')
  await enforce(deps.limits.writes, `user:${c.get('caller').userId}`)
  await next()
}

/** Per-IP limit. The IP is hashed with the day's salt and never stored or logged. */
export function limitByIp(pick: (limits: RateLimiters) => RateLimiter): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const deps = c.get('deps')
    const ip = c.req.header('cf-connecting-ip') ?? 'unknown'
    const ipHash = await deps.ipHasher.hash(ip, deps.clock())
    c.set('ipHash', ipHash)
    await enforce(pick(deps.limits), `ip:${ipHash}`)
    await next()
  }
}

export async function enforce(limiter: RateLimiter, key: string): Promise<void> {
  if (!(await limiter.allow(key))) {
    throw new ApiError(429, ErrorCode.RateLimited, 'too many requests; slow down', {
      'retry-after': '60',
    })
  }
}
