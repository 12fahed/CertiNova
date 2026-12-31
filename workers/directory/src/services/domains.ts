import type { TeamDomain } from '@certinova/directory-client'
import { DnsError } from '../dns/resolver.ts'
import { ApiError, ErrorCode, conflict, notFound } from '../errors.ts'
import { toHex } from '../encoding.ts'
import { LIMITS } from '../limits.ts'
import type { DomainRow } from '../stores/types.ts'
import { toIso, toIsoOrNull } from '../time.ts'
import type { ServiceDeps, TeamCaller } from './context.ts'

export const TXT_PREFIX = '_certinova.'
export const TXT_VALUE_PREFIX = 'certinova-verify='

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * Lower-case ASCII host name: Unicode names become punycode. Refuses IP addresses, wildcards,
 * single labels, ports and paths. Null when the input is not acceptable.
 */
export function normaliseDomain(input: string): string | null {
  const raw = input.trim().toLowerCase().replace(/\.$/, '')
  if (raw.length === 0 || raw.length > 253 || /[\s*/:@[\]\\?#%]/.test(raw)) return null
  let host: string
  try {
    host = new URL(`http://${raw}`).hostname
  } catch {
    return null
  }
  if (host.length > 253) return null
  const labels = host.split('.')
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return null
  // An all-numeric last label is an IPv4 address (or would be read as one).
  if (/^[0-9]+$/.test(labels[labels.length - 1]!)) return null
  return host
}

export function domainView(row: DomainRow): TeamDomain {
  return {
    domain: row.domain,
    status: row.status,
    record: {
      type: 'TXT',
      name: `${TXT_PREFIX}${row.domain}`,
      value: `${TXT_VALUE_PREFIX}${row.token}`,
    },
    createdAt: toIso(row.createdAt),
    verifiedAt: toIsoOrNull(row.verifiedAt),
    lastCheckedAt: toIsoOrNull(row.lastCheckedAt),
  }
}

export class DomainService {
  constructor(private readonly deps: ServiceDeps) {}

  async add(caller: TeamCaller, input: string): Promise<{ view: TeamDomain; created: boolean }> {
    const domain = this.parse(input)
    const row: DomainRow = {
      teamId: caller.teamId,
      domain,
      token: toHex(this.deps.random(16)),
      status: 'pending',
      createdAt: this.deps.clock(),
      verifiedAt: null,
      lastCheckedAt: null,
      failedChecks: 0,
      lastFailedDay: null,
      recheckedAt: null,
    }
    const outcome = await this.deps.stores.domains.insert(row, LIMITS.domainsPerTeam)
    if (outcome === 'limit') {
      throw conflict(ErrorCode.DomainLimit, `a team can have ${LIMITS.domainsPerTeam} domains`)
    }
    if (outcome === 'exists')
      return { view: domainView(await this.get(caller, domain)), created: false }
    return { view: domainView(row), created: true }
  }

  async list(caller: TeamCaller): Promise<TeamDomain[]> {
    return (await this.deps.stores.domains.listByTeam(caller.teamId)).map(domainView)
  }

  /** Looks for the team's token in DNS. A domain that loses its record becomes `failed`. */
  async check(caller: TeamCaller, input: string): Promise<TeamDomain> {
    const row = await this.get(caller, this.parse(input))
    const now = this.deps.clock()
    if (row.lastCheckedAt !== null && now - row.lastCheckedAt < LIMITS.domainCheckIntervalMs) {
      const wait = Math.ceil((row.lastCheckedAt + LIMITS.domainCheckIntervalMs - now) / 1000)
      throw new ApiError(429, ErrorCode.CheckTooSoon, `check again in ${wait} seconds`, {
        'retry-after': String(wait),
      })
    }

    const values = await this.lookup(`${TXT_PREFIX}${row.domain}`)
    const found = values.includes(`${TXT_VALUE_PREFIX}${row.token}`)
    if (!found) {
      await this.deps.stores.domains.markChecked(row.teamId, row.domain, 'failed', now)
      return domainView({ ...row, status: 'failed', verifiedAt: null, lastCheckedAt: now })
    }

    const holder = await this.deps.stores.domains.verifiedHolder(row.domain)
    let from: string | null = null
    if (holder && holder.teamId !== row.teamId) {
      // The current holder keeps the domain while its own record is still published.
      if (values.includes(`${TXT_VALUE_PREFIX}${holder.token}`)) {
        await this.deps.stores.domains.markChecked(row.teamId, row.domain, 'pending', now)
        throw conflict(ErrorCode.DomainTaken, 'another team has verified this domain')
      }
      from = holder.teamId
    }
    await this.deps.stores.domains.markVerified(row.teamId, row.domain, now, from)
    this.deps.log.info('domain_verified', { transferred: from !== null })
    return domainView({
      ...row,
      status: 'verified',
      verifiedAt: row.verifiedAt ?? now,
      lastCheckedAt: now,
    })
  }

  async remove(caller: TeamCaller, input: string): Promise<void> {
    const domain = this.parse(input)
    if (!(await this.deps.stores.domains.delete(caller.teamId, domain))) {
      throw notFound(ErrorCode.DomainNotFound, 'no such domain in this team')
    }
  }

  private async lookup(name: string): Promise<string[]> {
    try {
      return await this.deps.dns.txt(name)
    } catch (error) {
      if (!(error instanceof DnsError)) throw error
      this.deps.log.warn('dns_failed', { reason: error.message })
      throw new ApiError(502, ErrorCode.DnsUnavailable, 'DNS lookup failed; try again later')
    }
  }

  private async get(caller: TeamCaller, domain: string): Promise<DomainRow> {
    const row = await this.deps.stores.domains.get(caller.teamId, domain)
    if (!row) throw notFound(ErrorCode.DomainNotFound, 'no such domain in this team')
    return row
  }

  private parse(input: string): string {
    const domain = normaliseDomain(input)
    if (!domain) throw new ApiError(400, ErrorCode.DomainInvalid, 'not a valid domain name')
    return domain
  }
}
