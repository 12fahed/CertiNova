// Checks a desktop release before and after it is built (.github/workflows/desktop-release.yml).
//
//   node scripts/release-check.ts source <tag>          the tag, versions, updater key, features
//   node scripts/release-check.ts built <file|dir>...   no smoke or test hooks in the build
//
// `source` prints the version for the workflow. Each problem is printed; any problem fails.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

/** Hooks that only debug and measuring builds may contain. */
export const TEST_HOOKS = [
  'CERTINOVA_SMOKE_DIR',
  'CERTINOVA_UPDATE_ENDPOINT',
  'smoke-report-',
  'update-report-',
  'perf-report',
]

export interface SourceFiles {
  readonly packageJson: string
  readonly cargoToml: string
  readonly tauriConfig: string
}

/** `desktop-v2.1.0` → `2.1.0`; null for any other tag. */
export function tagVersion(tag: string): string | null {
  const version = /^desktop-v(.+)$/.exec(tag)?.[1]
  return version && SEMVER.test(version) ? version : null
}

/** A minisign public key as `tauri signer generate` writes it: base64 of the two-line key file. */
export function isUpdaterKey(pubkey: unknown): boolean {
  if (typeof pubkey !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(pubkey)) return false
  const text = Buffer.from(pubkey, 'base64').toString('utf8')
  return /^untrusted comment: minisign public key: [0-9A-F]{16}\n[A-Za-z0-9+/]{56}\s*$/.test(text)
}

function cargoField(toml: string, section: string, key: string): string | null {
  const body = new RegExp(`^\\[${section}\\]\\n([\\s\\S]*?)(?=^\\[|$(?![\\s\\S]))`, 'm').exec(toml)
  return body
    ? (new RegExp(`^${key}\\s*=\\s*(.+)$`, 'm').exec(body[1]!)?.[1]?.trim() ?? null)
    : null
}

export function checkSource(tag: string, files: SourceFiles): string[] {
  const problems: string[] = []
  const version = tagVersion(tag)
  const packageVersion = (JSON.parse(files.packageJson) as { version?: string }).version
  if (!version) problems.push(`The tag ${tag} is not desktop-v<semver>, e.g. desktop-v2.1.0.`)
  else if (version !== packageVersion) {
    problems.push(`The tag says ${version} but apps/desktop/package.json says ${packageVersion}.`)
  }
  const cargoVersion = cargoField(files.cargoToml, 'package', 'version')
  if (cargoVersion !== `"${packageVersion}"`) {
    problems.push(
      `src-tauri/Cargo.toml has version ${cargoVersion}; set it to "${packageVersion}" too.`,
    )
  }
  const defaults = cargoField(files.cargoToml, 'features', 'default') ?? ''
  if (defaults.includes('smoke')) problems.push('The smoke feature must not be a default feature.')
  const config = JSON.parse(files.tauriConfig) as {
    plugins?: { updater?: { pubkey?: unknown; requireSignedVersion?: unknown } }
  }
  const updater = config.plugins?.updater
  if (!isUpdaterKey(updater?.pubkey)) {
    problems.push(
      'The updater public key in src-tauri/tauri.conf.json is still the placeholder (or not a ' +
        'key). Generate the key pair and set it first: apps/desktop/README.md#updates.',
    )
  }
  if (updater?.requireSignedVersion !== true) {
    problems.push('plugins.updater.requireSignedVersion must stay true.')
  }
  return problems
}

function filesIn(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

/** Problems in built files: any test hook left in a binary or the page. */
export function checkBuilt(paths: readonly string[]): string[] {
  const problems: string[] = []
  for (const file of paths.flatMap(filesIn)) {
    const bytes = readFileSync(file)
    for (const hook of TEST_HOOKS) {
      if (bytes.includes(hook)) problems.push(`${file} contains ${hook}: a test hook is built in.`)
    }
  }
  return problems
}

function main([mode, ...args]: string[]): void {
  let problems: string[]
  if (mode === 'source' && args.length === 1) {
    const read = (path: string) => readFileSync(join(root, path), 'utf8')
    problems = checkSource(args[0]!, {
      packageJson: read('package.json'),
      cargoToml: read('src-tauri/Cargo.toml'),
      tauriConfig: read('src-tauri/tauri.conf.json'),
    })
    if (problems.length === 0) console.log(tagVersion(args[0]!))
  } else if (mode === 'built' && args.length > 0) {
    problems = checkBuilt(args)
  } else {
    problems = ['Usage: release-check.ts source <tag> | built <file|dir>...']
  }
  for (const problem of problems) console.error(`release-check: ${problem}`)
  if (problems.length > 0) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
