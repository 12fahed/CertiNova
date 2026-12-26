/** What the studio previews: each field's sample, or one row of a recipient list. */
export type PreviewPosition =
  | { readonly kind: 'sample' }
  | { readonly kind: 'row'; readonly listId: string; readonly index: number }

export const SAMPLE_POSITION: PreviewPosition = { kind: 'sample' }

/** Index `delta` rows away, kept inside the list. */
export function stepRow(index: number, count: number, delta: number): number {
  if (count <= 0) return 0
  return Math.min(count - 1, Math.max(0, index + delta))
}

/** A typed row number (1-based) as an index, or null when it is not a row of the list. */
export function parseRowNumber(input: string, count: number): number | null {
  const text = input.trim()
  if (!/^\d+$/u.test(text)) return null
  const number = Number(text)
  return number >= 1 && number <= count ? number - 1 : null
}

function fold(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase('en-US').trim()
}

/**
 * Rows whose label contains the query, case-insensitive. Labels that start with it come first,
 * then row order.
 */
export function searchRows(labels: readonly string[], query: string, limit = 8): number[] {
  const needle = fold(query)
  if (!needle) return []
  const starts: number[] = []
  const contains: number[] = []
  for (const [index, label] of labels.entries()) {
    const at = fold(label).indexOf(needle)
    if (at === 0) starts.push(index)
    else if (at > 0) contains.push(index)
    if (starts.length >= limit) break
  }
  return [...starts, ...contains].slice(0, limit)
}

/** "Row 14 of 312 · Venkataraghavan S." */
export function rowCaption(index: number, count: number, label: string): string {
  const position = `Row ${index + 1} of ${count.toLocaleString('en-US')}`
  return label ? `${position} · ${label}` : position
}

/** The preview position per design for this page session. Not saved. */
export interface PositionMemory {
  get(designId: string): PreviewPosition
  set(designId: string, position: PreviewPosition): void
}

export function createPositionMemory(): PositionMemory {
  const positions = new Map<string, PreviewPosition>()
  return {
    get: (designId) => positions.get(designId) ?? SAMPLE_POSITION,
    set(designId, position) {
      if (position.kind === 'sample') positions.delete(designId)
      else positions.set(designId, position)
    },
  }
}

/** Shared by every studio opened in this tab. */
export const sessionPositions: PositionMemory = createPositionMemory()
