import type { Matrix, Rect, SceneBackground } from '../../scene/types.ts'
import type { TemplatePage } from '../assets.ts'
import type { PaintContext } from './context.ts'
import { drawImage } from './image.ts'

export function paintBackground(
  background: SceneBackground,
  page: { width: number; height: number },
  context: PaintContext,
): void {
  const { content } = context
  switch (background.kind) {
    case 'color':
      if (background.color.toUpperCase() === '#FFFFFF') return
      content
        .fillColor(background.color)
        .rect({ x: 0, y: 0, ...page })
        .fill()
      return
    case 'image':
      drawImage(context, context.image(background.asset), background.src, background.dest, 0)
      return
    case 'pdf': {
      const template = context.template(background.asset, background.page)
      if (!template || template.page.width <= 0 || template.page.height <= 0) return
      content
        .save()
        .transform(templateMatrix(template, background.dest))
        .drawXObject(context.resources.xObject(template.page.ref))
        .restore()
    }
  }
}

/**
 * Maps the form XObject (its crop box at (0, 0)–(w, h), y up) into `dest` (y down), with the
 * page's /Rotate applied first, as viewers show the page.
 */
function templateMatrix({ page, rotation }: TemplatePage, dest: Rect): Matrix {
  const { x, y, width, height } = dest
  const turned = rotation === 90 || rotation === 270
  const sx = width / (turned ? page.height : page.width)
  const sy = height / (turned ? page.width : page.height)
  switch (rotation) {
    case 0:
      return [sx, 0, 0, -sy, x, y + height]
    case 90:
      return [0, sy, sx, 0, x, y]
    case 180:
      return [-sx, 0, 0, sy, x + width, y]
    case 270:
      return [0, -sy, -sx, 0, x + width, y + height]
  }
}
