import type { FontRef, Run, TextElement } from '../design/types.ts'
import { formatDate } from './date-format.ts'
import { applyTransform } from './transform.ts'

/** Values of one row, by field key. A missing key counts as an empty value. */
export type RowValues = Readonly<Record<string, string>>

export interface SystemValues {
  readonly shortId: string
  readonly issueDate: Date
  readonly expiryDate?: Date | null
}

/** A piece of element text with its final style. */
export interface ResolvedSpan {
  readonly text: string
  readonly color: string
  readonly font: FontRef
}

export function resolveRun(run: Run, row: RowValues, system: SystemValues): string {
  if ('text' in run) return run.text
  if ('field' in run) return row[run.field] ?? ''
  switch (run.system) {
    case 'short-id':
      return system.shortId
    case 'issue-date':
      return formatDate(system.issueDate, run.format)
    case 'expiry-date':
      return system.expiryDate ? formatDate(system.expiryDate, run.format) : ''
  }
}

/** The text of a run list without styling, for example the payload of a plain QR code. */
export function resolveRunsText(
  runs: readonly Run[],
  row: RowValues,
  system: SystemValues,
): string {
  return runs.map((run) => resolveRun(run, row, system)).join('')
}

/** Resolves runs, merges run styles over the element style and applies the text transform. */
export function resolveTextSpans(
  element: TextElement,
  row: RowValues,
  system: SystemValues,
): ResolvedSpan[] {
  const spans: ResolvedSpan[] = []
  let before = ''
  for (const run of element.runs) {
    const raw = resolveRun(run, row, system)
    if (raw === '') continue
    const text = applyTransform(raw, element.style.transform, before)
    before += text
    spans.push({
      text,
      color: run.style?.color ?? element.style.color,
      font: { ...element.style.font, ...run.style?.font },
    })
  }
  return spans
}
