import { DATE_FORMATS } from '@certinova/render'
import type {
  DateFormat,
  FieldRun,
  FontRef,
  Run,
  RunStyle,
  SystemRun,
  SystemValue,
  TextLang,
} from '@certinova/render'

/**
 * Text runs as the studio's run editor sees them: literal text, plus fields and system values as
 * chips that count as one character. Offsets are UTF-16 units, as in the DOM.
 */
export type Chip = FieldRun | SystemRun

export function isChip(run: Run): run is Chip {
  return !('text' in run)
}

export function runLength(run: Run): number {
  return 'text' in run ? run.text.length : 1
}

export function runsLength(runs: readonly Run[]): number {
  return runs.reduce((sum, run) => sum + runLength(run), 0)
}

function styleKey(style: RunStyle | undefined): string {
  if (!style) return ''
  const font = style.font ?? {}
  return JSON.stringify([style.color, font.family, font.weight, font.italic])
}

export function sameStyle(a: RunStyle | undefined, b: RunStyle | undefined): boolean {
  return styleKey(a) === styleKey(b)
}

function withStyle<T extends Run>(run: T, style: RunStyle | undefined): T {
  const { style: _old, ...rest } = run
  return (style && styleKey(style) !== '' ? { ...rest, style } : rest) as T
}

/** Joins neighbouring text runs of the same style and drops empty ones. */
export function normalizeRuns(runs: readonly Run[]): Run[] {
  const result: Run[] = []
  for (const run of runs) {
    if ('text' in run && run.text === '') continue
    const last = result.at(-1)
    if (last && 'text' in last && 'text' in run && sameStyle(last.style, run.style)) {
      result[result.length - 1] = withStyle({ text: last.text + run.text }, last.style)
    } else {
      result.push(run)
    }
  }
  return result
}

/** Runs before and after `offset`. A chip is never split. */
export function splitRuns(runs: readonly Run[], offset: number): [Run[], Run[]] {
  const before: Run[] = []
  const after: Run[] = []
  let at = 0
  for (const run of runs) {
    const length = runLength(run)
    if (at + length <= offset) before.push(run)
    else if (at >= offset) after.push(run)
    else if ('text' in run) {
      const cut = offset - at
      before.push(withStyle({ text: run.text.slice(0, cut) }, run.style))
      after.push(withStyle({ text: run.text.slice(cut) }, run.style))
    } else after.push(run)
    at += length
  }
  return [before, after]
}

export function sliceRuns(runs: readonly Run[], start: number, end: number): Run[] {
  return splitRuns(splitRuns(runs, end)[0], start)[1]
}

/** Replaces `start`–`end` with `insert`. */
export function replaceRange(
  runs: readonly Run[],
  start: number,
  end: number,
  insert: readonly Run[],
): Run[] {
  const [before] = splitRuns(runs, start)
  const [, after] = splitRuns(runs, end)
  return normalizeRuns([...before, ...insert, ...after])
}

/** Typed text takes the style of the run before it, as editors do. */
export function insertText(runs: readonly Run[], at: number, text: string): Run[] {
  const [before, after] = splitRuns(runs, at)
  const previous = before.at(-1)
  const style = previous && 'text' in previous ? previous.style : undefined
  return normalizeRuns([...before, withStyle({ text }, style), ...after])
}

/** A style change for part of a text. `null` removes the override, so the element style shows. */
export interface StylePatch {
  readonly color?: string | null
  readonly family?: string | null
  readonly weight?: number | null
  readonly italic?: boolean | null
}

export function patchStyle(style: RunStyle | undefined, patch: StylePatch): RunStyle | undefined {
  const font: Partial<FontRef> = { ...style?.font }
  let color = style?.color
  if (patch.color !== undefined) color = patch.color ?? undefined
  for (const key of ['family', 'weight', 'italic'] as const) {
    const value = patch[key]
    if (value === undefined) continue
    if (value === null) delete font[key]
    else (font as Record<string, unknown>)[key] = value
  }
  const next: RunStyle = {
    ...(color !== undefined && { color }),
    ...(Object.keys(font).length > 0 && { font }),
  }
  return Object.keys(next).length > 0 ? next : undefined
}

