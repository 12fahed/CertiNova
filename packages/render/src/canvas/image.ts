import type { ImageOp, Matrix, Rect } from '../scene/types.ts'
import type { Canvas2D, PaintImage } from './types.ts'

export function paintImage(ctx: Canvas2D, op: ImageOp, m: Matrix, image: PaintImage): void {
  ctx.setTransform(...m)
  if (op.radius <= 0) {
    drawImageRect(ctx, image, op.src, op.dest)
    return
  }
  ctx.save()
  try {
    const { x, y, width, height } = op.dest
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, op.radius)
    ctx.clip()
    drawImageRect(ctx, image, op.src, op.dest)
  } finally {
    ctx.restore()
  }
}

export function drawImageRect(ctx: Canvas2D, image: PaintImage, src: Rect, dest: Rect): void {
  if (src.width <= 0 || src.height <= 0 || dest.width <= 0 || dest.height <= 0) return
  ctx.drawImage(image, src.x, src.y, src.width, src.height, dest.x, dest.y, dest.width, dest.height)
}
