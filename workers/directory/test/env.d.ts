import type { D1Migration } from 'cloudflare:test'
import type { Bindings } from '../src/bindings.ts'

declare global {
  namespace Cloudflare {
    interface Env extends Bindings {
      TEST_MIGRATIONS: D1Migration[]
      TEST_METRICS_MIGRATIONS: D1Migration[]
      RESTORE: D1Database
    }
  }
}
