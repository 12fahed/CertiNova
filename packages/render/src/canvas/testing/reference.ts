import { fetchFontFile, matchFont } from '@certinova/fonts'
import type * as HarfBuzzModule from 'harfbuzzjs'

// An independent text drawing for pixel comparisons: harfbuzzjs shapes each script segment and
// its own outlines are filled at the shaped positions, as the spike's browser-canvas script did.

type HbFont = InstanceType<typeof HarfBuzzModule.Font>

interface LoadedFont {
  readonly font: HbFont
  readonly upem: number
}

let hb: Promise<typeof HarfBuzzModule> | undefined
const fonts = new Map<string, Promise<LoadedFont>>()

function harfbuzz() {
  hb ??= import('harfbuzzjs')
  return hb
}

function loadFont(family: string): Promise<LoadedFont> {
  let pending = fonts.get(family)
  if (!pending) {
    pending = (async () => {
      const match = matchFont({ family, weight: 400, italic: false })
      if (!match) throw new Error(`no bundled font ${family}`)
      const module = await harfbuzz()
      const face = new module.Face(new module.Blob(await fetchFontFile(match.file)))
      const font = new module.Font(face)
      if (match.file.variable) font.setVariations([new module.Variation('wght', match.weight)])
      return { font, upem: face.upem }
    })()
    fonts.set(family, pending)
  }
  return pending
}

export interface ReferenceText {
  readonly text: string
  /** Font of the element style; Latin and spaces are shaped in it. */
  readonly family: string
  /** Font for Devanagari letters. */
  readonly devanagari: string
  readonly lang: string
  readonly size: number
  readonly color: string
  /** Left edge and top of the line box. */
  readonly x: number
  readonly y: number
  readonly lineHeight: number
}

const SEGMENTS = /[\u0900-\u097f\u200c\u200d]+|[^\u0900-\u097f\u200c\u200d]+/gu

/** Draws one line of text at `scale` device px per pt. */
export async function drawReference(
  ctx: OffscreenCanvasRenderingContext2D,
  ref: ReferenceText,
  scale: number,
) {
  const module = await harfbuzz()
  const style = await loadFont(ref.family)
  const extents = style.font.hExtents()
  const ascent = (extents.ascender / style.upem) * ref.size
  const descent = (-extents.descender / style.upem) * ref.size
  const lineHeight = ref.lineHeight * ref.size
  const baseline = ref.y + (lineHeight - ascent - descent) / 2 + ascent

  ctx.fillStyle = ref.color
  let pen = ref.x
  for (const [segment] of ref.text.matchAll(SEGMENTS)) {
    const deva = /[\u0900-\u097f]/u.test(segment)
    const { font, upem } = deva ? await loadFont(ref.devanagari) : style
    const k = ref.size / upem
    const buffer = new module.Buffer()
    buffer.addText(segment)
    buffer.setLanguage(ref.lang)
    buffer.guessSegmentProperties()
    module.shape(font, buffer)
    const positions = buffer.getGlyphPositions()
    buffer.getGlyphInfos().forEach((info, index) => {
      const position = positions[index]
      if (!position) return
      const d = font.glyphToPath(info.codepoint)
      if (d !== '') {
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        ctx.translate(pen + position.xOffset * k, baseline - position.yOffset * k)
        ctx.scale(k, -k)
        ctx.fill(new Path2D(d))
      }
      pen += position.xAdvance * k
    })
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
