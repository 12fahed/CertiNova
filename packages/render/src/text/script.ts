import type { FontScript } from '@certinova/fonts'

const SCRIPTS = [
  'Latin',
  'Devanagari',
  'Greek',
  'Cyrillic',
  'Arabic',
  'Hebrew',
  'Bengali',
  'Gurmukhi',
  'Gujarati',
  'Oriya',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Sinhala',
  'Thai',
  'Han',
  'Hiragana',
  'Katakana',
  'Hangul',
] as const

const TESTS = SCRIPTS.map((name) => [name, new RegExp(`^\\p{Script=${name}}$`, 'u')] as const)
const NEUTRAL = /^[\p{Script=Common}\p{Script=Inherited}]$/u
const WHITESPACE = /^\s$/u

/** Unicode script name of a character, or null for Common and Inherited. */
export function scriptOf(char: string): string | null {
  if (NEUTRAL.test(char)) return null
  for (const [name, test] of TESTS) if (test.test(char)) return name
  return 'Unknown'
}

export function isWhitespace(char: string): boolean {
  return WHITESPACE.test(char) && char !== '\u00a0' && char !== '\u202f'
}

export function isNeutral(char: string): boolean {
  return NEUTRAL.test(char)
}

/** Which bundled fallback covers a script. Scripts without their own fallback use Latin's. */
export function fallbackScript(script: string): FontScript {
  return script === 'Devanagari' ? 'deva' : 'latn'
}
