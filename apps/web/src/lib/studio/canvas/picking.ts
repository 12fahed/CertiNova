import type { DesignDocument } from '@certinova/render'
import { expandGroups, groupMembers } from '@/lib/design/arrange.ts'
import {
  boundsOf,
  hitTestAll,
  rectsIntersect,
  type Point,
  type Rect,
} from '@/lib/design/geometry.ts'

export interface PickInput {
  readonly point: Point
  /** Shift: add or remove from the selection. */
  readonly additive: boolean
  /** Alt or Option: the next element down the stack under the pointer. */
  readonly cycle: boolean
  /** The group entered by double-click: its members are picked one by one. */
  readonly enteredGroup: string | null
}

export interface PickResult {
  readonly ids: readonly string[]
  /** The element the pointer is on, if any. */
  readonly target: string | null
  readonly enteredGroup: string | null
}

function unitFor(doc: DesignDocument, id: string, enteredGroup: string | null): string[] {
  const element = doc.elements.find((e) => e.id === id)
  if (element?.group !== undefined && element.group === enteredGroup) return [id]
  return groupMembers(doc, id)
}

/** What a click selects: the top visible unlocked element and its group. */
export function pick(
  doc: DesignDocument,
  selected: readonly string[],
  input: PickInput,
): PickResult {
  const stack = hitTestAll(doc, input.point)
  if (stack.length === 0) {
    return { ids: input.additive ? selected : [], target: null, enteredGroup: null }
  }
  let target = stack[0]!
  if (input.cycle) {
    const current = stack.findIndex((id) => selected.includes(id))
    target = stack[(current + 1) % stack.length]!
  }
  const element = doc.elements.find((e) => e.id === target)!
  const entered =
    input.enteredGroup !== null && element.group === input.enteredGroup ? input.enteredGroup : null
  const unit = unitFor(doc, target, entered)
  if (!input.additive) return { ids: unit, target, enteredGroup: entered }
  const all = unit.every((id) => selected.includes(id))
  const ids = all ? selected.filter((id) => !unit.includes(id)) : [...selected, ...unit]
  return { ids: [...new Set(ids)], target, enteredGroup: entered }
}

/** Double-click on a grouped element enters its group and picks just that element. */
export function enterGroup(doc: DesignDocument, point: Point): PickResult | null {
  const target = hitTestAll(doc, point)[0]
  if (!target) return null
  const element = doc.elements.find((e) => e.id === target)!
  if (element.group === undefined) return null
  return { ids: [target], target, enteredGroup: element.group }
}

/** Visible, unlocked elements whose rotated bounds touch the marquee, with their groups. */
export function marqueeSelect(
  doc: DesignDocument,
  rect: Rect,
  base: readonly string[] = [],
): string[] {
  const hits = doc.elements
    .filter((e) => !e.hidden && !e.locked && rectsIntersect(boundsOf(e), rect))
    .map((e) => e.id)
  const grouped = expandGroups(doc, hits).filter((id) => {
    const element = doc.elements.find((e) => e.id === id)!
    return !element.hidden && !element.locked
  })
  return [...new Set([...base, ...grouped])]
}

/** Ctrl or Cmd+A: every visible unlocked element. */
export function selectAllIds(doc: DesignDocument): string[] {
  return doc.elements.filter((e) => !e.locked && !e.hidden).map((e) => e.id)
}
