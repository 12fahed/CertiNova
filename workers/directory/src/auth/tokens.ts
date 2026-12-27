import { createRemoteJWKSet, customFetch, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { ApiError, ErrorCode } from '../errors.ts'
import { isUuid } from '../http/validate.ts'

export interface VerifiedUser {
  readonly userId: string
}

/** Checks a Supabase access token and returns who it belongs to. Throws ApiError. */
export interface TokenVerifier {
  verify(token: string): Promise<VerifiedUser>
}

export interface JwksVerifierOptions {
  readonly jwksUrl: string
  readonly issuer: string
  readonly fetch?: typeof fetch
}

// Supabase signs with ES256 or RS256 keys from its JWKS; EdDSA is accepted for the future.
const ALGORITHMS = ['ES256', 'RS256', 'EdDSA']

const TOKEN_ERRORS: ReadonlySet<string> = new Set([
  errors.JWTExpired.code,
  errors.JWTClaimValidationFailed.code,
  errors.JWTInvalid.code,
  errors.JWSInvalid.code,
  errors.JWSSignatureVerificationFailed.code,
  errors.JWKSNoMatchingKey.code,
  errors.JWKSMultipleMatchingKeys.code,
  errors.JOSEAlgNotAllowed.code,
  errors.JOSENotSupported.code,
])

// One key set per URL and isolate, so keys are fetched once and reused across requests.
const shared = new Map<string, JWTVerifyGetKey>()

function remoteKeySet(url: string, fetchImpl?: typeof fetch): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(url), {
    cacheMaxAge: 10 * 60_000,
    cooldownDuration: 30_000,
    timeoutDuration: 5_000,
    ...(fetchImpl ? { [customFetch]: fetchImpl } : {}),
  })
}

export class JwksTokenVerifier implements TokenVerifier {
  readonly #keys: JWTVerifyGetKey
  readonly #issuer: string

  constructor(options: JwksVerifierOptions & { keys?: JWTVerifyGetKey }) {
    this.#issuer = options.issuer
    this.#keys = options.keys ?? remoteKeySet(options.jwksUrl, options.fetch)
  }

  /** A verifier that shares its key cache with every other one for the same URL. */
  static shared(options: JwksVerifierOptions): JwksTokenVerifier {
    let keys = shared.get(options.jwksUrl)
    if (!keys) {
      keys = remoteKeySet(options.jwksUrl, options.fetch)
      shared.set(options.jwksUrl, keys)
    }
    return new JwksTokenVerifier({ ...options, keys })
  }

  async verify(token: string): Promise<VerifiedUser> {
    let payload
    try {
      ;({ payload } = await jwtVerify(token, this.#keys, {
        issuer: this.#issuer,
        audience: 'authenticated',
        algorithms: ALGORITHMS,
        requiredClaims: ['exp', 'sub'],
      }))
    } catch (error) {
      if (error instanceof errors.JOSEError && TOKEN_ERRORS.has(error.code)) {
        throw new ApiError(401, ErrorCode.InvalidToken, 'access token is invalid or expired')
      }
      throw new ApiError(503, ErrorCode.AuthUnavailable, 'cannot load the auth signing keys')
    }
    if (typeof payload.sub !== 'string' || !isUuid(payload.sub)) {
      throw new ApiError(401, ErrorCode.InvalidToken, 'access token has no user')
    }
    if (payload['is_anonymous'] === true) {
      throw new ApiError(401, ErrorCode.InvalidToken, 'anonymous accounts cannot use the directory')
    }
    return { userId: payload.sub }
  }
}
