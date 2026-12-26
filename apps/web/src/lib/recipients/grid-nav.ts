/** A cell of the shown rows: `pos` in the filtered list, `col` among the list's columns. */
export interface CellAt {
  readonly pos: number
  readonly col: number
}

export type GridMove =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'home'
  | 'end'
  | 'first'
  | 'last'
  | 'page-up'
  | 'page-down'
  /** Tab: right, then the next row's first cell. */
  | 'next'
  | 'prev'

type KeyInfo = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

/** The move a key asks for while a cell has focus, or null. Tab is left to the page. */
export function keyMove(event: KeyInfo): GridMove | null {
  const ctrl = event.ctrlKey || event.metaKey
  switch (event.key) {
    case 'ArrowUp':
      return ctrl ? 'first' : 'up'
    case 'ArrowDown':
      return ctrl ? 'last' : 'down'
    case 'ArrowLeft':
      return ctrl ? 'home' : 'left'
    case 'ArrowRight':
      return ctrl ? 'end' : 'right'
    case 'Home':
      return ctrl ? 'first' : 'home'
    case 'End':
      return ctrl ? 'last' : 'end'
    case 'PageUp':
      return 'page-up'
    case 'PageDown':
      return 'page-down'
    default:
      return null
  }
}

/** A key that starts editing with its character, as in a spreadsheet. */
export function typedCharacter(event: KeyInfo): string | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  return [...event.key].length === 1 ? event.key : null
}

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max))

export function moveCell(
  at: CellAt,
  move: GridMove,
  size: { readonly rows: number; readonly cols: number },
  page = 10,
): CellAt {
  const lastRow = Math.max(0, size.rows - 1)
  const lastCol = Math.max(0, size.cols - 1)
  const { pos, col } = at
  switch (move) {
    case 'up':
      return { pos: clamp(pos - 1, lastRow), col }
    case 'down':
      return { pos: clamp(pos + 1, lastRow), col }
    case 'left':
      return { pos, col: clamp(col - 1, lastCol) }
    case 'right':
      return { pos, col: clamp(col + 1, lastCol) }
    case 'home':
      return { pos, col: 0 }
    case 'end':
      return { pos, col: lastCol }
    case 'first':
      return { pos: 0, col }
    case 'last':
      return { pos: lastRow, col }
    case 'page-up':
      return { pos: clamp(pos - page, lastRow), col }
    case 'page-down':
      return { pos: clamp(pos + page, lastRow), col }
    case 'next':
      if (col < lastCol) return { pos, col: col + 1 }
      return pos < lastRow ? { pos: pos + 1, col: 0 } : at
    case 'prev':
      if (col > 0) return { pos, col: col - 1 }
      return pos > 0 ? { pos: pos - 1, col: lastCol } : at
  }
}

/** Positions from `a` to `b`, either way round, for a shift-click range. */
export function between(a: number, b: number): number[] {
  const out: number[] = []
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(i)
  return out
}
