import type { DesignDocument, Element, Field } from '@certinova/render'
import { hasDevanagari } from '@/lib/design/runs.ts'
import type { Notice } from '@/lib/studio/warnings.ts'
import type { ElementIssue, ScanResult } from './protocol.ts'

export interface ScanNoticeContext {
  fontName(family: string): string
  showRows(issue: ElementIssue): void
}

function fmt(pt: number): string {
  return `${Math.round(pt * 10) / 10} pt`
}

/** "name"/"names" for an element that shows the name field, otherwise "row"/"rows". */
function noun(element: Element | undefined, design: DesignDocument, count: number): string {
  const nameKey = design.fields.find((field) => field.role === 'name')?.key
  const names =
    nameKey !== undefined &&
    element?.type === 'text' &&
    element.runs.some((run) => 'field' in run && run.field === nameKey)
  const word = names ? 'name' : 'row'
  return `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`
}

/** The sentence for an issue, e.g. "3 names shrink below 43.5 pt". */
export function issueText(
  issue: ElementIssue,
  design: DesignDocument,
  fontName: (family: string) => string,
): string {
  const element = design.elements.find((e) => e.id === issue.elementId)
  const { count } = issue
  const one = count === 1
  const who = noun(element, design, count)
  switch (issue.kind) {
    case 'shrink':
      return `${who} ${one ? 'shrinks' : 'shrink'} below ${fmt(issue.threshold ?? 0)}`
    case 'overflow': {
      const verb = one ? "doesn't" : "don't"
      if (issue.minSize !== undefined) return `${who} ${verb} fit even at ${fmt(issue.minSize)}`
      return `${who} ${verb} fit in the box`
    }
    case 'fallback': {
      const font = issue.font
      if (!font) return `${who} ${one ? 'has' : 'have'} letters no font has — shown as boxes`
      const they = one ? 'it uses' : 'they use'
      if (hasDevanagari(issue.characters ?? '')) {
        const language = element?.type === 'text' && element.lang === 'mr' ? 'Marathi' : 'Hindi'
        return `${who} ${one ? 'needs' : 'need'} a ${language} font — ${they} ${fontName(font)}`
      }
      return `${who} ${one ? 'has' : 'have'} letters this font lacks — ${they} ${fontName(font)}`
    }
    case 'photo':
      return `${count.toLocaleString('en-US')} ${one ? 'row has' : 'rows have'} no matching photo`
  }
}

function tone(issue: ElementIssue): Notice['tone'] {
  if (issue.kind === 'photo') return 'info'
  if (issue.kind === 'fallback') return issue.font ? 'info' : 'warn'
  return 'warn'
}

export function issueKey(issue: ElementIssue): string {
  return `scan:${issue.kind}:${issue.elementId}:${issue.font ?? ''}`
}

/** Notices per element for the properties panel, each with "Show rows". */
export function scanNotices(
  result: ScanResult,
  design: DesignDocument,
  context: ScanNoticeContext,
): Map<string, Notice[]> {
  const notices = new Map<string, Notice[]>()
  for (const issue of result.issues) {
    const list = notices.get(issue.elementId) ?? []
    list.push({
      id: issueKey(issue),
      tone: tone(issue),
      text: issueText(issue, design, context.fontName),
      action: { label: 'Show rows', run: () => context.showRows(issue) },
    })
    notices.set(issue.elementId, list)
  }
  return notices
}

/** Rows counted once per issue: the header badge total. */
export function issueTotal(result: ScanResult | null): number {
  return result ? result.issues.reduce((sum, issue) => sum + issue.count, 0) : 0
}

function fieldKeys(element: Element): string[] {
  if (element.type === 'photo') return [element.field]
  if (element.type === 'image') return []
  return (element.runs ?? []).flatMap((run) => ('field' in run ? [run.field] : []))
}

/** "Course: no matching column — showing sample" on each element that shows the field. */
export function unmatchedNotices(
  design: DesignDocument,
  unmatched: readonly Field[],
): Map<string, Notice[]> {
  const notices = new Map<string, Notice[]>()
  if (unmatched.length === 0) return notices
  for (const element of design.elements) {
    const keys = fieldKeys(element)
    const list = unmatched
      .filter((field) => keys.includes(field.key))
      .map<Notice>((field) => ({
        id: `unmatched:${element.id}:${field.key}`,
        tone: 'info',
        text: unmatchedText(field),
      }))
    if (list.length > 0) notices.set(element.id, list)
  }
  return notices
}

export function unmatchedText(field: Field): string {
  return `${field.label || field.key}: no matching column — showing sample`
}

/** Joins notice maps, keeping each element's notices in order. */
export function mergeNotices(
  ...maps: ReadonlyMap<string, readonly Notice[]>[]
): Map<string, Notice[]> {
  const out = new Map<string, Notice[]>()
  for (const map of maps) {
    for (const [id, list] of map) out.set(id, [...(out.get(id) ?? []), ...list])
  }
  return out
}
