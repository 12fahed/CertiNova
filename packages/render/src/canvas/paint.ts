import type { Matrix, Scene, SceneBackground, SceneOp } from '../scene/types.ts'
import { sharedGlyphCache, type GlyphPathCache } from './glyph-cache.ts'
import { drawImageRect, paintImage } from './image.ts'
import { IDENTITY, fromDomMatrix, multiply, scaling } from './matrix.ts'
import { paintQr } from './qr.ts'
import { templateKey } from './resources.ts'
import { paintText } from './text.ts'
import type { Canvas2D, PaintOptions, PaintResources } from './types.ts'

const WHITE = '#FFFFFF'

interface Painter {
  readonly ctx: Canvas2D
  readonly scene: Scene
  readonly resources: PaintResources
  readonly glyphs: GlyphPathCache
  readonly base: Matrix
  readonly alpha: number
}

/**
 * Draws a scene synchronously: white page, background, then the ops in order, clipped to the
 * page. Composes with the context's current transform and alpha and leaves both as they were.
 * A missing image or template draws nothing, and a failing op never stops the others.
 */
export function paintScene(
  ctx: Canvas2D,
  scene: Scene,
  resources: PaintResources,
  options: PaintOptions = {},
): void {
  const base = multiply(
    multiply(fromDomMatrix(ctx.getTransform()), options.view ?? IDENTITY),
    scaling(options.scale ?? 1),
  )
  const painter: Painter = {
    ctx,
    scene,
    resources,
    glyphs: options.glyphs ?? sharedGlyphCache(),
    base,
    alpha: ctx.globalAlpha,
  }
  ctx.save()
  try {
    ctx.setTransform(...base)
    ctx.beginPath()
    ctx.rect(0, 0, scene.width, scene.height)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = WHITE
    ctx.fillRect(0, 0, scene.width, scene.height)
    attempt(() => paintBackground(painter, scene.background))
    for (const op of scene.ops) attempt(() => paintOp(painter, op))
  } finally {
    ctx.restore()
  }
}

function paintBackground(painter: Painter, background: SceneBackground): void {
  const { ctx, resources, scene } = painter
  switch (background.kind) {
    case 'color':
      ctx.fillStyle = background.color
      ctx.fillRect(0, 0, scene.width, scene.height)
      return
    case 'image': {
      const image = resources.images.get(background.asset)
      if (image) drawImageRect(ctx, image, background.src, background.dest)
      return
    }
    case 'pdf': {
      const raster = resources.templates.get(templateKey(background.asset, background.page))
      if (!raster) return
      const { x, y, width, height } = background.dest
      ctx.drawImage(raster, x, y, width, height)
    }
  }
}

function paintOp(painter: Painter, op: SceneOp): void {
  const { ctx } = painter
  const m = multiply(painter.base, op.transform)
  ctx.globalAlpha = painter.alpha * op.opacity
  switch (op.kind) {
    case 'text':
      paintText(ctx, op, m, painter.scene, painter.glyphs)
      return
    case 'image': {
      const image = painter.resources.images.get(op.asset)
      if (image) paintImage(ctx, op, m, image)
      return
    }
    case 'qr':
      paintQr(ctx, op, m)
  }
}

function attempt(paint: () => void): void {
  try {
    paint()
  } catch {
    // A closed ImageBitmap or broken <img> throws; treat it as missing.
  }
}
