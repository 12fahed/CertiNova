import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

/** Release notes live at the repo root: one Markdown file per release, named `<version>.md`. */
export const RELEASES_DIR = fileURLToPath(new URL('../../../releases/', import.meta.url))

export const PLATFORMS = ['web', 'desktop'] as const
export type Platform = (typeof PLATFORMS)[number]

export interface ReleaseNote {
  version: string
  /** UTC day, `YYYY-MM-DD`. */
  date: string
  platforms: Platform[]
  highlights: string[]
  /** Drafts are left out of production builds. */
  draft: boolean
  /** Markdown after the frontmatter. Used as is for the GitHub Release body. */
  body: string
  file: string
}

export class ReleaseNoteError extends Error {
  constructor(file: string, message: string) {
    super(`${file}: ${message}`)
    this.name = 'ReleaseNoteError'
  }
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/
const KEYS = new Set(['version', 'date', 'platforms', 'highlights', 'draft'])

function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const time = Date.parse(`${day}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day)
}

function splitFrontmatter(file: string, source: string): { yaml: string; body: string } {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(text)
  if (!match) throw new ReleaseNoteError(file, 'must start with a --- frontmatter block')
  return { yaml: match[1] ?? '', body: match[2] ?? '' }
}

export function parseReleaseNote(file: string, source: string): ReleaseNote {
  const { yaml, body } = splitFrontmatter(file, source)
  let data: unknown
  try {
    data = parseYaml(yaml)
  } catch (error) {
    throw new ReleaseNoteError(file, `frontmatter is not valid YAML (${(error as Error).message})`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new ReleaseNoteError(file, 'frontmatter must be a set of key: value lines')
  }
  const fields = data as Record<string, unknown>
  for (const key of Object.keys(fields)) {
    if (!KEYS.has(key)) throw new ReleaseNoteError(file, `unknown frontmatter key "${key}"`)
  }

  const version = fields['version']
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    throw new ReleaseNoteError(file, 'version must be a semver version such as 2.0.0')
  }
  const expectedFile = `${version}.md`
  if (!file.replace(/\\/g, '/').endsWith(`/${expectedFile}`) && file !== expectedFile) {
    throw new ReleaseNoteError(file, `file name must be ${expectedFile}`)
  }

  const date = fields['date']
  if (typeof date !== 'string' || !isRealDay(date)) {
    throw new ReleaseNoteError(file, 'date must be a real day written as YYYY-MM-DD')
  }

  const platforms = fields['platforms']
  if (
    !Array.isArray(platforms) ||
    platforms.length === 0 ||
    !platforms.every((p): p is Platform => (PLATFORMS as readonly unknown[]).includes(p)) ||
    new Set(platforms).size !== platforms.length
  ) {
    throw new ReleaseNoteError(file, `platforms must list one or more of: ${PLATFORMS.join(', ')}`)
  }

  const highlights = fields['highlights'] ?? []
  if (
    !Array.isArray(highlights) ||
    !highlights.every((h) => typeof h === 'string' && h.trim() !== '')
  ) {
    throw new ReleaseNoteError(file, 'highlights must be a list of short lines')
  }

  const draft = fields['draft'] ?? false
  if (typeof draft !== 'boolean') throw new ReleaseNoteError(file, 'draft must be true or false')

  const text = body.trim()
  if (!text) throw new ReleaseNoteError(file, 'the notes are empty')

  return {
    version,
    date,
    platforms: [...platforms],
    highlights: highlights as string[],
    draft,
    body: `${text}\n`,
    file,
  }
}

function prereleaseParts(pre: string | undefined): (string | number)[] {
  return pre ? pre.split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : []
}

/** Semver order: negative when `a` is older than `b`. */
export function compareVersions(a: string, b: string): number {
  const ma = SEMVER.exec(a)
  const mb = SEMVER.exec(b)
  if (!ma || !mb) throw new Error(`Not a semver version: ${ma ? b : a}`)
  for (let i = 1; i <= 3; i++) {
    const diff = Number(ma[i]) - Number(mb[i])
    if (diff !== 0) return diff
  }
  const pa = prereleaseParts(ma[4])
  const pb = prereleaseParts(mb[4])
  if (pa.length === 0 || pb.length === 0) return pb.length - pa.length
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i]
    const y = pb[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x - y
    if (typeof x === 'number') return -1
    if (typeof y === 'number') return 1
    return x < y ? -1 : 1
  }
  return 0
}

/** Newest first. */
export function sortReleaseNotes(notes: readonly ReleaseNote[]): ReleaseNote[] {
  return [...notes].sort((a, b) => compareVersions(b.version, a.version))
}

export interface LoadOptions {
  includeDrafts: boolean
}

/** Reads, checks and sorts every release note. Throws on the first bad file. */
export function loadReleaseNotes(dir: string, { includeDrafts }: LoadOptions): ReleaseNote[] {
  const notes = readdirSync(dir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name) => parseReleaseNote(join(dir, name), readFileSync(join(dir, name), 'utf8')))
  const seen = new Set<string>()
  for (const note of notes) {
    if (seen.has(note.version)) {
      throw new ReleaseNoteError(note.file, `version ${note.version} appears twice`)
    }
    seen.add(note.version)
  }
  return sortReleaseNotes(includeDrafts ? notes : notes.filter((n) => !n.draft))
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** `2027-01-31` → `31 January 2027`, without depending on the machine's locale. */
export function formatReleaseDate(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return `${date} ${MONTHS[(month ?? 1) - 1]} ${year}`
}

/** The id of a release on the changelog page, for links such as `/changelog#v2-0-0`. */
export function releaseAnchor(version: string): string {
  return `v${version.replace(/[^0-9A-Za-z]+/g, '-')}`
}

/**
 * Fits rendered release HTML into the changelog page: headings drop by `shift` levels (each
 * release has its own h2), and heading ids and anchor links go, so releases don't clash.
 */
export function adaptReleaseHtml(html: string, shift = 1): string {
  return html
    .replace(/<a class="header-anchor"[^>]*>[\s\S]*?<\/a>/g, '')
    .replace(/<(\/?)h([1-6])([^>]*)>/g, (_, slash: string, level: string, attrs: string) => {
      const next = Math.min(6, Number(level) + shift)
      const kept = slash ? '' : attrs.replace(/\s(?:id|tabindex)="[^"]*"/g, '')
      return `<${slash}h${next}${kept}>`
    })
}
