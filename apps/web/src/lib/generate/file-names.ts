import type { DesignDocument, RowValues } from '@certinova/render'
import { DEFAULT_FILE_NAME_PATTERN, nameField } from './job.ts'

/** UTF-8 bytes of a whole file name, extension included. Safe on every common file system. */
export const MAX_FILE_NAME_BYTES = 150

/** Tokens every pattern can use, besides `{<field key>}`. */
export const SYSTEM_TOKENS = ['name', 'row', 'short-id', 'project', 'date'] as const

export interface FileNameRow {
  readonly number: number
  readonly values: RowValues
  /** Empty for plain certificates. */
  readonly shortId: string
  readonly issueDate: Date
}

export interface FileNamerOptions {
  readonly design: DesignDocument
  readonly projectTitle: string
  readonly pattern?: string
  /** Without the dot. */
  readonly extension: string
}

export interface FileNamer {
  /** The next unique name, in row order: a repeated name gets " (2)", " (3)" and so on. */
  next(row: FileNameRow): string
}

const TOKEN = /\{([^{}]+)\}/g
// Reserved on Windows, plus control characters.
const RESERVED_CHARS = /[\p{Cc}<>:"/\\|?*]+/gu
const RESERVED_NAMES = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i
const encoder = new TextEncoder()

/** `{name}`, `{row}`, `{short-id}`, `{project}`, `{date}` (yyyy-mm-dd) and any field key. */
export function resolvePattern(
  pattern: string,
  row: FileNameRow,
  design: DesignDocument,
  projectTitle: string,
): string {
  const name = nameField(design)
  const keys = new Set(design.fields.map((field) => field.key))
  return pattern.replace(TOKEN, (token, key: string) => {
    switch (key) {
      case 'name':
        return name === null ? (row.values['name'] ?? '') : (row.values[name] ?? '')
      case 'row':
        return String(row.number)
      case 'short-id':
        return row.shortId
      case 'project':
        return projectTitle
      case 'date':
        return row.issueDate.toISOString().slice(0, 10)
    }
    return keys.has(key) ? (row.values[key] ?? '') : token
  })
}

/** Tokens in the pattern that are neither system tokens nor field keys. They stay as typed. */
export function unknownTokens(pattern: string, design: DesignDocument): string[] {
  const known = new Set<string>([...SYSTEM_TOKENS, ...design.fields.map((field) => field.key)])
  return [...pattern.matchAll(TOKEN)].map((match) => match[1]!).filter((key) => !known.has(key))
}

/**
 * A name that is valid on Windows, macOS and Linux: NFC, no reserved or control characters,
 * no device names such as CON, no leading dots or trailing dots and spaces, at most `maxBytes`
 * UTF-8 bytes with the extension. Returns '' when nothing is left.
 */
export function sanitizeFileName(
  stem: string,
  extension: string,
  maxBytes = MAX_FILE_NAME_BYTES,
): string {
  let base = stem
    .normalize('NFC')
    .replace(RESERVED_CHARS, '_')
    .replace(/\s+/gu, ' ')
    .replace(/^[\s.]+/u, '')
  base = trimEnd(truncate(trimEnd(base), maxBytes - byteLength(`.${extension}`)))
  if (base === '') return ''
  if (RESERVED_NAMES.test(base.split('.')[0]!)) base = `_${base}`
  return `${base}.${extension}`
}

export function createFileNamer(options: FileNamerOptions): FileNamer {
  const { design, projectTitle, extension } = options
  const pattern = options.pattern?.trim() || DEFAULT_FILE_NAME_PATTERN
  const used = new Set<string>()
  return {
    next(row) {
      const stem = resolvePattern(pattern, row, design, projectTitle)
      const name = sanitizeFileName(stem, extension) || `Certificate ${row.number}.${extension}`
      return claim(name, used)
    },
  }
}

/** Example for the settings screen, e.g. "Ananya Rao - Spring Hackathon.pdf". */
export function exampleFileName(options: FileNamerOptions & { row: FileNameRow }): string {
  return createFileNamer(options).next(options.row)
}

/** "Ana.pdf" as "Ana (2).pdf", still within MAX_FILE_NAME_BYTES. */
export function numberedName(name: string, n: number): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const suffix = ` (${n})${dot > 0 ? name.slice(dot) : ''}`
  return `${trimEnd(truncate(stem, MAX_FILE_NAME_BYTES - byteLength(suffix)))}${suffix}`
}

// Case-insensitive, since Windows and macOS file systems are.
function claim(name: string, used: Set<string>): string {
  let candidate = name
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = numberedName(name, n)
  used.add(candidate.toLowerCase())
  return candidate
}

function trimEnd(text: string): string {
  return text.replace(/[\s.]+$/u, '')
}

function byteLength(text: string): number {
  return encoder.encode(text).length
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** Cuts at a grapheme boundary so no letter or emoji is split. */
function truncate(text: string, maxBytes: number): string {
  if (byteLength(text) <= maxBytes) return text
  let out = ''
  let bytes = 0
  for (const { segment } of graphemes.segment(text)) {
    const size = byteLength(segment)
    if (bytes + size > maxBytes) break
    out += segment
    bytes += size
  }
  return out
}
