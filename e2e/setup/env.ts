import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const E2E = join(ROOT, 'e2e')
/** Builds, Wrangler state, the throwaway Worker vars, reports and traces. Gitignored. */
export const CACHE = process.env['E2E_CACHE']
  ? resolve(process.env['E2E_CACHE'])
  : join(E2E, '.cache')

const base = Number(process.env['E2E_PORT_BASE'] ?? 5370)
export const PORTS = {
  web: base + 1,
  verify: base + 2,
  directory: base + 3,
  site: base + 4,
} as const

export const URLS = {
  web: `http://localhost:${PORTS.web}`,
  verify: `http://localhost:${PORTS.verify}`,
  directory: `http://localhost:${PORTS.directory}`,
  site: `http://localhost:${PORTS.site}`,
} as const

export interface SupabaseEnv {
  readonly url: string
  readonly anonKey: string
  readonly serviceKey: string
  readonly s3KeyId: string
  readonly s3Secret: string
}

/** The local Supabase stack's URL and keys, read from `supabase status` at run time. */
export function readSupabaseEnv(): SupabaseEnv {
  let text: string
  try {
    text = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 60_000,
    })
  } catch {
    throw new Error('Local Supabase is not running: start it with `pnpm exec supabase start`.')
  }
  const values = new Map<string, string>()
  for (const line of text.split('\n')) {
    const match = /^([A-Z0-9_]+)="?(.*?)"?$/.exec(line.trim())
    if (match) values.set(match[1]!, match[2]!)
  }
  const need = (name: string) => {
    const value = values.get(name)
    if (!value) throw new Error(`supabase status has no ${name}`)
    return value
  }
  return {
    url: need('API_URL'),
    anonKey: need('ANON_KEY'),
    serviceKey: need('SERVICE_ROLE_KEY'),
    s3KeyId: need('S3_PROTOCOL_ACCESS_KEY_ID'),
    s3Secret: need('S3_PROTOCOL_ACCESS_KEY_SECRET'),
  }
}

/** Ed25519 seed that signs the test directory's revocation lists. Derived, never stored. */
export function directorySeed(): Buffer {
  return createHash('sha256').update('certinova e2e directory').digest()
}

/** The raw public key of {@link directorySeed}, base64url: what the verify build pins. */
export function directoryPublicKey(): string {
  const pkcs8 = Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    directorySeed(),
  ])
  const key = createPublicKey(createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' }))
  const jwk = key.export({ format: 'jwk' })
  if (!jwk.x) throw new Error('could not derive the directory key')
  return jwk.x
}
