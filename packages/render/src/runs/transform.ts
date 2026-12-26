import type { TextTransform } from '../design/types.ts'

// Case mapping with a fixed locale so output is the same on every device.
// Scripts without case, such as Devanagari, pass through unchanged.
const LOCALE = 'en-US'
const LETTER = /[\p{L}\p{M}\p{N}'’]/u

/**
 * Applies a transform. `before` is the text that precedes `text` in the same element, so title
 * case can tell whether `text` starts inside a word.
 */
export function applyTransform(text: string, transform: TextTransform, before = ''): string {
  switch (transform) {
    case 'none':
      return text
    case 'upper':
      return text.toLocaleUpperCase(LOCALE)
    case 'lower':
      return text.toLocaleLowerCase(LOCALE)
    case 'title':
      return titleCase(text, before)
  }
}

function titleCase(text: string, before: string): string {
  let previous = [...before].at(-1) ?? ''
  let out = ''
  for (const char of text) {
    const startsWord = !LETTER.test(previous)
    out += startsWord ? char.toLocaleUpperCase(LOCALE) : char.toLocaleLowerCase(LOCALE)
    previous = char
  }
  return out
}
