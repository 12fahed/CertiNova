let cached: Promise<boolean> | null = null

/** True when Web Crypto makes non-extractable Ed25519 keys. Checked once per page. */
export function ed25519Supported(subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle) {
  if (subtle !== globalThis.crypto?.subtle) return probe(subtle)
  cached ??= probe(subtle)
  return cached
}

async function probe(subtle: SubtleCrypto | undefined): Promise<boolean> {
  if (!subtle) return false
  try {
    const pair = (await subtle.generateKey({ name: 'Ed25519' }, false, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
    return pair.privateKey.extractable === false
  } catch {
    return false
  }
}