/** Applies a style change to `start`–`end`; chips in the range take it too. */
export function styleRange(
  runs: readonly Run[],
  start: number,
  end: number,
  patch: StylePatch,
): Run[] {
  if (end <= start) return [...runs]
  const [before, rest] = splitRuns(runs, start)
  const [inside, after] = splitRuns(rest, end - start)
  const styled = inside.map((run) => withStyle(run, patchStyle(run.style, patch)))
  return normalizeRuns([...before, ...styled, ...after])
}

/** The run style that covers all of `start`–`end`, per property; `undefined` where it varies. */
export function rangeStyle(
  runs: readonly Run[],
  start: number,
  end: number,
): { color?: string; family?: string; weight?: number; italic?: boolean } {
  const inside =
    end > start ? sliceRuns(runs, start, end) : sliceRuns(runs, Math.max(0, start - 1), start)
  const pick = <T>(get: (style: RunStyle | undefined) => T | undefined): T | undefined => {
    const values = new Set(inside.map((run) => get(run.style)))
    return values.size === 1 ? [...values][0] : undefined
  }
  const color = pick((s) => s?.color)
  const family = pick((s) => s?.font?.family)
  const weight = pick((s) => s?.font?.weight)
  const italic = pick((s) => s?.font?.italic)
  return {
    ...(color !== undefined && { color }),
    ...(family !== undefined && { family }),
    ...(weight !== undefined && { weight }),
    ...(italic !== undefined && { italic }),
  }
}

export const SYSTEM_LABELS: Readonly<Record<SystemValue, string>> = {
  'short-id': 'Short ID',
  'issue-date': 'Issue date',
  'expiry-date': 'Expiry date',
}

/**
 * A plain-text form of runs, for tests and simple inputs: `{key}` is a field, `{@issue-date}` a
 * system value (`{@issue-date|dd/MM/yyyy}` with a format), `{{` and `}}` are literal braces.
 * Run styles are not kept.
 */
export function runsToTemplate(runs: readonly Run[]): string {
  return runs
    .map((run) => {
      if ('text' in run) return run.text.replaceAll('{', '{{').replaceAll('}', '}}')
      if ('field' in run) return `{${run.field}}`
      return `{@${run.system}${run.format ? `|${run.format}` : ''}}`
    })
    .join('')
}

const SYSTEM_VALUES = new Set<string>(['short-id', 'issue-date', 'expiry-date'])
const FORMATS = new Set<string>(DATE_FORMATS)

/** Parses `runsToTemplate` output. Unknown fields and values stay as literal text. */
export function templateToRuns(template: string, fieldKeys: Iterable<string>): Run[] {
  const keys = new Set(fieldKeys)
  const runs: Run[] = []
  let text = ''
  const flush = () => {
    if (text) runs.push({ text })
    text = ''
  }
  for (let i = 0; i < template.length; i++) {
    const char = template[i]!
    if ((char === '{' || char === '}') && template[i + 1] === char) {
      text += char
      i++
      continue
    }
    if (char !== '{') {
      text += char
      continue
    }
    const close = template.indexOf('}', i + 1)
    const body = close < 0 ? '' : template.slice(i + 1, close)
    const chip = chipFor(body, keys)
    if (!chip) {
      text += char
      continue
    }
    flush()
    runs.push(chip)
    i = close
  }
  flush()
  return normalizeRuns(runs)
}

function chipFor(body: string, keys: Set<string>): Chip | null {
  if (body.startsWith('@')) {
    const [system, format] = body.slice(1).split('|')
    if (!system || !SYSTEM_VALUES.has(system)) return null
    if (format !== undefined && (!FORMATS.has(format) || system === 'short-id')) return null
    return { system: system as SystemValue, ...(format ? { format: format as DateFormat } : {}) }
  }
  return keys.has(body) ? { field: body } : null
}

const DEVANAGARI = /\p{Script=Devanagari}/u

export function hasDevanagari(text: string): boolean {
  return DEVANAGARI.test(text)
}

/**
 * The language the text looks like it is in, when it differs from `current`: Devanagari suggests
 * Hindi (Marathi stays), Latin-only text suggests English.
 */
export function suggestLang(text: string, current: TextLang): TextLang | null {
  if (!text.trim()) return null
  if (hasDevanagari(text)) return current === 'en' ? 'hi' : null
  return current === 'en' ? null : 'en'
}
