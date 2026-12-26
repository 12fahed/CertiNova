import type { DesignDocument } from '@certinova/render'
import { boundsOf, type Rect } from '@/lib/design/geometry.ts'

/** Snap distance on screen, CSS px. Divide by zoom for pt. */
export const SNAP_PX = 6

/** A line elements can snap to: `at` on one axis, spanning `from`–`to` on the other. */
export interface SnapLine {
  readonly at: number
  readonly from: number
  readonly to: number
}

export interface SnapTargets {
  /** Vertical lines (x positions). */
  readonly x: readonly SnapLine[]
  /** Horizontal lines (y positions). */
  readonly y: readonly SnapLine[]
}

/** A guide to draw: a vertical line at x (`axis: 'x'`) or a horizontal one at y. */
export interface Guide {
  readonly axis: 'x' | 'y'
  readonly at: number
  readonly from: number
  readonly to: number
}

export interface SnapResult {
  readonly dx: number
  readonly dy: number
  readonly guides: readonly Guide[]
}

/** Page edges and centre lines, plus edges and centres of visible elements not being moved. */
export function snapTargets(doc: DesignDocument, exclude: Iterable<string>): SnapTargets {
  const skip = new Set(exclude)
  const { width, height } = doc.page
  const x: SnapLine[] = [0, width / 2, width].map((at) => ({ at, from: 0, to: height }))
  const y: SnapLine[] = [0, height / 2, height].map((at) => ({ at, from: 0, to: width }))
  for (const element of doc.elements) {
    if (element.hidden || skip.has(element.id)) continue
    const b = boundsOf(element)
    for (const at of [b.x, b.x + b.width / 2, b.x + b.width]) {
      x.push({ at, from: b.y, to: b.y + b.height })
    }
    for (const at of [b.y, b.y + b.height / 2, b.y + b.height]) {
      y.push({ at, from: b.x, to: b.x + b.width })
    }
  }
  return { x, y }
}

/** Which lines of the moving rectangle may snap: all three when moving, one edge when resizing. */
export type Edges = readonly ('start' | 'centre' | 'end')[]
export const ALL_EDGES: Edges = ['start', 'centre', 'end']

function linesOf(start: number, size: number, edges: Edges): number[] {
  return edges.map((edge) =>
    edge === 'start' ? start : edge === 'centre' ? start + size / 2 : start + size,
  )
}

function bestOffset(
  values: number[],
  lines: readonly SnapLine[],
  threshold: number,
): number | null {
  let best: number | null = null
  for (const value of values) {
    for (const line of lines) {
      const d = line.at - value
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
    }
  }
  return best
}

const EPSILON = 1e-6

/**
 * Snaps `rect` to the nearest target line on each axis within `threshold` pt, and returns the
 * guides that now touch it.
 */
export function snapRect(
  rect: Rect,
  targets: SnapTargets,
  threshold: number,
  edges: { x: Edges; y: Edges } = { x: ALL_EDGES, y: ALL_EDGES },
): SnapResult {
  const dx = bestOffset(linesOf(rect.x, rect.width, edges.x), targets.x, threshold) ?? 0
  const dy = bestOffset(linesOf(rect.y, rect.height, edges.y), targets.y, threshold) ?? 0
  const moved = { x: rect.x + dx, y: rect.y + dy, width: rect.width, height: rect.height }
  return { dx, dy, guides: guidesFor(moved, targets, edges, dx !== 0, dy !== 0) }
}

function guidesFor(
  rect: Rect,
  targets: SnapTargets,
  edges: { x: Edges; y: Edges },
  snappedX: boolean,
  snappedY: boolean,
): Guide[] {
  const guides: Guide[] = []
  const add = (
    axis: 'x' | 'y',
    values: number[],
    lines: readonly SnapLine[],
    lo: number,
    hi: number,
  ) => {
    for (const value of values) {
      const hits = lines.filter((line) => Math.abs(line.at - value) < EPSILON)
      if (hits.length === 0) continue
      const from = Math.min(lo, ...hits.map((h) => h.from))
      const to = Math.max(hi, ...hits.map((h) => h.to))
      if (!guides.some((g) => g.axis === axis && Math.abs(g.at - value) < EPSILON)) {
        guides.push({ axis, at: value, from, to })
      }
    }
  }
  if (snappedX || bestOffset(linesOf(rect.x, rect.width, edges.x), targets.x, EPSILON) !== null) {
    add('x', linesOf(rect.x, rect.width, edges.x), targets.x, rect.y, rect.y + rect.height)
  }
  if (snappedY || bestOffset(linesOf(rect.y, rect.height, edges.y), targets.y, EPSILON) !== null) {
    add('y', linesOf(rect.y, rect.height, edges.y), targets.y, rect.x, rect.x + rect.width)
  }
  return guides
}

/** The edges a resize handle drags, per axis. */
export function resizeEdges(direction: { x: number; y: number }): { x: Edges; y: Edges } {
  const pick = (d: number): Edges => (d === 0 ? [] : d < 0 ? ['start'] : ['end'])
  return { x: pick(direction.x), y: pick(direction.y) }
}
