import type { DesignDocument, Element } from '@certinova/render'

/** A row of the Layers list: a layer, or the header of a group with its members under it. */
export type LayerRow =
  | { readonly kind: 'element'; readonly element: Element; readonly depth: 0 | 1 }
  | { readonly kind: 'group'; readonly group: string; readonly members: readonly Element[] }

/** Top-first rows. A group shows where its top-most member is, with all its members below. */
export function layerRows(doc: DesignDocument): LayerRow[] {
  const rows: LayerRow[] = []
  const seen = new Set<string>()
  const top = [...doc.elements].reverse()
  for (const element of top) {
    if (element.group === undefined) {
      rows.push({ kind: 'element', element, depth: 0 })
      continue
    }
    if (seen.has(element.group)) continue
    seen.add(element.group)
    const members = top.filter((e) => e.group === element.group)
    if (members.length < 2) {
      rows.push({ kind: 'element', element, depth: 0 })
      continue
    }
    rows.push({ kind: 'group', group: element.group, members })
    for (const member of members) rows.push({ kind: 'element', element: member, depth: 1 })
  }
  return rows
}

export function rowIds(row: LayerRow): string[] {
  return row.kind === 'group' ? row.members.map((m) => m.id) : [row.element.id]
}

/** IDs of element rows from `from` to `to` in list order, for Shift-click. */
export function rangeBetween(rows: readonly LayerRow[], from: string, to: string): string[] {
  const ids = rows.flatMap((r) => (r.kind === 'element' ? [r.element.id] : []))
  const a = ids.indexOf(from)
  const b = ids.indexOf(to)
  if (a < 0 || b < 0) return [to]
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/**
 * Where a dragged block lands in paint order (an index among the layers not being dragged) when
 * dropped above or below `target` in the list.
 */
export function dropIndex(
  doc: DesignDocument,
  dragged: readonly string[],
  target: readonly string[],
  place: 'above' | 'below',
): number {
  const moving = new Set(dragged)
  const rest = doc.elements.filter((e) => !moving.has(e.id)).map((e) => e.id)
  const positions = target.map((id) => rest.indexOf(id)).filter((i) => i >= 0)
  if (positions.length === 0) return rest.length
  return place === 'above' ? Math.max(...positions) + 1 : Math.min(...positions)
}
