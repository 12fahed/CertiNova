// Runs the Tauri CLI with the content security policy of this build.
//
//   node scripts/tauri.ts build [tauri args]   vite build, then tauri build with the CSP
//   node scripts/tauri.ts dev | <anything>     the Tauri CLI as it is
//
// The CSP comes from @certinova/headers (desktopCsp): the directory origin from this app's
// .env files or the environment, and hashes of the <style> elements libraries add at run time,
// read from the built scripts as the web build does. tauri.conf.json keeps the policy without
// them, for cargo and dev builds.
//
// The Debian package is renamed to `certinova` afterwards: Tauri names it after the product
// name in kebab case (`certi-nova`) and has no setting for it.
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { desktopCsp, runtimeStyleHashes, serializeCsp } from '@certinova/headers'
import { loadEnv } from 'vite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

/** Runs a package's command with this Node, without a shell, so Windows runs it the same. */
function runBin(pkg: string, name: string, args: readonly string[]): void {
  const manifest = createRequire(import.meta.url).resolve(`${pkg}/package.json`)
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    bin: string | Record<string, string>
  }
  run(process.execPath, [
    join(dirname(manifest), typeof bin === 'string' ? bin : bin[name]!),
    ...args,
  ])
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

export const DEB_PACKAGE = 'certinova'

/** The control file with another `Package:` name. */
export function renamePackage(control: string, name: string): string {
  if (!/^Package: .+$/m.test(control)) throw new Error('The control file has no Package field')
  return control.replace(/^Package: .+$/m, `Package: ${name}`)
}

/** Debian packages a build wrote since `since` (ms): `<target>/[<triple>/]<profile>/bundle/deb`. */
export function builtDebs(target: string, since: number): string[] {
  const dirs = (parent: string) =>
    existsSync(parent)
      ? readdirSync(parent, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => join(parent, entry.name))
      : []
  const profiles = [...dirs(target), ...dirs(target).flatMap(dirs)]
  return profiles
    .map((profile) => join(profile, 'bundle', 'deb'))
    .filter((dir) => existsSync(dir))
    .flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)))
    .filter((path) => path.endsWith('.deb') && statSync(path).mtimeMs >= since)
}

function renameDeb(deb: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'certinova-deb-'))
  try {
    run('dpkg-deb', ['-R', deb, dir])
    const control = join(dir, 'DEBIAN', 'control')
    writeFileSync(control, renamePackage(readFileSync(control, 'utf8'), DEB_PACKAGE))
    // xz: every dpkg reads it; newer dpkg defaults to zstd, which Debian 11 cannot read.
    run('dpkg-deb', ['--root-owner-group', '-Zxz', '--build', dir, deb])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function main(args: string[]): void {
  if (args[0] !== 'build') {
    runBin('@tauri-apps/cli', 'tauri', args)
    return
  }
  runBin('vite', 'vite', ['build'])
  const env = { ...loadEnv('production', root, 'VITE_'), ...process.env }
  const config = {
    build: { beforeBuildCommand: null },
    app: { security: { csp: buildCsp(join(root, 'dist'), env) } },
  }
  const started = Date.now()
  runBin('@tauri-apps/cli', 'tauri', [
    'build',
    '--config',
    JSON.stringify(config),
    ...args.slice(1),
  ])
  const debs =
    process.platform === 'linux' ? builtDebs(join(root, 'src-tauri', 'target'), started) : []
  if (debs.length > 0 && spawnSync('dpkg-deb', ['--version']).status !== 0) {
    console.warn(`dpkg-deb not found: the .deb keeps Tauri's package name`)
    return
  }
  for (const deb of debs) renameDeb(deb)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
