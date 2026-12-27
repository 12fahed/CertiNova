import type { Stores } from '../types.ts'
import { D1DesignStore } from './designs.ts'
import { D1DomainStore } from './domains.ts'
import { D1IssuerStore } from './issuers.ts'
import { D1KeyStore } from './keys.ts'
import { D1ReportStore, D1SaltStore } from './reports.ts'
import { D1RevocationStore } from './revocations.ts'

export function d1Stores(db: D1Database): Stores {
  return {
    issuers: new D1IssuerStore(db),
    keys: new D1KeyStore(db),
    domains: new D1DomainStore(db),
    revocations: new D1RevocationStore(db),
    designs: new D1DesignStore(db),
    reports: new D1ReportStore(db),
    salts: new D1SaltStore(db),
  }
}
