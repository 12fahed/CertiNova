import { scriptOf } from './script.ts'

export interface SpanRange {
  readonly start: number
  readonly end: number
  readonly span: number
}

/** A stretch of text with one style span and one script. Offsets are UTF-16. */
export interface Item {
  readonly start: number
  readonly end: number
  readonly span: number
  readonly script: string
}

const COMMON = 'Common'

/**
 * Splits text by span and by script. Common and inherited characters (spaces, digits,
 * punctuation, marks) join the run before them, or the next run at the start of the text.
 */
export function itemize(text: string, spans: readonly SpanRange[]): Item[] {
  const scripts = resolveScripts(text)
  const items: Item[] = []
  for (const span of spans) {
    let start = span.start
    for (let i = span.start; i < span.end;) {
      const script = scripts[i] ?? COMMON
      let next = i + 1
      while (next < span.end && scripts[next] === undefined) next++
      if (next >= span.end || scripts[next] !== script) {
        items.push({ start, end: next, span: span.span, script })
        start = next
      }
      i = next
    }
  }
  return items
}

// Script per UTF-16 offset; only the first unit of each code point gets an entry.
function resolveScripts(text: string): (string | undefined)[] {
  const out: (string | undefined)[] = new Array(text.length)
  const pending: number[] = []
  let current: string | null = null
  for (let i = 0; i < text.length;) {
    const char = String.fromCodePoint(text.codePointAt(i) ?? 0)
    const script = scriptOf(char)
    if (script === null) {
      if (current === null) pending.push(i)
      else out[i] = current
    } else {
      current = script
      out[i] = script
      for (const at of pending.splice(0)) out[at] = script
    }
    i += char.length
  }
  for (const at of pending) out[at] = COMMON
  return out
}
