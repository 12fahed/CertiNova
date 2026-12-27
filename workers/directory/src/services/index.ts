import type { ServiceDeps } from './context.ts'
import { DesignService } from './designs.ts'
import { DomainService } from './domains.ts'
import { KeyService } from './keys.ts'
import { ReportService } from './reports.ts'
import { RevocationService } from './revocations.ts'

export interface Services {
  readonly keys: KeyService
  readonly domains: DomainService
  readonly revocations: RevocationService
  readonly designs: DesignService
  readonly reports: ReportService
}

export function createServices(deps: ServiceDeps): Services {
  const keys = new KeyService(deps)
  return {
    keys,
    domains: new DomainService(deps),
    revocations: new RevocationService(deps, keys),
    designs: new DesignService(deps),
    reports: new ReportService(deps),
  }
}
