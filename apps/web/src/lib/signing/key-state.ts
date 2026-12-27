import type { TeamKey } from '@certinova/directory-client'
import type { DeviceKey } from './device-key-store.ts'

/**
 * This device's signing key in the open team:
 * - `unsupported`: the browser has no Ed25519 in Web Crypto.
 * - `none`: no key on this device (new device, or the browser data was cleared).
 * - `unregistered`: a key is here but the directory does not know it yet.
 * - `active`, `retired`, `compromised`: the directory's status of this device's key.
 * - `loading`, `unknown`: not known yet, or the directory could not be reached.
 */
export type DeviceKeyState =
  | { readonly status: 'loading' | 'unsupported' | 'none' }
  | { readonly status: 'unknown'; readonly local: DeviceKey }
  | { readonly status: 'unregistered'; readonly local: DeviceKey }
  | {
      readonly status: 'active' | 'retired' | 'compromised'
      readonly local: DeviceKey
      readonly remote: TeamKey
    }

export type DeviceKeyStatus = DeviceKeyState['status']

export interface KeyStateInput {
  /** Null while the check runs. */
  readonly supported: boolean | null
  /** Undefined while it loads, null when there is none. */
  readonly local: DeviceKey | null | undefined
  /** The team's keys from the directory; `loading` or `error` when there is no list. */
  readonly remote: readonly TeamKey[] | 'loading' | 'error'
}

export function resolveKeyState(input: KeyStateInput): DeviceKeyState {
  if (input.supported === false) return { status: 'unsupported' }
  if (input.supported === null || input.local === undefined) return { status: 'loading' }
  const local = input.local
  if (local === null) return { status: 'none' }
  if (input.remote === 'loading') return { status: 'loading' }
  if (input.remote === 'error') return { status: 'unknown', local }
  const remote = input.remote.find((key) => key.keyId === local.keyId)
  if (!remote) return { status: 'unregistered', local }
  return { status: remote.status, local, remote }
}
