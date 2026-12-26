import type { DesignDocument, Element, Run } from '@certinova/render'
import { addElements, type DocumentMutator } from './commands.ts'
import { newId, uniqueName } from './factories.ts'
import { roundPt } from './units.ts'

/** How far each paste or duplicate lands from the original, pt. */
export const PASTE_OFFSET = 10

/** Copied layers. Kept in memory for the studio only, never on the system clipboard. */
export interface ClipboardContent {
  readonly designId: string
  readonly elements: readonly Element[]
}

export function copyElements(
  doc: DesignDocument,
  designId: string,
  ids: readonly string[],
): ClipboardContent | null {
  const chosen = new Set(ids)
  const elements = doc.elements.filter((e) => chosen.has(e.id))
  return elements.length > 0 ? { designId, elements: structuredClone(elements) } : null
}

function runsFields(runs: readonly Run[] | undefined): string[] {
  return (runs ?? []).flatMap((run) => ('field' in run ? [run.field] : []))
}

/** Field keys an element reads. */
export function elementFields(element: Element): string[] {
  switch (element.type) {
    case 'text':
      return runsFields(element.runs)
    case 'qr':
      return runsFields(element.runs)
    case 'photo':
      return [element.field]
    case 'image':
      return []
  }
}

export interface PasteEdit {
  readonly mutator: DocumentMutator
  /** IDs of the new elements, to select. */
  readonly ids: readonly string[]
  /** Elements left out because the design lacks a field they use. */
  readonly skipped: number
}

/**
 * New copies of the clipboard's elements, `offset` pt down and right, on top of the paint order.
 * Element and group IDs are new; names stay unique. Elements whose fields this design does not
 * have are skipped.
 */
export function pasteElements(
  doc: DesignDocument,
  content: ClipboardContent,
  offset: number = PASTE_OFFSET,
): PasteEdit {
  const keys = new Set(doc.fields.map((f) => f.key))
  const usable = content.elements.filter((e) => elementFields(e).every((key) => keys.has(key)))
  const taken = [...doc.elements.map((e) => e.id), ...doc.elements.flatMap((e) => e.group ?? [])]
  const groupSizes = new Map<string, number>()
  for (const e of usable) {
    if (e.group) groupSizes.set(e.group, (groupSizes.get(e.group) ?? 0) + 1)
  }
  const groups = new Map<string, string>()
  let named = doc
  const copies = usable.map((source) => {
    const id = newId(taken)
    taken.push(id)
    const name = uniqueName(named, source.name)
    const { group, ...rest } = source
    let copy = {
      ...rest,
      id,
      name,
      x: roundPt(source.x + offset),
      y: roundPt(source.y + offset),
    } as Element
    if (group !== undefined && (groupSizes.get(group) ?? 0) > 1) {
      let next = groups.get(group)
      if (!next) {
        next = newId(taken)
        taken.push(next)
        groups.set(group, next)
      }
      copy = { ...copy, group: next }
    }
    named = { ...named, elements: [...named.elements, copy] }
    return copy
  })
  return {
    mutator: addElements(copies),
    ids: copies.map((e) => e.id),
    skipped: content.elements.length - usable.length,
  }
}

/** Studio-wide clipboard: copy in one design, paste in another while the app stays open. */
export interface StudioClipboard {
  content: ClipboardContent | null
  /** Pastes of the current content, so repeated pastes cascade. */
  pastes: number
}

export const studioClipboard: StudioClipboard = { content: null, pastes: 0 }
