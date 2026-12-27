import { PUBLIC_KEY_LENGTH, base64UrlDecode } from '@certinova/record'

export interface VerifyEnv {
  readonly VITE_DIRECTORY_URL?: string | undefined
  readonly VITE_DIRECTORY_KEY?: string | undefined
}

export interface VerifyConfig {
  /** The directory Worker's origin, or null when the page is not set up. */
  readonly directoryUrl: string | null
  /** Pinned keys that sign revocation lists. Empty: revocations cannot be checked. */
  readonly directoryKeys: readonly Uint8Array[]
}

export function configFrom(env: VerifyEnv): VerifyConfig {
  return { directoryUrl: directoryUrlFrom(env.VITE_DIRECTORY_URL), directoryKeys: keysFrom(env) }
}

function directoryUrlFrom(value: string | undefined): string | null {
  const url = value?.trim()
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

// Comma-separated, so a new directory key can be pinned next to the old one during a rotation.
function keysFrom(env: VerifyEnv): Uint8Array[] {
  const keys: Uint8Array[] = []
  for (const part of (env.VITE_DIRECTORY_KEY ?? '').split(',')) {
    const text = part.trim()
    if (!text) continue
    try {
      const key = base64UrlDecode(text)
      if (key.length === PUBLIC_KEY_LENGTH) keys.push(key)
    } catch {
      // A malformed key is ignored; with none left, the page says revocations can't be checked.
    }
  }
  return keys
}
