import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { TestProject } from 'vitest/node'

export interface LocalSupabase {
  url: string
  anonKey: string
  serviceRoleKey: string
}

declare module 'vitest' {
  export interface ProvidedContext {
    supabase: LocalSupabase
  }
}

/** Reads the local stack's URL and keys from the CLI. They are the well-known local demo keys. */
export default function setup(project: TestProject): void {
  const root = fileURLToPath(new URL('../../../../', import.meta.url))
  let output: string
  try {
    output = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    throw new Error('The local Supabase stack is not running: pnpm exec supabase start')
  }
  const env = new Map<string, string>()
  for (const line of output.split('\n')) {
    const match = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim())
    if (match) env.set(match[1]!, match[2]!)
  }
  const value = (key: string) => {
    const found = env.get(key)
    if (!found) throw new Error(`supabase status did not print ${key}`)
    return found
  }
  project.provide('supabase', {
    url: value('API_URL'),
    anonKey: value('ANON_KEY'),
    serviceRoleKey: value('SERVICE_ROLE_KEY'),
  })
}
