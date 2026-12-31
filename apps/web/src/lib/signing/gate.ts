import type { Capabilities } from '@/lib/capabilities.ts'
import type { WorkspaceAccess } from '@/lib/teams/access.ts'
import type { DeviceKeyStatus } from './key-state.ts'

/** Why verifiable certificates are off. The Issue screen explains each. */
export type VerifiableBlock =
  | 'desktop'
  | 'no-accounts'
  | 'no-directory'
  | 'signed-out'
  | 'personal'
  | 'role'
  | 'offline'
  | 'unsupported'
  | 'loading'
  | 'unknown'
  | 'no-key'
  | 'unregistered'
  | 'retired'
  | 'compromised'

export type VerifiableGate =
  { readonly ok: true } | { readonly ok: false; readonly block: VerifiableBlock }

export interface VerifiableGateInput {
  readonly capabilities: Pick<Capabilities, 'signIn' | 'signedIn' | 'verifiableCertificates'> &
    Partial<Pick<Capabilities, 'platform'>>
  /** The directory URL is set. */
  readonly directory: boolean
  readonly access: Pick<WorkspaceAccess, 'kind' | 'role' | 'offline'>
  readonly keyState: DeviceKeyStatus
}

const KEY_BLOCKS: Partial<Record<DeviceKeyStatus, VerifiableBlock>> = {
  loading: 'loading',
  unknown: 'unknown',
  unsupported: 'unsupported',
  none: 'no-key',
  unregistered: 'unregistered',
  retired: 'retired',
  compromised: 'compromised',
}

/**
 * Verifiable issuing needs accounts and the directory, a signed-in owner or admin in a team
 * workspace (the team of one included), online, and an active registered key on this device.
 */
export function verifiableGate(input: VerifiableGateInput): VerifiableGate {
  const block = blockOf(input)
  return block ? { ok: false, block } : { ok: true }
}

function blockOf({ capabilities, directory, access, keyState }: VerifiableGateInput) {
  // ADR 018: the desktop app makes plain certificates only.
  if (capabilities.platform === 'desktop') return 'desktop'
  if (!capabilities.signIn) return 'no-accounts'
  if (!directory) return 'no-directory'
  if (!capabilities.signedIn) return 'signed-out'
  if (access.kind !== 'team') return 'personal'
  if (access.role !== 'owner' && access.role !== 'admin') return 'role'
  if (access.offline) return 'offline'
  if (!capabilities.verifiableCertificates) return 'no-directory'
  return KEY_BLOCKS[keyState] ?? null
}
