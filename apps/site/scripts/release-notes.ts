// Prints the body of releases/<version>.md for the GitHub Release:
//   pnpm -s release:notes 2.0.0 [--allow-draft]
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseReleaseNote, RELEASES_DIR } from '../lib/release-notes.ts'

const args = process.argv.slice(2)
const allowDraft = args.includes('--allow-draft')
const version = args.find((arg) => !arg.startsWith('--'))

function fail(message: string): never {
  console.error(`release:notes: ${message}`)
  process.exit(1)
}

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

const appPackage = new URL('../../web/package.json', import.meta.url)
const appVersion = (JSON.parse(readFileSync(appPackage, 'utf8')) as { version: string }).version
if (appVersion !== version) {
  console.error(`release:notes: warning: apps/web/package.json is at ${appVersion}, not ${version}`)
}

process.stdout.write(note.body)
