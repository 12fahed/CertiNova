import {
  resolveRunsText,
  type DesignDocument,
  type Element,
  type LayoutResult,
  type RowValues,
  type SystemValues,
  type TextElement,
} from '@certinova/render'
import type { ElementIssue, IssueKind, RowHit, ScanResult } from './protocol.ts'

/**
 * A row "shrinks a lot" when its text is drawn below 75% of the element's set size. Rows that do
 * not fit even at the minimum count as overflow instead, never as both.
 */
export const SHRINK_RATIO = 0.75
/** Rows kept per issue for the "Show rows" sheet. Counts stay exact. */
export const MAX_HITS = 500
const MAX_CHARACTERS = 40
const EPSILON = 1e-6

const WHITE = { kind: 'color', color: '#FFFFFF' } as const

function dependsOnRow(element: Element): boolean {
  if (element.hidden) return false
  if (element.type === 'photo') return true
  return element.type === 'text' && element.runs.some((run) => 'field' in run)
}

/**
 * The part of a design the scan lays out: visible text with fields, and photos. Static text,
 * images, QR codes and the template are the same in every row.
 */
export function scanDesign(design: DesignDocument): DesignDocument {
  return {
    ...design,
    page: { ...design.page, background: WHITE },
    elements: design.elements.filter(dependsOnRow),
  }
}

export function shrinkThreshold(element: TextElement): number {
  return element.style.size * SHRINK_RATIO
}

function shrinks(element: TextElement): boolean {
  return element.fit === 'shrink' || element.fit === 'wrap-shrink'
}

interface Bucket {
  elementId: string
  kind: IssueKind
  count: number
  hits: RowHit[]
  threshold?: number
  minSize?: number
  font?: string | null
  characters?: Set<string>
}

export interface ScanCollector {
  /** Adds one row's layout of `scanDesign(design)`. */
  add(row: number, name: string, values: RowValues, result: LayoutResult): void
  result(rows: number): ScanResult
}

/** Turns per-row layout reports into issues per element, in element order. */
export function createScanCollector(design: DesignDocument, system: SystemValues): ScanCollector {
  const texts = design.elements.filter((e): e is TextElement => e.type === 'text' && !e.hidden)
  const order = new Map(design.elements.map((element, i) => [element.id, i]))
  const buckets = new Map<string, Bucket>()

  function bucket(elementId: string, kind: IssueKind, extra: Partial<Bucket> = {}): Bucket {
    const key = `${kind}:${elementId}:${extra.font ?? ''}`
    let entry = buckets.get(key)
    if (!entry) {
      entry = { elementId, kind, count: 0, hits: [], ...extra }
      buckets.set(key, entry)
    }
    return entry
  }

  function hit(entry: Bucket, row: RowHit): void {
    entry.count++
    if (entry.hits.length < MAX_HITS) entry.hits.push(row)
  }

  return {
    add(row, name, values, result) {
      const { scene, report } = result
      for (const element of texts) {
        const op = scene.ops.find((o) => o.id === element.id && o.kind === 'text')
        const size = op?.kind === 'text' ? (op.runs[0]?.size ?? null) : null
        const overflow = report.overflows.find((o) => o.elementId === element.id)
        const fallbacks = report.fallbacks.filter((f) => f.elementId === element.id)
        const threshold = shrinkThreshold(element)
        const shrunk = !overflow && size !== null && shrinks(element) && size < threshold - EPSILON
        if (!overflow && !shrunk && fallbacks.length === 0) continue

        const value = resolveRunsText(element.runs, values, system)
        if (overflow) {
          const extra = shrinks(element) ? { minSize: element.minSize } : {}
          hit(bucket(element.id, 'overflow', extra), { row, name, value, size: overflow.size })
        }
        if (shrunk) hit(bucket(element.id, 'shrink', { threshold }), { row, name, value, size })
        for (const fallback of fallbacks) {
          const entry = bucket(element.id, 'fallback', { font: fallback.font })
          entry.characters ??= new Set()
          for (const char of fallback.characters) {
            if (entry.characters.size < MAX_CHARACTERS) entry.characters.add(char)
          }
          hit(entry, { row, name, value, size })
        }
      }
      for (const missing of report.missingPhotos) {
        hit(bucket(missing.elementId, 'photo'), { row, name, value: missing.value, size: null })
      }
    },
    result(rows) {
      const kinds: IssueKind[] = ['overflow', 'shrink', 'fallback', 'photo']
      const issues: ElementIssue[] = [...buckets.values()]
        .sort(
          (a, b) =>
            (order.get(a.elementId) ?? 0) - (order.get(b.elementId) ?? 0) ||
            kinds.indexOf(a.kind) - kinds.indexOf(b.kind),
        )
        .map(({ characters, ...rest }) => ({
          ...rest,
          ...(characters && { characters: [...characters].join('') }),
        }))
      return { rows, issues }
    },
  }
}
