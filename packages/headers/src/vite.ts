import { resolve } from 'node:path'
import { writeHeaders, type BuildEnv } from './build.ts'
import type { AppName } from './policies.ts'

interface ResolvedConfig {
  readonly root: string
  readonly env: BuildEnv
  readonly build: { readonly outDir: string }
}

/** Vite plugin: writes the Cloudflare Pages `_headers` file next to the built app. */
export function pagesHeaders(app: AppName) {
  let config: ResolvedConfig | undefined
  return {
    name: 'certinova:pages-headers',
    apply: 'build' as const,
    configResolved(resolved: ResolvedConfig) {
      config = resolved
    },
    closeBundle() {
      if (!config) return
      const outDir = resolve(config.root, config.build.outDir)
      // Vite's env has the VITE_ variables from .env files and the process environment.
      const { file } = writeHeaders(app, outDir, { ...process.env, ...config.env })
      console.log(`${app}: wrote ${file}`)
    },
  }
}
