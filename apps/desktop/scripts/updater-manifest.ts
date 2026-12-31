// Writes latest.json, the file the app's updater reads, from the signed installers of a release.
//
//   node scripts/updater-manifest.ts <version> <notes.md> <dir>
//
// <dir> holds the installers and their .sig files (from `tauri signer sign`). The URLs point at
// the GitHub Release of the tag desktop-v<version>. Prints the JSON.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'https://github.com/12fahed/CertiNova'

/** Updater targets per installer. The .deb is left out: package managers update it. */
const TARGETS: readonly { pattern: RegExp; targets: readonly string[] }[] = [
  { pattern: /_amd64\.AppImage$/, targets: ['linux-x86_64-appimage', 'linux-x86_64'] },
  { pattern: /_x64-setup\.exe$/, targets: ['windows-x86_64-nsis', 'windows-x86_64'] },
]

export interface Signed {
  readonly file: string
  /** The content of `<file>.sig`. */
  readonly signature: string
}

export interface Manifest {
  readonly version: string
  readonly notes: string
  readonly pub_date: string
  readonly platforms: Record<string, { readonly signature: string; readonly url: string }>
}

export function releaseDownload(version: string, file: string): string {
  return `${REPO}/releases/download/desktop-v${version}/${encodeURIComponent(file)}`
}

export function updaterManifest(
  version: string,
  notes: string,
  signed: readonly Signed[],
  now: Date,
): Manifest {
  const platforms: Record<string, { signature: string; url: string }> = {}
  for (const { pattern, targets } of TARGETS) {
    const matches = signed.filter((s) => pattern.test(s.file))
    if (matches.length !== 1) {
      throw new Error(`Expected one signed installer matching ${pattern}, found ${matches.length}`)
    }
    const [{ file, signature }] = matches as [Signed]
    if (!file.includes(`_${version}_`)) throw new Error(`${file} is not version ${version}`)
    for (const target of targets) {
      platforms[target] = { signature: signature.trim(), url: releaseDownload(version, file) }
    }
  }
  return { version, notes: notes.trim(), pub_date: now.toISOString(), platforms }
}

function main([version, notesFile, dir]: string[]): void {
  if (!version || !notesFile || !dir) {
    console.error('Usage: updater-manifest.ts <version> <notes.md> <dir>')
    process.exit(1)
  }
  const signed = readdirSync(dir)
    .filter((name) => name.endsWith('.sig'))
    .map((name) => ({
      file: name.slice(0, -'.sig'.length),
      signature: readFileSync(join(dir, name), 'utf8'),
    }))
  const notes = readFileSync(notesFile, 'utf8')
  const manifest = updaterManifest(version, notes, signed, new Date())
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
