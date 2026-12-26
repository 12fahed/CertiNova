import type { Matrix, Scene, TextOp } from '../scene/types.ts'
import type { GlyphPathCache } from './glyph-cache.ts'
import type { Canvas2D } from './types.ts'

/**
 * Fills each glyph's cached outline at its pen position. The outline is in font units with y up,
 * so the glyph matrix is `m · translate(x, y) · scale(k, −k)` with `k = size / unitsPerEm`.
 */
export function paintText(
  ctx: Canvas2D,
  op: TextOp,
  m: Matrix,
  scene: Scene,
  glyphs: GlyphPathCache,
): void {
  const [a, b, c, d, e, f] = m
  for (const run of op.runs) {
    const outlines = scene.outlines?.[run.font]
    const font = scene.fonts[run.font]
    if (!outlines || !font) continue
    const k = run.size / font.unitsPerEm
    ctx.fillStyle = run.color
    for (const glyph of run.glyphs) {
      const path = glyphs.get(run.font, glyph.id, outlines)
      if (!path) continue
      const { x, y } = glyph
      ctx.setTransform(a * k, b * k, -c * k, -d * k, a * x + c * y + e, b * x + d * y + f)
      ctx.fill(path)
    }
  }
}
