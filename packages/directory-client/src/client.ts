import { base64UrlEncode, type Signer } from '@certinova/record'
import {
  LIMITS,
  registrationMessage,
  type DirectoryKeyInfo,
  type ErrorBody,
  type PublicKeyInfo,
  type PublishedDesign,
  type ReportReason,
  type RevocationChange,
  type RevocationReason,
  type TeamDomain,
  type TeamKey,
} from './contract.ts'

export interface DirectoryClientOptions {
  /** The Worker's origin, e.g. `https://directory.certinova.example`. */
  readonly baseUrl: string
  /** The Supabase access token of the signed-in user, or null when signed out. */
  readonly getAccessToken?: () => Promise<string | null>
  readonly fetch?: typeof fetch
  /** Unix ms; tests pin it. */
  readonly now?: () => number
}

/** A failed call. `code` is a stable code from the contract, or `network_error`. */
export class DirectoryError extends Error {
  override readonly name = 'DirectoryError'
  readonly status: number
  readonly code: string
  /** Seconds, from Retry-After on 429 answers. */
  readonly retryAfter: number | null

  constructor(status: number, code: string, message: string, retryAfter: number | null = null) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

export type ReportInput = (
  | { readonly keyId: string; readonly teamId?: never }
  | { readonly teamId: string; readonly keyId?: never }
) & { readonly reason: ReportReason; readonly message?: string }

/** A 16-byte certificate ID as bytes or as base64url. */
export type CertificateId = Uint8Array | string

export interface TeamApi {
  readonly keys: {
    list(): Promise<TeamKey[]>
    /** Registers the signer's public key. The private key never leaves the signer. */
    register(signer: Signer, label: string): Promise<TeamKey>
    retire(keyId: string): Promise<TeamKey>
    compromise(keyId: string, fromDay: number): Promise<TeamKey>
  }
  readonly domains: {
    list(): Promise<TeamDomain[]>
    add(domain: string): Promise<TeamDomain>
    check(domain: string): Promise<TeamDomain>
    remove(domain: string): Promise<void>
  }
  readonly revocations: {
    /** Sends in batches of 5,000. The result sums `changed` and keeps the last `sequence`. */
    revoke(
      keyId: string,
      ids: readonly CertificateId[],
      reason?: RevocationReason,
    ): Promise<RevocationChange>
    undo(keyId: string, ids: readonly CertificateId[]): Promise<RevocationChange>
  }
  readonly designs: {
    list(): Promise<PublishedDesign[]>
    /** `fontLicence` must be true: the user confirmed the fonts may be shared. */
    publish(snapshot: Uint8Array, options: { fontLicence: true }): Promise<PublishedDesign>
    remove(hash: string): Promise<void>
  }
}

export interface DirectoryClient {
  directoryKey(): Promise<DirectoryKeyInfo>
  /** Null when the directory does not know the key. Revalidates, so status changes show. */
  lookupKey(keyId: string): Promise<PublicKeyInfo | null>
  /**
   * The signed list as served. Check it with `verifyRevocationList` from the record package.
   * Revalidates with the server, so a revocation shows at once.
   */
  revocationList(keyId: string): Promise<Uint8Array | null>
  design(hash: string): Promise<Uint8Array | null>
  report(input: ReportInput): Promise<{ id: string }>
  team(teamId: string): TeamApi
}

interface CallOptions {
  readonly method?: string
  readonly json?: unknown
  readonly bytes?: Uint8Array
  readonly auth?: boolean
  readonly nullOn404?: boolean
  /** Revalidate with the server instead of trusting the browser's HTTP cache. */
  readonly fresh?: boolean
}

export function createDirectoryClient(options: DirectoryClientOptions): DirectoryClient {
  const base = options.baseUrl.replace(/\/+$/, '')
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init))
  const now = options.now ?? Date.now

  async function send(path: string, call: CallOptions = {}): Promise<Response | null> {
    const headers = new Headers()
    if (call.auth) {
      const token = await options.getAccessToken?.()
      if (!token) throw new DirectoryError(401, 'missing_token', 'sign in first')
      headers.set('authorization', `Bearer ${token}`)
    }
    let body: BodyInit | undefined
    if (call.json !== undefined) {
      headers.set('content-type', 'application/json')
      body = JSON.stringify(call.json)
    } else if (call.bytes) {
      headers.set('content-type', 'application/octet-stream')
      body = new Uint8Array(call.bytes)
    }
    let response: Response
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: call.method ?? 'GET',
        headers,
        ...(body === undefined ? {} : { body }),
        ...(call.fresh ? { cache: 'no-cache' as const } : {}),
      })
    } catch {
      throw new DirectoryError(0, 'network_error', 'the directory is unreachable', null)
    }
    if (response.status === 404 && call.nullOn404) return null
    if (!response.ok) throw await toError(response)
    return response
  }

  async function json<T>(path: string, call: CallOptions = {}): Promise<T> {
    return (await (await send(path, call))!.json()) as T
  }

  async function bytesOrNull(path: string, fresh = false): Promise<Uint8Array | null> {
    const response = await send(path, { nullOn404: true, fresh })
    return response && new Uint8Array(await response.arrayBuffer())
  }

  function team(rawTeamId: string): TeamApi {
    const teamId = rawTeamId.toLowerCase()
    const root = `/v1/teams/${encodeURIComponent(teamId)}`
    const write = (path: string, payload?: unknown) =>
      json<Record<string, unknown>>(`${root}${path}`, {
        method: 'POST',
        auth: true,
        ...(payload === undefined ? {} : { json: payload }),
      })

    async function batches(path: string, keyId: string, ids: readonly CertificateId[], extra = {}) {
      const all = ids.map((id) => (typeof id === 'string' ? id : base64UrlEncode(id)))
      let result: RevocationChange = { keyId, changed: 0, sequence: 0 }
      for (let start = 0; start < all.length; start += LIMITS.revocationsPerCall) {
        const ids = all.slice(start, start + LIMITS.revocationsPerCall)
        const next = (await write(path, { keyId, ids, ...extra })) as unknown as RevocationChange
        result = { ...next, changed: result.changed + next.changed }
      }
      return result
    }

    return {
      keys: {
        list: async () => (await json<{ keys: TeamKey[] }>(`${root}/keys`, { auth: true })).keys,
        async register(signer, label) {
          const publicKey = base64UrlEncode(signer.publicKey)
          const issuedAt = now()
          const message = new TextEncoder().encode(registrationMessage(teamId, publicKey, issuedAt))
          const signature = base64UrlEncode(await signer.sign(message))
          const body = await write('/keys', { publicKey, label, issuedAt, signature })
          return body['key'] as TeamKey
        },
        retire: async (keyId) =>
          (await write(`/keys/${encodeURIComponent(keyId)}/retire`))['key'] as TeamKey,
        compromise: async (keyId, from) =>
          (await write(`/keys/${encodeURIComponent(keyId)}/compromise`, { from }))[
            'key'
          ] as TeamKey,
      },
      domains: {
        list: async () =>
          (await json<{ domains: TeamDomain[] }>(`${root}/domains`, { auth: true })).domains,
        add: async (domain) => (await write('/domains', { domain }))['domain'] as TeamDomain,
        check: async (domain) =>
          (await write(`/domains/${encodeURIComponent(domain)}/check`))['domain'] as TeamDomain,
        async remove(domain) {
          await send(`${root}/domains/${encodeURIComponent(domain)}`, {
            method: 'DELETE',
            auth: true,
          })
        },
      },
      revocations: {
        revoke: (keyId, ids, reason) =>
          batches('/revocations', keyId, ids, reason ? { reason } : {}),
        undo: (keyId, ids) => batches('/revocations/undo', keyId, ids),
      },
      designs: {
        list: async () =>
          (await json<{ designs: PublishedDesign[] }>(`${root}/designs`, { auth: true })).designs,
        async publish(snapshot, { fontLicence }) {
          const query = fontLicence ? '?fontLicence=true' : ''
          const body = await json<{ design: PublishedDesign }>(`${root}/designs${query}`, {
            method: 'POST',
            auth: true,
            bytes: snapshot,
          })
          return body.design
        },
        async remove(hash) {
          await send(`${root}/designs/${encodeURIComponent(hash)}`, {
            method: 'DELETE',
            auth: true,
          })
        },
      },
    }
  }

  return {
    directoryKey: () => json<DirectoryKeyInfo>('/v1/directory-key'),
    async lookupKey(keyId) {
      const response = await send(`/v1/keys/${encodeURIComponent(keyId)}`, {
        nullOn404: true,
        fresh: true,
      })
      return response && ((await response.json()) as { key: PublicKeyInfo }).key
    },
    revocationList: (keyId) =>
      bytesOrNull(`/v1/keys/${encodeURIComponent(keyId)}/revocations`, true),
    design: (hash) => bytesOrNull(`/v1/designs/${encodeURIComponent(hash)}`),
    async report(input) {
      const body = await json<{ report: { id: string } }>('/v1/reports', {
        method: 'POST',
        json: input,
      })
      return body.report
    },
    team,
  }
}

async function toError(response: Response): Promise<DirectoryError> {
  const retry = Number(response.headers.get('retry-after'))
  const retryAfter = Number.isFinite(retry) && retry > 0 ? retry : null
  const body = (await response.json().catch(() => null)) as Partial<ErrorBody> | null
  const code = body?.error?.code ?? 'http_error'
  const message = body?.error?.message ?? `the directory answered ${response.status}`
  return new DirectoryError(response.status, code, message, retryAfter)
}
