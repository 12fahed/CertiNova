import { registrationMessage, type PublicKeyInfo, type TeamKey } from '@certinova/directory-client'
import { base64UrlEncode, deriveKeyId, verifyEd25519 } from '@certinova/record'
import { ApiError, ErrorCode, conflict, notFound } from '../errors.ts'
import { decodeBase64Url, isHex, toHex } from '../encoding.ts'
import { LIMITS } from '../limits.ts'
import type { KeyRow } from '../stores/types.ts'
import { toDay, toIso, toIsoOrNull } from '../time.ts'
import type { ServiceDeps, TeamCaller } from './context.ts'

export interface RegisterKeyInput {
  readonly publicKey: string
  readonly label: string
  readonly issuedAt: number
  readonly signature: string
}

export function teamKeyView(row: KeyRow): TeamKey {
  return {
    keyId: row.keyId,
    publicKey: row.publicKey,
    label: row.label,
    status: row.status,
    createdAt: toIso(row.createdAt),
    createdBy: row.createdBy,
    retiredAt: toIsoOrNull(row.retiredAt),
    retiredReason: row.retiredReason,
    compromisedFrom: row.compromisedFrom,
  }
}

export class KeyService {
  constructor(private readonly deps: ServiceDeps) {}

  async register(caller: TeamCaller, input: RegisterKeyInput): Promise<TeamKey> {
    const publicKey = decodeBase64Url(input.publicKey, 32)
    if (!publicKey) throw new ApiError(400, ErrorCode.InvalidBody, '"publicKey" must be 32 bytes')
    const signature = decodeBase64Url(input.signature, 64)
    if (!signature) throw new ApiError(400, ErrorCode.InvalidBody, '"signature" must be 64 bytes')

    const now = this.deps.clock()
    if (Math.abs(now - input.issuedAt) > LIMITS.proofWindowMs) {
      throw new ApiError(400, ErrorCode.ProofExpired, '"issuedAt" must be within 5 minutes')
    }
    const message = new TextEncoder().encode(
      registrationMessage(caller.teamId, input.publicKey, input.issuedAt),
    )
    if (!verifyEd25519(signature, message, publicKey)) {
      throw new ApiError(400, ErrorCode.ProofInvalid, 'proof of possession does not verify')
    }

    const row: KeyRow = {
      keyId: toHex(deriveKeyId(publicKey)),
      publicKey: base64UrlEncode(publicKey),
      teamId: caller.teamId,
      label: input.label,
      createdBy: caller.userId,
      createdAt: now,
      status: 'active',
      retiredAt: null,
      retiredReason: null,
      compromisedFrom: null,
    }
    const outcome = await this.deps.stores.keys.insert(row, LIMITS.activeKeysPerTeam)
    if (outcome === 'exists') throw conflict(ErrorCode.KeyExists, 'this key is already registered')
    if (outcome === 'limit') {
      throw conflict(
        ErrorCode.KeyLimit,
        `a team can have ${LIMITS.activeKeysPerTeam} active keys; retire one first`,
      )
    }
    this.deps.log.info('key_registered', { keyId: row.keyId })
    return teamKeyView(row)
  }

  async list(caller: TeamCaller): Promise<TeamKey[]> {
    return (await this.deps.stores.keys.listByTeam(caller.teamId)).map(teamKeyView)
  }

  /** Stops new use. Certificates already issued with the key stay valid. */
  async retire(caller: TeamCaller, keyId: string): Promise<TeamKey> {
    const key = await this.teamKey(caller, keyId)
    if (key.status === 'compromised') {
      throw conflict(ErrorCode.KeyCompromised, 'a compromised key cannot be retired')
    }
    if (key.status === 'retired') return teamKeyView(key)
    const retiredAt = this.deps.clock()
    await this.deps.stores.keys.setStatus(key.keyId, 'retired', retiredAt, null)
    this.deps.log.info('key_retired', { keyId: key.keyId })
    return teamKeyView({ ...key, status: 'retired', retiredAt })
  }

  /** Certificates issued on or after `from` (a day number) stop verifying. Only moves earlier. */
  async compromise(caller: TeamCaller, keyId: string, from: number): Promise<TeamKey> {
    const key = await this.teamKey(caller, keyId)
    const today = toDay(this.deps.clock())
    if (from > today) {
      throw new ApiError(400, ErrorCode.InvalidBody, '"from" cannot be in the future')
    }
    if (key.compromisedFrom !== null) {
      if (from > key.compromisedFrom) {
        throw conflict(ErrorCode.CompromiseLater, 'the compromise date can only move earlier')
      }
      if (from === key.compromisedFrom) return teamKeyView(key)
    }
    await this.deps.stores.keys.setStatus(key.keyId, 'compromised', key.retiredAt, from)
    this.deps.log.warn('key_compromised', { keyId: key.keyId, from })
    return teamKeyView({ ...key, status: 'compromised', compromisedFrom: from })
  }

  /** Public lookup for verifiers. Null for unknown keys. */
  async lookup(keyId: string): Promise<PublicKeyInfo | null> {
    if (!isHex(keyId, 8)) return null
    const key = await this.deps.stores.keys.get(keyId)
    if (!key) return null
    const [issuer, domains] = await Promise.all([
      this.deps.stores.issuers.get(key.teamId),
      this.deps.stores.domains.verifiedNames(key.teamId),
    ])
    return {
      keyId: key.keyId,
      publicKey: key.publicKey,
      status: key.status,
      createdOn: toDay(key.createdAt),
      retiredOn: key.retiredAt === null ? null : toDay(key.retiredAt),
      retiredReason: key.retiredReason,
      compromisedFrom: key.compromisedFrom,
      issuer: { id: key.teamId, name: issuer?.name ?? '', domains },
    }
  }

  async teamKey(caller: TeamCaller, keyId: string): Promise<KeyRow> {
    const key = isHex(keyId, 8) ? await this.deps.stores.keys.get(keyId) : null
    if (!key || key.teamId !== caller.teamId) {
      throw notFound(ErrorCode.KeyNotFound, 'no such key in this team')
    }
    return key
  }
}
