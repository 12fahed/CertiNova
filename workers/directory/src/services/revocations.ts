import type { RevocationChange } from '@certinova/directory-client'
import { signRevocationList } from '@certinova/record'
import { ErrorCode, badBody, conflict } from '../errors.ts'
import { decodeBase64Url, fromHex, isHex, toHex } from '../encoding.ts'
import { LIMITS } from '../limits.ts'
import type { RevocationReason } from '../stores/types.ts'
import type { ServiceDeps, TeamCaller } from './context.ts'
import type { KeyService } from './keys.ts'

export interface SignedRevocationList {
  readonly bytes: Uint8Array
  readonly sequence: number
}

export class RevocationService {
  constructor(
    private readonly deps: ServiceDeps,
    private readonly keys: KeyService,
  ) {}

  /** Idempotent: IDs already on the list are skipped. */
  async revoke(
    caller: TeamCaller,
    keyId: string,
    ids: readonly unknown[],
    reason: RevocationReason | null,
  ): Promise<RevocationChange> {
    const key = await this.keys.teamKey(caller, keyId)
    const hexIds = parseIds(ids)
    const existing = await this.deps.stores.revocations.count(key.keyId)
    if (existing + hexIds.length > LIMITS.revocationsPerKey) {
      throw conflict(
        ErrorCode.RevocationLimit,
        `a key can have ${LIMITS.revocationsPerKey} revocations`,
      )
    }
    const { changed, state } = await this.deps.stores.revocations.add(
      key.keyId,
      caller.teamId,
      hexIds,
      reason,
      this.deps.clock(),
    )
    this.deps.log.info('certificates_revoked', { keyId: key.keyId, changed })
    return { keyId: key.keyId, changed, sequence: state?.sequence ?? 0 }
  }

  async undo(
    caller: TeamCaller,
    keyId: string,
    ids: readonly unknown[],
  ): Promise<RevocationChange> {
    const key = await this.keys.teamKey(caller, keyId)
    const { changed, state } = await this.deps.stores.revocations.remove(
      key.keyId,
      parseIds(ids),
      this.deps.clock(),
    )
    this.deps.log.info('revocations_undone', { keyId: key.keyId, changed })
    return { keyId: key.keyId, changed, sequence: state?.sequence ?? 0 }
  }

  /** The key's list, signed by the directory key. Null for unknown keys. */
  async signedList(keyId: string): Promise<SignedRevocationList | null> {
    if (!isHex(keyId, 8)) return null
    const key = await this.deps.stores.keys.get(keyId)
    if (!key) return null
    const [state, ids] = await Promise.all([
      this.deps.stores.revocations.state(keyId),
      this.deps.stores.revocations.ids(keyId),
    ])
    const sequence = state?.sequence ?? 0
    const bytes = await signRevocationList(
      {
        keyId: fromHex(keyId)!,
        sequence,
        // Time of the last change, so the bytes for one sequence number never change.
        issuedAt: Math.floor((state?.updatedAt ?? key.createdAt) / 1000),
        ids: ids.map((id) => fromHex(id)!),
      },
      this.deps.directoryKey.signer,
    )
    return { bytes, sequence }
  }
}

/** base64url 16-byte certificate IDs to unique lower-case hex. */
function parseIds(ids: readonly unknown[]): string[] {
  const out = new Set<string>()
  for (const id of ids) {
    const bytes = typeof id === 'string' ? decodeBase64Url(id, 16) : null
    if (!bytes) throw badBody('every ID must be a base64url 16-byte certificate ID')
    out.add(toHex(bytes))
  }
  return [...out]
}
