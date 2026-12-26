import type { Matrix, QrOp, Rect } from '../scene/types.ts'
import { applyX, applyY, isAxisAligned } from './matrix.ts'
import type { Canvas2D } from './types.ts'

export interface ModuleRun {
  readonly row: number
  readonly col: number
  readonly length: number
}

/** Dark modules merged into horizontal runs, row by row. */
export function moduleRuns(matrix: readonly string[]): ModuleRun[] {
  const runs: ModuleRun[] = []
  matrix.forEach((line, row) => {
    let start = -1
    for (let col = 0; col <= line.length; col++) {
      const dark = line[col] === '1'
      if (dark && start < 0) start = col
      else if (!dark && start >= 0) {
        runs.push({ row, col: start, length: col - start })
        start = -1
      }
    }
  })
  return runs
}

/**
 * Fills the light box, then all dark runs as one path. When `m` keeps rectangles axis-aligned,
 * edges are rounded to device pixels so modules meet without seams or blur.
 */
export function paintQr(ctx: Canvas2D, op: QrOp, m: Matrix): void {
  const snap = isAxisAligned(m)
  const rects = moduleRuns(op.matrix).map((run) => ({
    x: op.x + run.col * op.moduleSize,
    y: op.y + run.row * op.moduleSize,
    width: run.length * op.moduleSize,
    height: op.moduleSize,
  }))
  if (snap) ctx.setTransform(1, 0, 0, 1, 0, 0)
  else ctx.setTransform(...m)
  if (op.light !== null) fillRects(ctx, [op.box], snap ? m : undefined, op.light)
  fillRects(ctx, rects, snap ? m : undefined, op.dark)
}

function fillRects(
  ctx: Canvas2D,
  rects: readonly Rect[],
  snapTo: Matrix | undefined,
  color: string,
) {
  ctx.beginPath()
  for (const rect of rects) {
    if (!snapTo) {
      ctx.rect(rect.x, rect.y, rect.width, rect.height)
      continue
    }
    const x0 = Math.round(applyX(snapTo, rect.x, rect.y))
    const y0 = Math.round(applyY(snapTo, rect.x, rect.y))
    const x1 = Math.round(applyX(snapTo, rect.x + rect.width, rect.y + rect.height))
    const y1 = Math.round(applyY(snapTo, rect.x + rect.width, rect.y + rect.height))
    ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
  }
  ctx.fillStyle = color
  ctx.fill()
}
