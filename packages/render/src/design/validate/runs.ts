import { RenderError, RenderErrorCode } from '../../errors.ts'
import { MAX_TEXT_CHARS } from '../limits.ts'
import type { DateFormat, Run, RunStyle, SystemValue } from '../types.ts'
import type { ParseContext } from './context.ts'
import { parsePartialFontRef } from './font.ts'
import { readColor } from './primitives.ts'
import { ObjectReader, invalid, pathOf, readArray } from './reader.ts'

export const DATE_FORMATS: readonly DateFormat[] = [
  'd MMMM yyyy',
  'MMMM d, yyyy',
  'dd/MM/yyyy',
  'MM/dd/yyyy',
  'yyyy-MM-dd',
]
const SYSTEM_VALUES: readonly SystemValue[] = ['short-id', 'issue-date', 'expiry-date']

/** Parses runs and enforces the literal text limit across all of them. */
export function parseRuns(value: unknown, path: string, context: ParseContext): Run[] {
  let chars = 0
  const runs = readArray(value, path).map((item, index) => {
    const run = parseRun(item, pathOf(path, index), context)
    if ('text' in run) chars += [...run.text].length
    return run
  })
  if (chars > MAX_TEXT_CHARS) {
    throw new RenderError(
      RenderErrorCode.DesignLimitExceeded,
      `at most ${MAX_TEXT_CHARS} characters of text allowed, got ${chars}`,
      path,
    )
  }
  return runs
}

function parseRun(value: unknown, path: string, context: ParseContext): Run {
  const run = ObjectReader.of(value, path, ['text', 'field', 'system', 'format', 'style'])
  const kinds = ['text', 'field', 'system'].filter((key) => run.has(key))
  if (kinds.length !== 1) throw invalid(path, 'a run has exactly one of text, field or system')
  const style = run.optional('style', (key) => parseRunStyle(run.raw(key), run.at(key)))
  const styled = style !== undefined ? { style } : {}
  if (kinds[0] !== 'system' && run.has('format')) {
    throw invalid(run.at('format'), 'format is only for system dates')
  }
  if (kinds[0] === 'text') return { text: run.string('text'), ...styled }
  if (kinds[0] === 'field') {
    const field = run.string('field')
    if (!context.fieldKeys.has(field)) {
      throw new RenderError(
        RenderErrorCode.DesignUnknownField,
        `no field with key "${field}"`,
        run.at('field'),
      )
    }
    return { field, ...styled }
  }
  const system = run.oneOf('system', SYSTEM_VALUES)
  const format = run.optional('format', (key) => run.oneOf(key, DATE_FORMATS))
  if (format !== undefined && system === 'short-id') {
    throw invalid(run.at('format'), 'format is only for system dates')
  }
  return { system, ...(format !== undefined && { format }), ...styled }
}

function parseRunStyle(value: unknown, path: string): RunStyle {
  const style = ObjectReader.of(value, path, ['color', 'font'])
  const color = style.optional('color', (key) => readColor(style, key))
  const font = style.optional('font', (key) => parsePartialFontRef(style.raw(key), style.at(key)))
  return { ...(color !== undefined && { color }), ...(font !== undefined && { font }) }
}
