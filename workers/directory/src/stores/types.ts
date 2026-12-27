// Small storage interfaces. Services depend on these, so each can be swapped or faked.

import type {
  DomainStatus,
  KeyStatus,
  ReportReason,
  RevocationReason,
} from '@certinova/directory-client'

export { REPORT_REASONS, REVOCATION_REASONS } from '@certinova/directory-client'
export type { DomainStatus, KeyStatus, ReportReason, RevocationReason }

export interface IssuerRow {
  readonly teamId: string
  readonly name: string
  readonly createdAt: number
}

export interface IssuerStore {
  /** Creates the issuer or updates its name. */
  upsert(teamId: string, name: string, now: number): Promise<void>
  get(teamId: string): Promise<IssuerRow | null>
}

export interface KeyRow {
  readonly keyId: string
  readonly publicKey: string
  readonly teamId: string
  readonly label: string
  readonly createdBy: string
  readonly createdAt: number
  readonly status: KeyStatus
  readonly retiredAt: number | null
  readonly compromisedFrom: number | null
}

export type InsertOutcome = 'inserted' | 'exists' | 'limit'

export interface KeyStore {
  /** Inserts unless the team already has `maxActive` active keys or the key exists. */
  insert(row: KeyRow, maxActive: number): Promise<InsertOutcome>
  get(keyId: string): Promise<KeyRow | null>
  listByTeam(teamId: string): Promise<KeyRow[]>
  setStatus(
    keyId: string,
    status: KeyStatus,
    retiredAt: number | null,
    compromisedFrom: number | null,
  ): Promise<void>
}

export interface DomainRow {
  readonly teamId: string
  readonly domain: string
  readonly token: string
  readonly status: DomainStatus
  readonly createdAt: number
  readonly verifiedAt: number | null
  readonly lastCheckedAt: number | null
}

export interface DomainStore {
  insert(row: DomainRow, maxPerTeam: number): Promise<InsertOutcome>
  get(teamId: string, domain: string): Promise<DomainRow | null>
  listByTeam(teamId: string): Promise<DomainRow[]>
  verifiedNames(teamId: string): Promise<string[]>
  /** The team that holds the domain as verified, if any. */
  verifiedHolder(domain: string): Promise<DomainRow | null>
  markChecked(teamId: string, domain: string, status: DomainStatus, now: number): Promise<void>
  /** Verifies for `teamId`, taking the domain from `fromTeamId` in the same transaction. */
  markVerified(
    teamId: string,
    domain: string,
    now: number,
    fromTeamId: string | null,
  ): Promise<void>
  delete(teamId: string, domain: string): Promise<boolean>
}

export interface RevocationListState {
  readonly sequence: number
  readonly updatedAt: number
}

export interface RevocationStore {
  /** Adds IDs (hex). Returns how many were new and the list state after the change. */
  add(
    keyId: string,
    teamId: string,
    ids: readonly string[],
    reason: RevocationReason | null,
    now: number,
  ): Promise<{ changed: number; state: RevocationListState | null }>
  remove(
    keyId: string,
    ids: readonly string[],
    now: number,
  ): Promise<{ changed: number; state: RevocationListState | null }>
  count(keyId: string): Promise<number>
  state(keyId: string): Promise<RevocationListState | null>
  /** Sorted hex IDs. */
  ids(keyId: string): Promise<string[]>
}

export interface DesignRow {
  readonly teamId: string
  readonly hash: string
  readonly objectKey: string
  readonly size: number
  readonly createdAt: number
  readonly createdBy: string
}

export interface DesignStore {
  insert(row: DesignRow, maxPerTeam: number): Promise<InsertOutcome>
  get(teamId: string, hash: string): Promise<DesignRow | null>
  countByTeam(teamId: string): Promise<number>
  listByTeam(teamId: string): Promise<DesignRow[]>
  delete(teamId: string, hash: string): Promise<boolean>
  /** Object key when any team publishes the hash. */
  publishedObject(hash: string): Promise<string | null>
}

export interface ReportRow {
  readonly id: string
  readonly keyId: string | null
  readonly teamId: string | null
  readonly reason: ReportReason
  readonly message: string | null
  readonly reporterHash: string
  readonly createdAt: number
}

export interface ReportStore {
  insert(row: ReportRow): Promise<void>
  countSince(reporterHash: string, since: number): Promise<number>
}

export interface SaltStore {
  /** The salt for `day`, creating it from `fresh` if none exists. Deletes older days. */
  forDay(day: number, fresh: string): Promise<string>
}

export interface Stores {
  readonly issuers: IssuerStore
  readonly keys: KeyStore
  readonly domains: DomainStore
  readonly revocations: RevocationStore
  readonly designs: DesignStore
  readonly reports: ReportStore
  readonly salts: SaltStore
}
