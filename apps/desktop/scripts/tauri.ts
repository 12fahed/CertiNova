// Runs the Tauri CLI with the content security policy of this build.
//
//   node scripts/tauri.ts build [tauri args]   vite build, then tauri build with the CSP
//   node scripts/tauri.ts dev | <anything>     the Tauri CLI as it is
//
// The CSP comes from @certinova/headers (desktopCsp): the directory origin from this app's
// .env files or the environment, and hashes of the <style> elements libraries add at run time,
// read from the built scripts as the web build does. tauri.conf.json keeps the policy without
// them, for cargo and dev builds.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { desktopCsp, runtimeStyleHashes, serializeCsp } from '@certinova/headers'
import { loadEnv } from 'vite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

/** The CSP for a build in `dist`, as `tauri.conf.json` takes it. */
export function buildCsp(distDir: string, env: Record<string, string | undefined>): string {
  const styles = new Set<string>()
  for (const entry of readdirSync(distDir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue
    const script = readFileSync(join(entry.parentPath, entry.name), 'utf8')
    for (const hash of runtimeStyleHashes(script)) styles.add(hash)
  }
  return serializeCsp(
    desktopCsp({
      inlineScripts: [],
      runtimeStyles: [...styles].sort(),
      directoryUrl: env['VITE_DIRECTORY_URL'],
    }),
  )
}

function main(args: string[]): void {
  if (args[0] !== 'build') {
    run('pnpm', ['exec', 'tauri', ...args])
    return
  }
  run('pnpm', ['exec', 'vite', 'build'])
  const env = { ...loadEnv('production', root, 'VITE_'), ...process.env }
  const config = {
    build: { beforeBuildCommand: null },
    app: { security: { csp: buildCsp(join(root, 'dist'), env) } },
  }
  run('pnpm', ['exec', 'tauri', 'build', '--config', JSON.stringify(config), ...args.slice(1)])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
