const ASSET_HASH = /^[0-9a-f]{64}$/
const BUNDLED_FAMILY = /^bundled:[a-z0-9]+(-[a-z0-9]+)*$/
const ASSET_FAMILY = /^asset:[0-9a-f]{64}$/

/** Lower-case hex SHA-256, the key of `asset_blobs`. */
export function isAssetHash(value: unknown): value is string {
  return typeof value === 'string' && ASSET_HASH.test(value)
}

export function isFontFamily(value: unknown): value is string {
  return typeof value === 'string' && (BUNDLED_FAMILY.test(value) || ASSET_FAMILY.test(value))
}

export type FontFamilyRef = { kind: 'bundled'; id: string } | { kind: 'asset'; sha256: string }

export function parseFontFamily(family: string): FontFamilyRef {
  const separator = family.indexOf(':')
  const value = family.slice(separator + 1)
  return family.startsWith('asset:')
    ? { kind: 'asset', sha256: value }
    : { kind: 'bundled', id: value }
}
