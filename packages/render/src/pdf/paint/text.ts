import type { GlyphRun, TextOp } from '../../scene/types.ts'
import { hex4, num, rgb, utf16Hex } from '../content.ts'
import { glyphTexts } from '../fonts/glyph-text.ts'
import { applyOpacity, type PaintContext } from './context.ts'

// Pen offsets below this (pt) are not worth a TJ number.
const EPSILON = 0.0005

export function paintText(op: TextOp, context: PaintContext): void {
  const runs = op.runs.filter((run) => run.glyphs.length > 0)
  if (runs.length === 0) return
  const { content } = context
  content.save().transform(op.transform)
  applyOpacity(context, op.opacity)
  for (const run of runs) paintRun(run, context)
  content.restore()
}

/**
 * One run as a text object. The text matrix flips y back up at the baseline. TJ numbers move
 * the pen from where the font's W advance leaves it to the scene's next `x`; text rise lifts
 * glyphs with a vertical GPOS offset.
 */
function paintRun(run: GlyphRun, context: PaintContext): void {
  const font = context.font(run.font)
  const name = context.resources.font(font.ref)
  const texts = glyphTexts(run)
  const { size } = run
  const first = run.glyphs[0]!
  const lines = [
    `/Span <</ActualText <FEFF${utf16Hex(run.text)}>>> BDC`,
    'BT',
    `${name} ${num(size)} Tf`,
    `${rgb(run.color)} rg`,
    `1 0 0 -1 ${num(first.x)} ${num(run.baseline)} Tm`,
  ]
  let show: string[] = []
  let pen = first.x
  let rise = 0
  const flush = () => {
    if (show.length > 0) lines.push(`[${show.join(' ')}] TJ`)
    show = []
  }
  run.glyphs.forEach((glyph, index) => {
    const offset = glyph.x - pen
    if (Math.abs(offset) > EPSILON) {
      const adjust = Number(num((-offset * 1000) / size))
      if (adjust !== 0) show.push(num(adjust))
      pen -= (adjust * size) / 1000
    }
    const glyphRise = run.baseline - glyph.y
    if (Math.abs(glyphRise - rise) > EPSILON) {
      flush()
      rise = glyphRise
      lines.push(`${num(rise)} Ts`)
    }
    const cid = font.cid(glyph.id, texts[index] ?? '')
    const last = show.length - 1
    // Consecutive glyphs share one hex string.
    if (show[last]?.startsWith('<')) show[last] = `${show[last]!.slice(0, -1)}${hex4(cid)}>`
    else show.push(`<${hex4(cid)}>`)
    pen += (font.width(cid) * size) / 1000
  })
  flush()
  if (rise !== 0) lines.push('0 Ts')
  lines.push('ET', 'EMC')
  for (const line of lines) context.content.raw(line)
}
