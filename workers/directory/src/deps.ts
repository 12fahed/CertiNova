import { backupSetup, type BackupSetup } from './backup/config.ts'
import { JwksAccessVerifier, type AccessVerifier } from './auth/access.ts'
import { JwksTokenVerifier, type TokenVerifier } from './auth/tokens.ts'
import { SupabaseTeamAuthority, type TeamAuthority } from './auth/team-authority.ts'
import type { Bindings } from './bindings.ts'
import { readConfig, type Config } from './config.ts'
import { DohResolver } from './dns/resolver.ts'
import { EdgeCache, noCache, type ResponseCache } from './http/cache.ts'
import { DailySaltIpHasher, type IpHasher } from './limits/ip-hash.ts'
import { BindingRateLimiter, type RateLimiters } from './limits/rate-limiter.ts'
import { consoleLogger } from './log.ts'
import { reconcileSetup, type ReconcileSetup } from './reconcile/config.ts'
import type { ServiceDeps } from './services/context.ts'
import { directoryKeyFromSeed, type DirectoryKey } from './services/directory-key.ts'
import { S3ObjectStore } from './storage/object-store.ts'
import { d1Stores } from './stores/d1/index.ts'
import { D1MetricsStore } from './stores/d1/metrics.ts'
import { systemClock } from './time.ts'

/** Everything a request can use. Tests build their own with fakes. */
export interface Deps extends ServiceDeps {
  readonly config: Config
  readonly tokens: TokenVerifier
  readonly teams: TeamAuthority
  readonly limits: RateLimiters
  readonly ipHasher: IpHasher
  readonly cache: ResponseCache
  /** Checks Cloudflare Access tokens for /admin. Null when Access is not configured. */
  readonly access: AccessVerifier | null
  /** The nightly backup's bucket, key and databases, or why it is off. */
  readonly backups: BackupSetup
  /** Where the nightly reconcile asks about teams, or why it is off. */
  readonly reconcile: ReconcileSetup
}

export const cryptoRandom = (length: number): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(length))

const directoryKeys = new Map<string, DirectoryKey>()

function directoryKeyFor(seed: string): DirectoryKey {
  let key = directoryKeys.get(seed)
  if (!key) {
    key = directoryKeyFromSeed(seed)
    directoryKeys.set(seed, key)
  }
  return key
}

/**
 * Production wiring from the Worker's bindings. Parts that need configuration are built on
 * first use, so a missing secret fails only the routes that need it.
 */
export function createDeps(env: Bindings): Deps {
  const stores = d1Stores(env.DB)
  let config: Config | undefined
  const getConfig = (): Config => (config ??= readConfig(env))
  return {
    stores,
    metrics: new D1MetricsStore(env.METRICS),
    clock: systemClock,
    random: cryptoRandom,
    log: consoleLogger,
    dns: new DohResolver(),
    cache: typeof caches === 'undefined' ? noCache : new EdgeCache(caches.default),
    limits: {
      publicReads: new BindingRateLimiter(env.RL_PUBLIC),
      writes: new BindingRateLimiter(env.RL_WRITE),
      reports: new BindingRateLimiter(env.RL_REPORT),
      eventsByIp: new BindingRateLimiter(env.RL_EVENTS_IP),
      eventsByInstall: new BindingRateLimiter(env.RL_EVENTS_INSTALL),
    },
    ipHasher: new DailySaltIpHasher(stores.salts, cryptoRandom),
    get backups() {
      return backupSetup(env)
    },
    get reconcile() {
      return reconcileSetup(env)
    },
    get access() {
      return JwksAccessVerifier.fromOptions({
        teamDomain: env.ACCESS_TEAM_DOMAIN ?? '',
        audience: env.ACCESS_AUD ?? '',
      })
    },
    get config() {
      return getConfig()
    },
    get tokens() {
      const { jwksUrl, jwtIssuer } = getConfig()
      return JwksTokenVerifier.shared({ jwksUrl, issuer: jwtIssuer })
    },
    get teams() {
      const { supabaseUrl, supabaseAnonKey } = getConfig()
      return new SupabaseTeamAuthority({ supabaseUrl, anonKey: supabaseAnonKey })
    },
    get directoryKey() {
      return directoryKeyFor(env.DIRECTORY_SIGNING_KEY)
    },
    get objects() {
      return new S3ObjectStore({
        endpoint: env.STORAGE_S3_ENDPOINT,
        region: env.STORAGE_S3_REGION,
        bucket: env.STORAGE_BUCKET_DESIGNS,
        accessKeyId: env.STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      })
    },
  }
}
