import type { DesignDocument, Element } from '@certinova/render'
import type { DocumentMutator } from './commands.ts'
import { newId } from './factories.ts'
import { boundsOf, unionRects, type Rect } from './geometry.ts'
import { roundPt } from './units.ts'

export type AlignKind = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export type DistributeAxis = 'horizontal' | 'vertical'
export type ReorderKind = 'forward' | 'backward' | 'front' | 'back'

/** All members of the groups `ids` touch, plus the ungrouped `ids`, in paint order. */
export function expandGroups(doc: DesignDocument, ids: Iterable<string>): string[] {
  const wanted = new Set(ids)
  const groups = new Set<string>()
  for (const element of doc.elements) {
    if (wanted.has(element.id) && element.group) groups.add(element.group)
  }
  return doc.elements
    .filter((e) => wanted.has(e.id) || (e.group !== undefined && groups.has(e.group)))
    .map((e) => e.id)
}

/** The element and its group mates. */
export function groupMembers(doc: DesignDocument, id: string): string[] {
  return expandGroups(doc, [id])
}

export function selectedElements(doc: DesignDocument, ids: Iterable<string>): Element[] {
  const wanted = new Set(ids)
  return doc.elements.filter((element) => wanted.has(element.id))
}

/**
 * Groups whose members are all in `ids` count as one unit, so aligning keeps a group's layout.
 * Everything else is a unit of its own.
 */
export function arrangeUnits(doc: DesignDocument, ids: readonly string[]): string[][] {
  const chosen = selectedElements(doc, ids)
  const chosenIds = new Set(chosen.map((e) => e.id))
  const units = new Map<string, string[]>()
  for (const element of chosen) {
    const whole =
      element.group !== undefined &&
      doc.elements.every((e) => e.group !== element.group || chosenIds.has(e.id))
    const key = whole ? `g:${element.group}` : `e:${element.id}`
    units.set(key, [...(units.get(key) ?? []), element.id])
  }
  return [...units.values()]
}

export function unitBounds(doc: DesignDocument, ids: readonly string[]): Rect | null {
  return unionRects(selectedElements(doc, ids).map(boundsOf))
}

/** Moves elements by (dx, dy) pt. */
export function moveElements(ids: readonly string[], dx: number, dy: number): DocumentMutator {
  if (dx === 0 && dy === 0) return (doc) => doc
  const moving = new Set(ids)
  return (doc) => ({
    ...doc,
    elements: doc.elements.map((e) =>
      moving.has(e.id) ? { ...e, x: roundPt(e.x + dx), y: roundPt(e.y + dy) } : e,
    ),
  })
}

function offsets(doc: DesignDocument, units: string[][], delta: (r: Rect) => [number, number]) {
  const moves = new Map<string, [number, number]>()
  for (const unit of units) {
    const bounds = unitBounds(doc, unit)
    if (!bounds) continue
    const d = delta(bounds)
    for (const id of unit) moves.set(id, d)
  }
  return moves
}

function applyOffsets(moves: Map<string, [number, number]>): DocumentMutator {
  return (doc) => {
    let changed = false
    const elements = doc.elements.map((e) => {
      const d = moves.get(e.id)
      if (!d || (Math.abs(d[0]) < 1e-9 && Math.abs(d[1]) < 1e-9)) return e
      changed = true
      return { ...e, x: roundPt(e.x + d[0]), y: roundPt(e.y + d[1]) }
    })
    return changed ? { ...doc, elements } : doc
  }
}

/**
 * Aligns the selection's units to each other, or to the page when there is one unit, using the
 * rotated bounds of each element.
 */
export function alignElements(ids: readonly string[], kind: AlignKind): DocumentMutator {
  return (doc) => {
    const units = arrangeUnits(doc, ids).filter((unit) => unit.length > 0)
    if (units.length === 0) return doc
    const target =
      units.length === 1
        ? { x: 0, y: 0, width: doc.page.width, height: doc.page.height }
        : unitBounds(doc, units.flat())!
    const moves = offsets(doc, units, (b) => {
      switch (kind) {
        case 'left':
          return [target.x - b.x, 0]
        case 'center':
          return [target.x + target.width / 2 - (b.x + b.width / 2), 0]
        case 'right':
          return [target.x + target.width - (b.x + b.width), 0]
        case 'top':
          return [0, target.y - b.y]
        case 'middle':
          return [0, target.y + target.height / 2 - (b.y + b.height / 2)]
        case 'bottom':
          return [0, target.y + target.height - (b.y + b.height)]
      }
    })
    return applyOffsets(moves)(doc)
  }
}

