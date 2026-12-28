import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inlineHashes, runtimeStyleHashes, serializeCsp, type Directives } from './csp.ts'
import { renderHeadersFile, type HeaderRule } from './headers-file.ts'
import { cspFor, securityHeaders, type AppName, type PolicyInput } from './policies.ts'

export type BuildEnv = Readonly<Record<string, string | undefined>>

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Hash-named files: safe to cache for a year. */
const HASHED_PATHS: Record<AppName, readonly string[]> = {
  web: ['/assets/*'],
  verify: ['/assets/*'],
  site: ['/assets/*', '/og/*'],
}

const set = (value: string | undefined) => Boolean(value?.trim())

/** The policy inputs an app's build environment gives. Names match each app's README. */
export function policyInput(
  app: AppName,
  env: BuildEnv,
  inlineScripts: string[],
  runtimeStyles: string[] = [],
): PolicyInput {
  switch (app) {
    case 'web': {
      // The app turns accounts (and so Supabase and Turnstile) off without both values.
      const accounts = set(env['VITE_SUPABASE_URL']) && set(env['VITE_SUPABASE_ANON_KEY'])
      return {
        inlineScripts,
        runtimeStyles,
        supabaseUrl: accounts ? env['VITE_SUPABASE_URL'] : undefined,
        directoryUrl: env['VITE_DIRECTORY_URL'],
        turnstile: accounts && set(env['VITE_TURNSTILE_SITE_KEY']),
      }
    }
    case 'verify':
      return { inlineScripts, runtimeStyles, directoryUrl: env['VITE_DIRECTORY_URL'] }
    case 'site':
      return { inlineScripts, runtimeStyles, analytics: set(env['CF_WEB_ANALYTICS_TOKEN']) }
  }
}

export function headerRules(app: AppName, csp: Directives): HeaderRule[] {
  return [
    {
      path: '/*',
      headers: {
        'Content-Security-Policy': serializeCsp(csp),
        ...securityHeaders(app),
        'Cache-Control': 'no-cache',
      },
    },
    ...HASHED_PATHS[app].map((path) => ({
      path,
      detach: ['Cache-Control'],
      headers: { 'Cache-Control': IMMUTABLE },
    })),
  ]
}

function filesEndingWith(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => join(entry.parentPath, entry.name))
}

export interface WriteHeadersResult {
  readonly file: string
  readonly csp: Directives
  readonly text: string
}

/** Writes `<outDir>/_headers` for an app from its built HTML and build environment. */
export function writeHeaders(app: AppName, outDir: string, env: BuildEnv): WriteHeadersResult {
  const scripts = new Set<string>()
  for (const file of filesEndingWith(outDir, '.html')) {
    for (const hash of inlineHashes(readFileSync(file, 'utf8'), 'script')) scripts.add(hash)
  }
  const styles = new Set<string>()
  for (const file of filesEndingWith(outDir, '.js')) {
    for (const hash of runtimeStyleHashes(readFileSync(file, 'utf8'))) styles.add(hash)
  }
  // Sorted, so the same build always gives the same file.
  const csp = cspFor(app, policyInput(app, env, [...scripts].sort(), [...styles].sort()))
  const text = renderHeadersFile(
    headerRules(app, csp),
    'Generated at build by @certinova/headers. Do not edit.',
  )
  const file = join(outDir, '_headers')
  writeFileSync(file, text)
  return { file, csp, text }
}
