import {
  computed,
  inject,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import { LIMITS, type TeamApi, type TeamDomain, type TeamKey } from '@certinova/directory-client'
import type { Capabilities } from '@/lib/capabilities.ts'
import type { DeviceKey } from '@/lib/signing/device-key-store.ts'
import { verifiableGate, type VerifiableGate } from '@/lib/signing/gate.ts'
import { resolveKeyState, type DeviceKeyState } from '@/lib/signing/key-state.ts'
import { deviceSigner } from '@/lib/signing/signer.ts'
import type { IssuerKey } from '../issue/useIssuerKey.ts'
import type { TeamWorkspace } from '../teams/useTeamWorkspace.ts'
import type { SigningServices } from './useSigningServices.ts'

/** Signing in the open team: this device's key, the team's keys and domains, and the issuer. */
export interface TeamSigning {
  /** The directory is configured and a team is open while signed in. */
  readonly available: ComputedRef<boolean>
  /** The team API for the open team, or null. */
  readonly api: ComputedRef<TeamApi | null>
  readonly supported: Ref<boolean | null>
  readonly local: ShallowRef<DeviceKey | null | undefined>
  readonly keys: ShallowRef<readonly TeamKey[] | 'loading' | 'error'>
  readonly domains: ShallowRef<readonly TeamDomain[]>
  readonly state: ComputedRef<DeviceKeyState>
  readonly gate: ComputedRef<VerifiableGate>
  /** Set when this person may issue verifiable certificates here, on this device. */
  readonly issuer: ComputedRef<IssuerKey | null>
  /** First verified domain, shown beside the team name. */
  readonly verifiedDomain: ComputedRef<string | null>
  reload(): Promise<void>
  /** Makes a key on this device (if needed) and registers it. */
  setUp(label: string): Promise<void>
  /** Forgets this device's key, e.g. after it was retired, and makes a new one. */
  replace(label: string): Promise<void>
  retire(keyId: string): Promise<void>
  compromise(keyId: string, fromDay: number): Promise<void>
  setDomains(domains: readonly TeamDomain[]): void
  dispose(): void
}

export interface TeamSigningDeps {
  readonly team: Pick<TeamWorkspace, 'team' | 'access' | 'userId'>
  readonly capabilities: ComputedRef<Capabilities>
  readonly services: SigningServices
}

export function createTeamSigning(deps: TeamSigningDeps): TeamSigning {
  const { team, capabilities, services } = deps
  const supported = ref<boolean | null>(null)
  const local = shallowRef<DeviceKey | null | undefined>(undefined)
  const keys = shallowRef<readonly TeamKey[] | 'loading' | 'error'>('loading')
  const domains = shallowRef<readonly TeamDomain[]>([])

  void services.ed25519().then(
    (yes) => (supported.value = yes),
    () => (supported.value = false),
  )

  const teamId = computed(() => team.team.value?.id ?? null)
  const available = computed(
    () => services.directory !== null && capabilities.value.signedIn && teamId.value !== null,
  )
  const api = computed(() =>
    available.value && teamId.value ? services.directory!.team(teamId.value) : null,
  )

  const state = computed(() =>
    resolveKeyState({ supported: supported.value, local: local.value, remote: keys.value }),
  )
  const gate = computed<VerifiableGate>(() =>
    verifiableGate({
      capabilities: capabilities.value,
      directory: services.directory !== null,
      access: team.access.value,
      keyState: state.value.status,
    }),
  )
  const verifiedDomain = computed(
    () => domains.value.find((domain) => domain.status === 'verified')?.domain ?? null,
  )

  const issuer = computed<IssuerKey | null>(() => {
    const current = state.value
    const workspace = team.team.value
    if (!gate.value.ok || current.status !== 'active' || !workspace) return null
    const signer = deviceSigner(current.local)
    return {
      provider: { signer: async () => signer },
      keyId: current.local.keyId,
      signedBy: {
        name: workspace.name,
        ...(verifiedDomain.value && { domain: verifiedDomain.value }),
      },
    }
  })

  let generation = 0
  async function reload(): Promise<void> {
    const run = ++generation
    const id = teamId.value
    const user = team.userId.value
    const target = api.value
    if (!id || !user || !target) {
      local.value = null
      keys.value = []
      domains.value = []
      return
    }
    const stored = services.keyStore.get(user, id).catch(() => null)
    const listed = target.keys.list().then(
      (list) => list,
      () => 'error' as const,
    )
    const domainList = target.domains.list().catch(() => [] as TeamDomain[])
    const [nextLocal, nextKeys, nextDomains] = await Promise.all([stored, listed, domainList])
    if (run !== generation) return
    local.value = nextLocal
    keys.value = nextKeys
    domains.value = nextDomains
  }

  function requireTarget() {
    const id = teamId.value
    const user = team.userId.value
    const target = api.value
    if (!id || !user || !target) throw new Error('Open a team workspace first')
    return { id, user, target }
  }

  async function register(key: DeviceKey, label: string): Promise<void> {
    const { target } = requireTarget()
    const registered = await target.keys.register(deviceSigner(key), label)
    const current = keys.value === 'loading' || keys.value === 'error' ? [] : keys.value
    keys.value = [registered, ...current.filter((item) => item.keyId !== registered.keyId)]
  }

  function cleanLabel(label: string): string {
    return label.trim().slice(0, LIMITS.keyLabelLength) || 'This device'
  }

  async function setUp(label: string): Promise<void> {
    if (supported.value === false) throw new Error('This browser cannot sign')
    const { id, user } = requireTarget()
    const name = cleanLabel(label)
    const existing = state.value.status === 'unregistered' ? local.value : null
    const key = existing ?? (await services.keyStore.create(user, id, name))
    local.value = key
    await register(key, name)
  }

  async function replace(label: string): Promise<void> {
    const { id, user } = requireTarget()
    await services.keyStore.delete(user, id)
    local.value = null
    await setUp(label)
  }

  function updateKey(next: TeamKey): void {
    if (keys.value === 'loading' || keys.value === 'error') return
    keys.value = keys.value.map((key) => (key.keyId === next.keyId ? next : key))
  }

  watch([teamId, () => team.userId.value, available], () => void reload(), { immediate: true })

  return {
    available,
    api,
    supported,
    local,
    keys,
    domains,
    state,
    gate,
    issuer,
    verifiedDomain,
    reload,
    setUp,
    replace,
    async retire(keyId) {
      updateKey(await requireTarget().target.keys.retire(keyId))
    },
    async compromise(keyId, fromDay) {
      updateKey(await requireTarget().target.keys.compromise(keyId, fromDay))
    },
    setDomains(next) {
      domains.value = next
    },
    dispose() {
      generation++
    },
  }
}

const key: InjectionKey<TeamSigning> = Symbol('team-signing')

export function provideTeamSigning(signing: TeamSigning): void {
  provide(key, signing)
}

/** Null outside a session. */
export function useTeamSigning(): TeamSigning | null {
  return inject(key, null)
}