/** Equal gaps between three or more units; the outer two stay where they are. */
export function distributeElements(ids: readonly string[], axis: DistributeAxis): DocumentMutator {
  return (doc) => {
    const horizontal = axis === 'horizontal'
    const units = arrangeUnits(doc, ids)
      .map((unit) => ({ unit, bounds: unitBounds(doc, unit)! }))
      .filter((u) => u.bounds)
    if (units.length < 3) return doc
    const start = (r: Rect) => (horizontal ? r.x : r.y)
    const size = (r: Rect) => (horizontal ? r.width : r.height)
    const centre = (r: Rect) => start(r) + size(r) / 2
    units.sort((a, b) => centre(a.bounds) - centre(b.bounds))
    const first = units[0]!.bounds
    const last = units.at(-1)!.bounds
    const span = start(last) + size(last) - start(first)
    const used = units.reduce((sum, u) => sum + size(u.bounds), 0)
    const gap = (span - used) / (units.length - 1)
    const moves = new Map<string, [number, number]>()
    let cursor = start(first)
    for (const { unit, bounds } of units) {
      const d = cursor - start(bounds)
      for (const id of unit) moves.set(id, horizontal ? [d, 0] : [0, d])
      cursor += size(bounds) + gap
    }
    return applyOffsets(moves)(doc)
  }
}

/** Paint order changes. Moving forward goes towards the top of the Layers list. */
export function reorderElements(ids: readonly string[], kind: ReorderKind): DocumentMutator {
  const moving = new Set(ids)
  return (doc) => {
    const elements = [...doc.elements]
    if (!elements.some((e) => moving.has(e.id))) return doc
    if (kind === 'front' || kind === 'back') {
      const picked = elements.filter((e) => moving.has(e.id))
      const rest = elements.filter((e) => !moving.has(e.id))
      const next = kind === 'front' ? [...rest, ...picked] : [...picked, ...rest]
      return sameOrder(doc.elements, next) ? doc : { ...doc, elements: next }
    }
    if (kind === 'forward') {
      for (let i = elements.length - 2; i >= 0; i--) {
        if (moving.has(elements[i]!.id) && !moving.has(elements[i + 1]!.id)) swap(elements, i)
      }
    } else {
      for (let i = 1; i < elements.length; i++) {
        if (moving.has(elements[i]!.id) && !moving.has(elements[i - 1]!.id)) swap(elements, i - 1)
      }
    }
    return sameOrder(doc.elements, elements) ? doc : { ...doc, elements }
  }
}

function swap(list: Element[], i: number): void {
  const a = list[i]!
  list[i] = list[i + 1]!
  list[i + 1] = a
}

function sameOrder(a: readonly Element[], b: readonly Element[]): boolean {
  return a.length === b.length && a.every((e, i) => e === b[i])
}

/**
 * Moves `ids` as one block so it starts at `index` in paint order among the other elements
 * (0 = bottom). The Layers list drags with it.
 */
export function moveElementsTo(ids: readonly string[], index: number): DocumentMutator {
  const moving = new Set(ids)
  return (doc) => {
    const picked = doc.elements.filter((e) => moving.has(e.id))
    if (picked.length === 0) return doc
    const rest = doc.elements.filter((e) => !moving.has(e.id))
    const at = Math.max(0, Math.min(rest.length, index))
    const next = [...rest.slice(0, at), ...picked, ...rest.slice(at)]
    return sameOrder(doc.elements, next) ? doc : { ...doc, elements: next }
  }
}

export type GroupResult = { ok: true; group: string } | { ok: false; reason: string }

export function canGroup(doc: DesignDocument, ids: readonly string[]): GroupResult {
  const chosen = selectedElements(doc, ids)
  if (chosen.length < 2) return { ok: false, reason: 'Select two or more layers to group them.' }
  const taken = [...doc.elements.map((e) => e.id), ...doc.elements.flatMap((e) => e.group ?? [])]
  return { ok: true, group: newId(taken) }
}

/** One new group for the elements. Members of other groups move into it. */
export function groupElements(ids: readonly string[], group: string): DocumentMutator {
  const members = new Set(ids)
  return (doc) => ({
    ...doc,
    elements: doc.elements.map((e) => (members.has(e.id) ? { ...e, group } : e)),
  })
}

/** Removes the groups `ids` belong to; all their members become single layers. */
export function ungroupElements(ids: readonly string[]): DocumentMutator {
  return (doc) => {
    const groups = new Set(selectedElements(doc, ids).flatMap((e) => e.group ?? []))
    if (groups.size === 0) return doc
    return {
      ...doc,
      elements: doc.elements.map((e) => {
        if (e.group === undefined || !groups.has(e.group)) return e
        const { group: _group, ...rest } = e
        return rest as Element
      }),
    }
  }
}

export function setFlag(
  ids: readonly string[],
  flag: 'locked' | 'hidden',
  value: boolean,
): DocumentMutator {
  const chosen = new Set(ids)
  return (doc) => {
    if (!doc.elements.some((e) => chosen.has(e.id) && e[flag] !== value)) return doc
    return {
      ...doc,
      elements: doc.elements.map((e) => (chosen.has(e.id) ? { ...e, [flag]: value } : e)),
    }
  }
}
