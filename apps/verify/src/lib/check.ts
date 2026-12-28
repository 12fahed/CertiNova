import {
  DirectoryError,
  type DirectoryClient,
  type PublicKeyInfo,
} from '@certinova/directory-client'
import {
  base64UrlDecode,
  decodeRecord,
  parseVerifyUrl,
  verifyRevocationList,
  verifySignedRecord,
  type CertificateRecord,
} from '@certinova/record'
import { toHex } from './hex.ts'
import type { SequenceStore } from './revocation-sequences.ts'
import {
  resolveVerdict,
  type LookupFact,
  type ParseFact,
  type RevocationFact,
  type SignatureFact,
  type UnreachableReason,
  type Verdict,
} from './verdict.ts'

export type PublicDirectory = Pick<DirectoryClient, 'lookupKey' | 'revocationList'>

export interface CheckDeps {
  /** Null when the page has no directory URL. */
  readonly directory: PublicDirectory | null
  /** Pinned directory keys for revocation lists. Empty: revocations are not checked. */
  readonly directoryKeys: readonly Uint8Array[]
  readonly today: number
  /** The highest list sequence accepted per key. Without it, replayed lists are not caught. */
  readonly sequences?: SequenceStore
}

export interface CheckResult {
  readonly verdict: Verdict
  /** The decoded record, when the link could be read. Trust it only as far as the verdict. */
  readonly record: CertificateRecord | null
  /** Lower-case hex of the record's key ID. */
  readonly keyId: string | null
  /** The directory's entry for the key, when it knows it. */
  readonly key: PublicKeyInfo | null
}

/**
 * Checks a verify link: reads the record, asks the directory for the key and the signed
 * revocation list, verifies both and resolves one verdict. Never throws.
 * The fragment is never sent anywhere: requests carry only the key ID.
 */
export async function checkCertificate(link: string, deps: CheckDeps): Promise<CheckResult> {
  const payload = parseVerifyUrl(link)
  const decoded = payload.ok ? decodeRecord(payload.value.cbor) : payload
  const parse: ParseFact = decoded.ok
    ? { ok: true, record: decoded.value }
    : { ok: false, code: decoded.code }
  const record = parse.ok ? parse.record : null
  const keyId = record && toHex(record.keyId)

  let lookup: LookupFact = { kind: 'skipped' }
  let signature: SignatureFact | null = null
  let revocations: RevocationFact = { kind: 'skipped' }
  if (payload.ok && record && keyId && !record.sample) {
    if (!deps.directory) {
      lookup = { kind: 'unreachable', reason: 'not_configured' }
    } else {
      const [found, list] = await Promise.all([
        lookUp(deps.directory, keyId),
        readRevocations(deps, keyId, record),
      ])
      lookup = found
      revocations = list
      if (found.kind === 'found') {
        const verified = verifySignedRecord(
          payload.value.cbor,
          payload.value.signature,
          publicKeyOf(found.key),
        )
        signature = verified.ok ? { ok: true } : { ok: false, code: verified.code }
      }
    }
  }

  const verdict = resolveVerdict({ parse, lookup, signature, revocations, today: deps.today })
  const key = lookup.kind === 'found' ? lookup.key : null
  return { verdict, record, keyId, key }
}

async function lookUp(directory: PublicDirectory, keyId: string): Promise<LookupFact> {
  try {
    const key = await directory.lookupKey(keyId)
    return key ? { kind: 'found', key } : { kind: 'unknown' }
  } catch (error) {
    return { kind: 'unreachable', reason: unreachableReason(error) }
  }
}

async function readRevocations(
  deps: CheckDeps,
  keyId: string,
  record: CertificateRecord,
): Promise<RevocationFact> {
  if (deps.directoryKeys.length === 0 || !deps.directory) {
    return { kind: 'unavailable', reason: 'not_configured' }
  }
  let envelope: Uint8Array | null
  try {
    envelope = await deps.directory.revocationList(keyId)
  } catch {
    return { kind: 'unavailable', reason: 'unreachable' }
  }
  // No list means the directory does not know the key; the lookup decides the verdict.
  if (!envelope) return { kind: 'unavailable', reason: 'unreachable' }
  const list = verifyRevocationList(envelope, deps.directoryKeys, { keyId: record.keyId })
  if (!list.ok) return { kind: 'unavailable', reason: 'invalid' }
  // Older than a list already accepted: a replay could hide a revocation.
  const highest = deps.sequences?.highest(keyId) ?? null
  if (highest !== null && list.value.sequence < highest) {
    return { kind: 'unavailable', reason: 'stale' }
  }
  deps.sequences?.remember(keyId, list.value.sequence)
  return { kind: 'checked', revoked: list.value.has(record.id) }
}

function publicKeyOf(key: PublicKeyInfo): Uint8Array {
  try {
    return base64UrlDecode(key.publicKey)
  } catch {
    // An unreadable key fails the signature check with public_key_invalid.
    return new Uint8Array(0)
  }
}

export function unreachableReason(error: unknown): UnreachableReason {
  if (!(error instanceof DirectoryError) || error.status === 0) return 'offline'
  if (error.status === 429) return 'busy'
  return 'directory'
}
