import { RenderError, RenderErrorCode } from '../../errors.ts'

export interface NumberRule {
  min?: number
  max?: number
  /** The value must be greater than `min`, not equal. */
  exclusiveMin?: boolean
  integer?: boolean
}

export interface StringRule {
  minLength?: number
  maxLength?: number
}

export function pathOf(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`
  return parent ? `${parent}.${key}` : key
}

export function invalid(path: string, message: string): RenderError {
  return new RenderError(RenderErrorCode.DesignInvalidValue, message, path)
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function readArray(value: unknown, path: string, max?: number): unknown[] {
  if (!Array.isArray(value)) throw invalid(path, 'expected an array')
  if (max !== undefined && value.length > max) {
    throw new RenderError(
      RenderErrorCode.DesignLimitExceeded,
      `at most ${max} items allowed, got ${value.length}`,
      path,
    )
  }
  return value
}

export function checkNumber(value: unknown, path: string, rule: NumberRule = {}): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(path, 'expected a number')
  if (rule.integer && !Number.isInteger(value)) throw invalid(path, 'expected an integer')
  const belowMin =
    rule.min !== undefined && (rule.exclusiveMin ? value <= rule.min : value < rule.min)
  if (belowMin || (rule.max !== undefined && value > rule.max)) {
    const low = rule.min === undefined ? '' : `${rule.exclusiveMin ? '>' : '>='} ${rule.min}`
    const high = rule.max === undefined ? '' : `<= ${rule.max}`
    throw new RenderError(
      RenderErrorCode.DesignOutOfRange,
      `expected ${[low, high].filter(Boolean).join(' and ')}, got ${value}`,
      path,
    )
  }
  return value
}

/** Reads one JSON object and rejects keys outside `keys`. */
export class ObjectReader {
  private constructor(
    readonly path: string,
    private readonly value: Record<string, unknown>,
  ) {}

  static of(value: unknown, path: string, keys: readonly string[]): ObjectReader {
    if (!isPlainObject(value)) {
      const code = path ? RenderErrorCode.DesignInvalidValue : RenderErrorCode.DesignNotObject
      throw new RenderError(code, 'expected an object', path)
    }
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) {
        throw new RenderError(RenderErrorCode.DesignUnknownKey, `unknown key "${key}"`, path)
      }
    }
    return new ObjectReader(path, value)
  }

  at(key: string): string {
    return pathOf(this.path, key)
  }

  has(key: string): boolean {
    return Object.hasOwn(this.value, key)
  }

  raw(key: string): unknown {
    if (!this.has(key)) {
      throw new RenderError(RenderErrorCode.DesignMissingKey, `missing key "${key}"`, this.path)
    }
    return this.value[key]
  }

  number(key: string, rule?: NumberRule): number {
    return checkNumber(this.raw(key), this.at(key), rule)
  }

  boolean(key: string): boolean {
    const value = this.raw(key)
    if (typeof value !== 'boolean') throw invalid(this.at(key), 'expected true or false')
    return value
  }

  string(key: string, rule: StringRule = {}): string {
    const value = this.raw(key)
    if (typeof value !== 'string') throw invalid(this.at(key), 'expected a string')
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      throw invalid(this.at(key), `expected at least ${rule.minLength} characters`)
    }
    if (rule.maxLength !== undefined && value.length > rule.maxLength) {
      throw new RenderError(
        RenderErrorCode.DesignLimitExceeded,
        `expected at most ${rule.maxLength} characters`,
        this.at(key),
      )
    }
    return value
  }

  oneOf<T extends string>(key: string, values: readonly T[]): T {
    const value = this.raw(key)
    if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
      throw invalid(this.at(key), `expected one of ${values.join(', ')}`)
    }
    return value as T
  }

  literal<T extends string | number>(key: string, expected: T): T {
    const value = this.raw(key)
    if (value !== expected) throw invalid(this.at(key), `expected ${JSON.stringify(expected)}`)
    return expected
  }

  /** Reads the key with `read` when present. */
  optional<T>(key: string, read: (key: string) => T): T | undefined {
    return this.has(key) ? read(key) : undefined
  }
}
