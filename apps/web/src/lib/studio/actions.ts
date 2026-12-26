import type { DesignDocument } from '@certinova/render'
import {
  alignElements,
  canGroup,
  distributeElements,
  groupElements,
  moveElements,
  moveElementsTo,
  reorderElements,
  selectedElements,
  setFlag,
  ungroupElements,
  type AlignKind,
  type DistributeAxis,
  type ReorderKind,
} from '@/lib/design/arrange.ts'
import {
  copyElements,
  PASTE_OFFSET,
  pasteElements,
  studioClipboard,
  type StudioClipboard,
} from '@/lib/design/clipboard.ts'
import { removeElements, updateElement, type DocumentMutator } from '@/lib/design/commands.ts'
import { selectAllIds } from './canvas/picking.ts'
import type { EditOptions } from './history.ts'
import type { Selection } from './selection.ts'

export interface ActionHost {
  readonly designId: string
  document(): DesignDocument | null
  readonly selection: Selection
  edit(mutator: DocumentMutator, options: EditOptions): boolean
  /** A short status message, e.g. after a paste skipped layers. */
  tell(message: string): void
}

/** Studio commands on the current selection, shared by shortcuts, menus and panels. */
export interface StudioActions {
  selectAll(): void
  clearSelection(): void
  remove(): boolean
  duplicate(): boolean
  copy(): boolean
  cut(): boolean
  paste(): boolean
  group(): boolean
  ungroup(): boolean
  align(kind: AlignKind): boolean
  distribute(axis: DistributeAxis): boolean
  reorder(kind: ReorderKind, ids?: readonly string[]): boolean
  /** Drag in the Layers list: `index` in paint order among the other layers. */
  moveTo(ids: readonly string[], index: number): boolean
  setLocked(ids: readonly string[], locked: boolean): boolean
  setHidden(ids: readonly string[], hidden: boolean): boolean
  rename(id: string, name: string): boolean
  /** Arrow keys: pt. Repeats while the key is held merge into one undo step. */
  nudge(dx: number, dy: number): boolean
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

export function createStudioActions(
  host: ActionHost,
  clipboard: StudioClipboard = studioClipboard,
): StudioActions {
  const ids = () => host.selection.ids.value
  /** Selected layers that may move: locked ones stay put. */
  const unlocked = (doc: DesignDocument) =>
    selectedElements(doc, ids())
      .filter((e) => !e.locked)
      .map((e) => e.id)
  const label = (doc: DesignDocument, chosen: readonly string[]) => {
    if (chosen.length !== 1) return plural(chosen.length, 'layer')
    return doc.elements.find((e) => e.id === chosen[0])?.name || 'layer'
  }

  function paste(offset: number): boolean {
    const doc = host.document()
    const content = clipboard.content
    if (!doc || !content) return false
    clipboard.pastes++
    const edit = pasteElements(doc, content, offset * clipboard.pastes)
    if (edit.skipped > 0) {
      host.tell(
        `${plural(edit.skipped, 'layer')} left out: this design lacks the field${edit.skipped === 1 ? '' : 's'} they show.`,
      )
    }
    if (edit.ids.length === 0) return false
    const ok = host.edit(edit.mutator, { label: `paste ${plural(edit.ids.length, 'layer')}` })
    if (ok) host.selection.set(edit.ids)
    return ok
  }

  function copy(): boolean {
    const doc = host.document()
    if (!doc) return false
    const content = copyElements(doc, host.designId, ids())
    if (!content) return false
    clipboard.content = content
    clipboard.pastes = 0
    return true
  }

  return {
    selectAll() {
      const doc = host.document()
      if (doc) host.selection.set(selectAllIds(doc))
    },
    clearSelection: () => host.selection.clear(),

    remove() {
      const doc = host.document()
      const chosen = ids()
      if (!doc || chosen.length === 0) return false
      const ok = host.edit(removeElements(chosen), { label: `delete ${label(doc, chosen)}` })
      if (ok) host.selection.clear()
      return ok
    },

    duplicate() {
      const doc = host.document()
      const content = doc && copyElements(doc, host.designId, ids())
      if (!doc || !content) return false
      const edit = pasteElements(doc, content, PASTE_OFFSET)
      const ok = host.edit(edit.mutator, { label: `duplicate ${label(doc, ids())}` })
      if (ok) host.selection.set(edit.ids)
      return ok
    },

    copy,
    cut() {
      const doc = host.document()
      if (!doc || !copy()) return false
      // The first paste after a cut lands where the layers were.
      clipboard.pastes = -1
      const chosen = ids()
      const ok = host.edit(removeElements(chosen), { label: `cut ${label(doc, chosen)}` })
      if (ok) host.selection.clear()
      return ok
    },
    paste: () => paste(PASTE_OFFSET),

    group() {
      const doc = host.document()
      if (!doc) return false
      const chosen = ids()
      const check = canGroup(doc, chosen)
      if (!check.ok) {
        host.tell(check.reason)
        return false
      }
      return host.edit(groupElements(chosen, check.group), { label: `group ${label(doc, chosen)}` })
    },

    ungroup() {
      const doc = host.document()
      if (!doc) return false
      return host.edit(ungroupElements(ids()), { label: 'ungroup' })
    },

    align(kind) {
      const doc = host.document()
      if (!doc) return false
      const chosen = unlocked(doc)
      if (chosen.length === 0) return false
      return host.edit(alignElements(chosen, kind), { label: `align ${kind}` })
    },

    distribute(axis) {
      const doc = host.document()
      if (!doc) return false
      return host.edit(distributeElements(unlocked(doc), axis), { label: `distribute ${axis}ly` })
    },

    reorder(kind, chosen = ids()) {
      const doc = host.document()
      if (!doc || chosen.length === 0) return false
      const words = {
        forward: 'bring forward',
        backward: 'send backward',
        front: 'bring to front',
        back: 'send to back',
      }
      return host.edit(reorderElements(chosen, kind), {
        label: `${words[kind]} ${label(doc, chosen)}`,
      })
    },

    moveTo(chosen, index) {
      const doc = host.document()
      if (!doc || chosen.length === 0) return false
      return host.edit(moveElementsTo(chosen, index), { label: `reorder ${label(doc, chosen)}` })
    },

    setLocked(chosen, locked) {
      const doc = host.document()
      if (!doc || chosen.length === 0) return false
      return host.edit(setFlag(chosen, 'locked', locked), {
        label: `${locked ? 'lock' : 'unlock'} ${label(doc, chosen)}`,
      })
    },

    setHidden(chosen, hidden) {
      const doc = host.document()
      if (!doc || chosen.length === 0) return false
      return host.edit(setFlag(chosen, 'hidden', hidden), {
        label: `${hidden ? 'hide' : 'show'} ${label(doc, chosen)}`,
      })
    },

    rename(id, name) {
      return host.edit(updateElement(id, { name: name.slice(0, 200) }), { label: 'rename layer' })
    },

    nudge(dx, dy) {
      const doc = host.document()
      if (!doc) return false
      const chosen = unlocked(doc)
      if (chosen.length === 0) return false
      return host.edit(moveElements(chosen, dx, dy), {
        label: `move ${label(doc, chosen)}`,
        coalesceKey: `nudge:${chosen.join(',')}`,
      })
    },
  }
}
