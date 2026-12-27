import { ApiError, ErrorCode, badBody } from '../errors.ts'
import { readLimited } from './body.ts'

export type JsonObject = Readonly<Record<string, unknown>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// C0 and C1 controls, plus bidi overrides that can disguise text.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/

/** Reads a JSON object body, refusing anything larger than `maxBytes`. */
export async function readJsonObject(request: Request, maxBytes: number): Promise<JsonObject> {
  const bytes = await readLimited(request, maxBytes, () => tooLarge(maxBytes))
  const text = new TextDecoder().decode(bytes)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new ApiError(400, ErrorCode.InvalidJson, 'body is not valid JSON')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw badBody('body must be a JSON object')
  }
  return value as JsonObject
}

function tooLarge(maxBytes: number): ApiError {
  return new ApiError(413, ErrorCode.PayloadTooLarge, `body is larger than ${maxBytes} bytes`)
}

export function onlyKeys(body: JsonObject, allowed: readonly string[]): void {
  const extra = Object.keys(body).find((key) => !allowed.includes(key))
  if (extra !== undefined) throw badBody(`unknown field "${extra}"`)
}

export function requireString(body: JsonObject, key: string): string {
  const value = body[key]
  if (typeof value !== 'string') throw badBody(`"${key}" must be a string`)
  return value
}

export function optionalString(body: JsonObject, key: string): string | undefined {
  return body[key] === undefined || body[key] === null ? undefined : requireString(body, key)
}

/** Trimmed single-line text without control characters. */
export function requireText(body: JsonObject, key: string, maxLength: number): string {
  const value = requireString(body, key).trim()
  if (value.length === 0 || value.length > maxLength) {
    throw badBody(`"${key}" must be 1 to ${maxLength} characters`)
  }
  if (UNSAFE_TEXT.test(value)) throw badBody(`"${key}" contains control characters`)
  return value
}

export function requireInteger(body: JsonObject, key: string, min: number, max: number): number {
  const value = body[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw badBody(`"${key}" must be an integer from ${min} to ${max}`)
  }
  return value
}

export function requireEnum<T extends string>(
  body: JsonObject,
  key: string,
  values: readonly T[],
): T {
  const value = body[key]
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
    throw badBody(`"${key}" must be one of ${values.join(', ')}`)
  }
  return value as T
}

export function requireArray(body: JsonObject, key: string, min: number, max: number): unknown[] {
  const value = body[key]
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw badBody(`"${key}" must be an array of ${min} to ${max} items`)
  }
  return value
}

/** Team IDs are Supabase UUIDs. Lower-cased, so each team has one form. */
export function parseTeamId(value: string | undefined): string {
  const id = value?.toLowerCase()
  if (!id || !UUID.test(id)) throw new ApiError(404, ErrorCode.NotFound, 'unknown team')
  return id
}

export function isUuid(value: string): boolean {
  return UUID.test(value)
}
