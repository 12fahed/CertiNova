import { invalid } from '../errors.ts'
import { uuidv7 } from '../ids.ts'
import type { JsonValue } from '../types.ts'

export interface Context {
  now(): number
  newId(): string
}

export interface ContextOptions {
  now?: () => number
  newId?: () => string
}

export function createContext(options: ContextOptions = {}): Context {
  const now = options.now ?? Date.now
  return { now, newId: options.newId ?? (() => uuidv7(now())) }
}

export const MAX_NAME_LENGTH = 200

export function requireName(value: unknown, what = 'Name'): string {
  if (typeof value !== 'string') throw invalid(`${what} must be text`)
  const name = value.trim()
  if (!name) throw invalid(`${what} must not be empty`)
  if (name.length > MAX_NAME_LENGTH) throw invalid(`${what} is longer than ${MAX_NAME_LENGTH}`)
  return name
}

export function toJson(value: JsonValue, what = 'Value'): string {
  let text: string | undefined
  try {
    text = JSON.stringify(value)
  } catch {
    text = undefined
  }
  if (typeof text !== 'string') throw invalid(`${what} is not valid JSON`)
  return text
}

export function fromJson<T = JsonValue>(text: string): T {
  return JSON.parse(text) as T
}

export function requireStringMap(value: unknown, what = 'Values'): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalid(`${what} must be an object`)
  }
  for (const item of Object.values(value)) {
    if (typeof item !== 'string') throw invalid(`${what} must hold only text`)
  }
  return value as Record<string, string>
}

export function pageClause(page: { offset?: number; limit?: number } = {}): {
  sql: string
  params: number[]
} {
  const limit = page.limit ?? -1
  const offset = page.offset ?? 0
  if (!Number.isInteger(limit) || !Number.isInteger(offset) || offset < 0) {
    throw invalid('Page offset and limit must be whole numbers')
  }
  return { sql: 'LIMIT ? OFFSET ?', params: [limit, offset] }
}

export function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

/** Splits long id lists so a statement stays under SQLite's parameter limit. */
export function chunks<T>(items: readonly T[], size = 500): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
