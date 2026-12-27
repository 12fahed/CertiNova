import { computed, type ComputedRef, type Ref } from 'vue'
import { verifiableGate, type VerifiableGate } from '@/lib/signing/gate.ts'
import { useIssuerKey, type IssuerKey } from '../issue/useIssuerKey.ts'
import { useWorkspaceAccess } from '../teams/useTeamWorkspace.ts'
import { useCapabilities } from '../useCapabilities.ts'
import { useTeamSigning, type TeamSigning } from './team-signing.ts'

export interface Verifiable {
  readonly gate: ComputedRef<VerifiableGate>
  readonly issuer: Readonly<Ref<IssuerKey | null>>
  /** Null outside a session (tests that mount one page). */
  readonly signing: TeamSigning | null
}

/**
 * Whether this person may issue verifiable certificates here. The session's team signing
 * decides; without one (a page mounted alone) the provided issuer key stands for the device key.
 */
export function useVerifiable(): Verifiable {
  const signing = useTeamSigning()
  const issuer = useIssuerKey()
  if (signing) return { gate: signing.gate, issuer, signing }
  const capabilities = useCapabilities()
  const access = useWorkspaceAccess()
  const gate = computed(() =>
    verifiableGate({
      capabilities: capabilities.value,
      directory: true,
      access: access.value,
      keyState: issuer.value ? 'active' : 'none',
    }),
  )
  return { gate, issuer, signing: null }
}
