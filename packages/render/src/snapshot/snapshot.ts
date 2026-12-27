import { decodeCbor, encodeCbor, type CborValue } from '@certinova/record'
import { parseDesign } from '../design/parse.ts'
import { isAssetHash } from '../design/refs.ts'
import type { DesignDocument } from '../design/types.ts'
import { RenderError, RenderErrorCode, attemptAsync, type Result } from '../errors.ts'
import { canonicalJson } from './canonical-json.ts'
import { snapshotAssetKeys } from './keys.ts'

/** ASCII "CNSNAP", then one version byte, then one deterministic CBOR map. */
export const SNAPSHOT_MAGIC = 'CNSNAP'
export const SNAPSHOT_VERSION = 1

const MAGIC = new TextEncoder().encode(SNAPSHOT_MAGIC)
const HEADER_LENGTH = MAGIC.length + 1
const MIME = /^[a-z]+\/[a-z0-9.+-]{1,100}$/

export interface SnapshotAsset {
  readonly bytes: Uint8Array
  readonly mime: string
}

export interface DesignSnapshot {
  readonly design: DesignDocument
  /** Templates, images and uploaded fonts by SHA-256 (hex). */
  readonly assets: ReadonlyMap<string, SnapshotAsset>
}

export type SnapshotAssetReader = (sha256: string) => Promise<SnapshotAsset | undefined>

/**
 * The bytes a team publishes so the verify page can redraw the certificate. The same design and
 * assets always give the same bytes, so the same `d` hash.
 */
export async function buildSnapshot(
  design: DesignDocument,
  read: SnapshotAssetReader,
): Promise<Uint8Array> {
  const parsed = parseDesign(design)
  if (!parsed.ok) throw new RenderError(parsed.code, parsed.message, parsed.path)
  const keys = snapshotAssetKeys(parsed.value)
  const assets = new Map<string, CborValue>()
  for (const key of [...keys.fonts, ...keys.images]) {
    const asset = await read(key)
    if (!asset) throw new RenderError(RenderErrorCode.AssetMissing, `asset ${key} is missing`)
    if (!MIME.test(asset.mime)) {
      throw new RenderError(RenderErrorCode.SnapshotInvalid, `asset ${key} has a bad type`)
    }
    if ((await sha256Hex(asset.bytes)) !== key) {
      throw new RenderError(RenderErrorCode.SnapshotAssetMismatch, `asset ${key} has other bytes`)
    }
    assets.set(
      key,
      new Map<string, CborValue>([
        ['b', asset.bytes],
        ['m', asset.mime],
      ]),
    )
  }
  const body = encodeCbor(
    new Map<string, CborValue>([
      ['a', assets],
      ['d', new TextEncoder().encode(canonicalJson(parsed.value))],
    ]),
  )
  const out = new Uint8Array(HEADER_LENGTH + body.length)
  out.set(MAGIC)
  out[MAGIC.length] = SNAPSHOT_VERSION
  out.set(body, HEADER_LENGTH)
  return out
}

/** Reads and checks a snapshot: header, canonical encoding, design, and every asset's hash. */
export function readSnapshot(bytes: Uint8Array): Promise<Result<DesignSnapshot>> {
  return attemptAsync(() => decodeSnapshot(bytes))
}

async function decodeSnapshot(bytes: Uint8Array): Promise<DesignSnapshot> {
  if (bytes.length < HEADER_LENGTH || MAGIC.some((byte, i) => bytes[i] !== byte)) {
    throw invalid('not a CertiNova design snapshot')
  }
  const version = bytes[MAGIC.length]
  if (version !== SNAPSHOT_VERSION) {
    throw new RenderError(
      RenderErrorCode.SnapshotUnsupportedVersion,
      `unsupported snapshot version ${version}`,
    )
  }
  let body: CborValue
  try {
    body = decodeCbor(bytes.subarray(HEADER_LENGTH), { maxDepth: 3 })
  } catch (error) {
    throw invalid(error instanceof Error ? error.message : 'bad CBOR')
  }
  if (!(body instanceof Map) || body.size !== 2) throw invalid('expected the keys a and d')
  const documentBytes = body.get('d')
  const assetMap = body.get('a')
  if (!(documentBytes instanceof Uint8Array) || !(assetMap instanceof Map)) {
    throw invalid('expected the keys a and d')
  }

  let text: string
  let json: unknown
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(documentBytes)
    json = JSON.parse(text)
  } catch {
    throw invalid('the design is not JSON')
  }
  if (canonicalJson(json) !== text) throw invalid('the design is not canonical JSON')
  const parsed = parseDesign(json)
  if (!parsed.ok) throw new RenderError(parsed.code, parsed.message, parsed.path)

  const keys = snapshotAssetKeys(parsed.value)
  const wanted = new Set([...keys.fonts, ...keys.images])
  const assets = new Map<string, SnapshotAsset>()
  for (const [key, entry] of assetMap) {
    if (!isAssetHash(key) || !wanted.has(key)) throw invalid(`unexpected asset ${key}`)
    if (!(entry instanceof Map) || entry.size !== 2) throw invalid(`asset ${key} is malformed`)
    const data = entry.get('b')
    const mime = entry.get('m')
    if (!(data instanceof Uint8Array) || typeof mime !== 'string' || !MIME.test(mime)) {
      throw invalid(`asset ${key} is malformed`)
    }
    if ((await sha256Hex(data)) !== key) {
      throw new RenderError(RenderErrorCode.SnapshotAssetMismatch, `asset ${key} has other bytes`)
    }
    assets.set(key, { bytes: data, mime })
  }
  for (const key of wanted) {
    if (!assets.has(key)) throw new RenderError(RenderErrorCode.AssetMissing, `asset ${key}`)
  }
  return { design: parsed.value, assets }
}

function invalid(message: string): RenderError {
  return new RenderError(RenderErrorCode.SnapshotInvalid, message)
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
