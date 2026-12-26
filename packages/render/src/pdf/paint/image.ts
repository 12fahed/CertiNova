import type { ImageOp, Rect } from '../../scene/types.ts'
import type { EmbeddedImage } from '../assets.ts'
import { orientedImageMatrix } from '../exif.ts'
import { applyOpacity, type PaintContext } from './context.ts'

export function paintImage(op: ImageOp, context: PaintContext): void {
  const { content } = context
  content.save().transform(op.transform)
  applyOpacity(context, op.opacity)
  drawImage(context, context.image(op.asset), op.src, op.dest, op.radius)
  content.restore()
}

/**
 * Draws the `src` pixels of the upright image into `dest`, clipped to `dest` (rounded by
 * `radius`). The whole image is placed so that `src` lands on `dest`; the clip hides the rest.
 */
export function drawImage(
  context: PaintContext,
  image: EmbeddedImage,
  src: Rect,
  dest: Rect,
  radius: number,
): void {
  if (src.width <= 0 || src.height <= 0 || dest.width <= 0 || dest.height <= 0) return
  const scaleX = dest.width / src.width
  const scaleY = dest.height / src.height
  const width = image.width * scaleX
  const height = image.height * scaleY
  const left = dest.x - src.x * scaleX
  const top = dest.y - src.y * scaleY
  context.content
    .save()
    .roundedRect(dest, radius)
    .clip()
    .transform(orientedImageMatrix(image.orientation, left, top, width, height))
    .drawXObject(context.resources.xObject(image.image.ref))
    .restore()
}
