import type { QrOp } from '../../scene/types.ts'
import { num } from '../content.ts'
import { applyOpacity, type PaintContext } from './context.ts'

/**
 * The light box, then every horizontal run of dark modules as one rectangle, all in one path.
 * Edges come from the same rounded positions, so neighbouring runs share them exactly.
 */
export function paintQr(op: QrOp, context: PaintContext): void {
  const { content } = context
  content.save().transform(op.transform)
  applyOpacity(context, op.opacity)
  if (op.light !== null) content.fillColor(op.light).rect(op.box).fill()
  content.fillColor(op.dark)
  const at = (origin: number, modules: number) => Number(num(origin + modules * op.moduleSize))
  let any = false
  op.matrix.forEach((row, rowIndex) => {
    const top = at(op.y, rowIndex)
    const height = num(at(op.y, rowIndex + 1) - top)
    for (const run of row.matchAll(/1+/g)) {
      const left = at(op.x, run.index)
      const width = at(op.x, run.index + run[0].length) - left
      content.raw(`${num(left)} ${num(top)} ${num(width)} ${height} re`)
      any = true
    }
  })
  if (any) content.fill()
  content.restore()
}
