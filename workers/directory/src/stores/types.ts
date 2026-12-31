// Small storage interfaces. Services depend on these, so each can be swapped or faked.

import type {
  DomainStatus,
  KeyStatus,
  ReportReason,
  RetireReason,
  RevocationReason,
} from '@certinova/directory-client'

export { REPORT_REASONS, REVOCATION_REASONS } from '@certinova/directory-client'
export type { DomainStatus, KeyStatus, ReportReason, RetireReason, RevocationReason }

export interface IssuerRow {
  readonly teamId: string
  readonly name: string
  readonly createdAt: number
}

export interface IssuerStore {
  /** Creates the issuer or updates its name. */
  upsert(teamId: string, name: string, now: number): Promise<void>
  get(teamId: string): Promise<IssuerRow | null>
  /** Teams not reconciled since `before`, never reconciled first, then oldest. */
  dueForReconcile(before: number, limit: number): Promise<string[]>
  markReconciled(teamIds: readonly string[], now: number): Promise<void>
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
  /** Set when the directory retired the key itself. */
  readonly retiredReason: RetireReason | null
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
  /** Retires the key only while it is active. False when it was not. */
  retireActive(keyId: string, retiredAt: number, reason: RetireReason): Promise<boolean>
}

export interface DomainRow {
  readonly teamId: string
  readonly domain: string
  readonly token: string
  readonly status: DomainStatus
  readonly createdAt: number
  readonly verifiedAt: number | null
  readonly lastCheckedAt: number | null
  /** Failed scheduled re-checks in a row, at most one counted per UTC day. */
  readonly failedChecks: number
  readonly lastFailedDay: number | null
  /** Last scheduled re-check attempt, whatever the outcome. */
  readonly recheckedAt: number | null
}

/** What a scheduled re-check writes back. */
export interface DomainRecheck {
  readonly status: DomainStatus
  readonly verifiedAt: number | null
  readonly lastCheckedAt: number | null
  readonly failedChecks: number
  readonly lastFailedDay: number | null
  readonly recheckedAt: number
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
  /**
   * Domains for the scheduled re-check, least recently re-checked first: verified ones, and
   * ones the re-check un-verified on or after `sinceDay`. Skips those re-checked after
   * `recheckedBefore`.
   */
  dueForRecheck(
    recheckedBefore: number,
    sinceDay: number,
    minFailures: number,
    limit: number,
  ): Promise<DomainRow[]>
  /**
   * Writes a re-check result unless the row changed since it was read (a manual check, a
   * transfer or a delete). False when nothing was written.
   */
  saveRecheck(row: DomainRow, result: DomainRecheck): Promise<boolean>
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

/** A usage event as stored (ADR 019). No IP and no IP hash. */
export interface UsageEventRow {
  readonly id: string
  readonly kind: 'generate' | 'app_opened'
  readonly count: number | null
  readonly format: string | null
  readonly platform: string
  readonly os: string
  readonly version: string
  readonly installId: string
  readonly time: number
  readonly day: number
}

export type MetricsDimension = 'platform' | 'os' | 'version' | 'format'

export interface DayTotal {
  readonly day: number
  readonly events: number
  readonly certificates: number
}

export interface MonthTotal {
  readonly month: string
  readonly events: number
  readonly certificates: number
}

export interface InstallCount {
  readonly period: number | string
  readonly installs: number
}

export interface SplitTotal {
  readonly value: string
  readonly certificates: number
  readonly events: number
}

export interface InstallSplit {
  readonly value: string
  readonly installs: number
}

export interface RollupRun {
  readonly ranAt: number
  readonly fromDay: number
  readonly toDay: number
  readonly deleted: number
}

export interface MetricsStore {
  /** Inserts new events; true where inserted, false where the ID was already stored. */
  insert(rows: readonly UsageEventRow[]): Promise<boolean[]>
  /** Recomputes daily totals and daily installs for the days, and installs for the months. */
  rollup(fromDay: number, toDay: number, months: readonly MonthRange[]): Promise<void>
  /** Deletes raw events before `day`. Returns how many. */
  deleteBefore(day: number): Promise<number>
  recordRun(run: RollupRun): Promise<void>
  lastRun(): Promise<RollupRun | null>

  /** `generate` totals per day, oldest first. */
  generatedByDay(fromDay: number, toDay: number): Promise<DayTotal[]>
  /** `generate` totals per month ('YYYY-MM') from the month of `fromDay`, oldest first. */
  generatedByMonth(fromDay: number): Promise<MonthTotal[]>
  generatedBy(dimension: MetricsDimension, fromDay: number, toDay: number): Promise<SplitTotal[]>
  installsByDay(fromDay: number, toDay: number): Promise<InstallCount[]>
  installsByMonth(fromMonth: string): Promise<InstallCount[]>
  installsInMonthBy(dimension: MetricsDimension, month: string): Promise<InstallSplit[]>
}

/** A calendar month as UTC day numbers, both ends included. */
export interface MonthRange {
  readonly month: string
  readonly fromDay: number
  readonly toDay: number
}
