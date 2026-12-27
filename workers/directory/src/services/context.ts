import type { TeamRole } from '../auth/team-authority.ts'
import type { DnsResolver } from '../dns/resolver.ts'
import type { Logger } from '../log.ts'
import type { ObjectStore } from '../storage/object-store.ts'
import type { MetricsStore, Stores } from '../stores/types.ts'
import type { Clock } from '../time.ts'
import type { DirectoryKey } from './directory-key.ts'

/** A signed-in member acting on one team. */
export interface TeamCaller {
  readonly teamId: string
  readonly userId: string
  readonly role: TeamRole
  readonly teamName: string
}

/** What services need. Routes build services from this per request. */
export interface ServiceDeps {
  readonly stores: Stores
  /** The separate metrics database (ADR 019). */
  readonly metrics: MetricsStore
  readonly objects: ObjectStore
  readonly dns: DnsResolver
  readonly directoryKey: DirectoryKey
  readonly clock: Clock
  readonly random: (length: number) => Uint8Array
  readonly log: Logger
}
