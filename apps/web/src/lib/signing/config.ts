import { DEFAULT_VERIFY_ORIGIN } from '@/lib/generate/index.ts'

export interface SigningEnv {
  VITE_DIRECTORY_URL?: string | undefined
  VITE_VERIFY_ORIGIN?: string | undefined
}

/** The directory Worker's origin, or null: then verifiable certificates are hidden. */
export function directoryUrlFrom(env: SigningEnv): string | null {
  const url = env.VITE_DIRECTORY_URL?.trim()
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

/** The origin verify links point at. Falls back to the public verify app. */
export function verifyOriginFrom(env: SigningEnv): string {
  const value = env.VITE_VERIFY_ORIGIN?.trim()
  if (!value) return DEFAULT_VERIFY_ORIGIN
  try {
    const origin = new URL(value).origin
    return origin === 'null' ? DEFAULT_VERIFY_ORIGIN : origin
  } catch {
    return DEFAULT_VERIFY_ORIGIN
  }
}
