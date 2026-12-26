import type { ReorderKind } from '@/lib/design/arrange.ts'

export type StudioCommand =
  | 'undo'
  | 'redo'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-fit'
  | 'select-all'
  | 'duplicate'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'group'
  | 'ungroup'
  | { reorder: ReorderKind }

/** Keys without Ctrl or Cmd that act on the selection. */
export type SelectionKey = 'delete' | 'escape' | { nudge: { dx: number; dy: number } }

export interface KeyInput {
  readonly key: string
  readonly code?: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
}

/** Ctrl on Windows and Linux, Cmd on macOS. Either is accepted. */
export function studioCommand(event: KeyInput): StudioCommand | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  if (key === '=' || key === '+') return 'zoom-in'
  if (key === '-' || key === '_') return 'zoom-out'
  if (key === '0') return 'zoom-fit'
  if (key === 'a' && !event.shiftKey) return 'select-all'
  if (key === 'd' && !event.shiftKey) return 'duplicate'
  if (key === 'c' && !event.shiftKey) return 'copy'
  if (key === 'x' && !event.shiftKey) return 'cut'
  if (key === 'v' && !event.shiftKey) return 'paste'
  if (key === 'g') return event.shiftKey ? 'ungroup' : 'group'
  // Shift turns [ into { on most layouts; the physical key decides.
  if (key === ']' || key === '}' || event.code === 'BracketRight') {
    return { reorder: event.shiftKey ? 'front' : 'forward' }
  }
  if (key === '[' || key === '{' || event.code === 'BracketLeft') {
    return { reorder: event.shiftKey ? 'back' : 'backward' }
  }
  return null
}

const ARROWS: Readonly<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** Arrows move 1 pt, or 10 pt with Shift. Delete and Backspace delete; Escape deselects. */
export function selectionKey(event: KeyInput): SelectionKey | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  if (event.key === 'Delete' || event.key === 'Backspace') return 'delete'
  if (event.key === 'Escape') return 'escape'
  const arrow = ARROWS[event.key]
  if (!arrow) return null
  const step = event.shiftKey ? 10 : 1
  return { nudge: { dx: arrow[0] * step, dy: arrow[1] * step } }
}

/** Undo inside a text field belongs to the field. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  const element = target as HTMLElement
  if (element.isContentEditable) return true
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true
  if (element.tagName !== 'INPUT') return false
  const type = (element as HTMLInputElement).type
  return !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset'].includes(
    type,
  )
}

/** Menus, dialogs and lists handle their own keys. */
export function isInWidget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  return (
    (target as Element).closest('[role=dialog],[role=menu],[role=listbox],[role=alertdialog]') !==
    null
  )
}

/** Alt+← and Alt+→ step through the preview rows. */
export function rowStepKey(event: KeyInput): -1 | 1 | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null
  if (event.key === 'ArrowLeft') return -1
  if (event.key === 'ArrowRight') return 1
  return null
}
