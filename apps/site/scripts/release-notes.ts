// Prints the body of releases/<version>.md for the GitHub Release:
//   pnpm -s release:notes 2.0.0 [--allow-draft] [--platform web|desktop]
//
// The notes must list the platform (default web). Desktop releases (desktop-v<version> tags)
// fail when the version differs from apps/desktop/package.json; web releases warn.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseReleaseNote, PLATFORMS, RELEASES_DIR, type Platform } from '../lib/release-notes.ts'

const args = process.argv.slice(2)
const allowDraft = args.includes('--allow-draft')
const platformAt = args.indexOf('--platform')
const platform = (platformAt >= 0 ? args[platformAt + 1] : 'web') as Platform
const version = args.find(
  (arg, i) => !arg.startsWith('--') && (platformAt < 0 || i !== platformAt + 1),
)

function fail(message: string): never {
  console.error(`release:notes: ${message}`)
  process.exit(1)
}

if (!PLATFORMS.includes(platform)) fail(`--platform must be one of: ${PLATFORMS.join(', ')}`)
if (!version) fail('give a version, for example: pnpm -s release:notes 2.0.0')

const file = join(RELEASES_DIR, `${version}.md`)
if (!existsSync(file)) fail(`no release notes at releases/${version}.md`)

let note
try {
  note = parseReleaseNote(file, readFileSync(file, 'utf8'))
} catch (error) {
  fail((error as Error).message)
}
if (note.draft && !allowDraft) {
  fail(`releases/${version}.md is a draft. Remove "draft: true" first, or pass --allow-draft.`)
}

if (!note.platforms.includes(platform)) {
  fail(`releases/${version}.md does not list ${platform} in platforms`)
}

const appPackage = new URL(`../../${platform}/package.json`, import.meta.url)
const appVersion = (JSON.parse(readFileSync(appPackage, 'utf8')) as { version: string }).version
if (appVersion !== version) {
  const message = `apps/${platform}/package.json is at ${appVersion}, not ${version}`
  if (platform === 'desktop') fail(message)
  console.error(`release:notes: warning: ${message}`)
}

process.stdout.write(note.body)
