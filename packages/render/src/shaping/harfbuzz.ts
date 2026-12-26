import type * as HarfBuzzModule from 'harfbuzzjs'
import type { FontMetrics, ShapedGlyph, Shaper, ShaperFont, Variations } from './types.ts'

export type HarfBuzz = typeof HarfBuzzModule
type HbFace = InstanceType<HarfBuzz['Face']>
type HbFont = InstanceType<HarfBuzz['Font']>

/** Supplies an initialised harfbuzzjs module. */
export type HarfBuzzLoader = () => Promise<HarfBuzz>

/**
 * Imports harfbuzzjs. The module compiles its wasm on import: Node reads the file next to it,
 * browsers and workers fetch it from the URL the bundler gives `harfbuzz.wasm`.
 */
export const importHarfBuzz: HarfBuzzLoader = () => import('harfbuzzjs')

export async function loadHarfBuzzShaper(load: HarfBuzzLoader = importHarfBuzz): Promise<Shaper> {
  return createHarfBuzzShaper(await load())
}

interface CachedFace {
  readonly face: HbFace
  readonly axes: ReturnType<HbFace['getAxisInfos']>
  readonly trueType: boolean
  readonly instances: Map<string, ShaperFont>
}

export function createHarfBuzzShaper(hb: HarfBuzz): Shaper {
  const faces = new Map<string, CachedFace>()

  function face(faceKey: string, data: Uint8Array): CachedFace {
    let cached = faces.get(faceKey)
    if (!cached) {
      const hbFace = new hb.Face(new hb.Blob(data))
      cached = {
        face: hbFace,
        axes: hbFace.getAxisInfos(),
        trueType: hbFace.referenceTable('glyf') !== undefined,
        instances: new Map(),
      }
      faces.set(faceKey, cached)
    }
    return cached
  }

  return {
    font(faceKey, data, variations) {
      const cached = face(faceKey, data)
      const applied = clampVariations(cached.axes, variations)
      const instanceKey = JSON.stringify(applied)
      let instance = cached.instances.get(instanceKey)
      if (!instance) {
        const font = new hb.Font(cached.face)
        const entries = Object.entries(applied)
        if (entries.length > 0) {
          font.setVariations(entries.map(([tag, value]) => new hb.Variation(tag, value)))
        }
        instance = wrapFont(hb, font, cached, applied)
        cached.instances.set(instanceKey, instance)
      }
      return instance
    },
    clear() {
      faces.clear()
    },
  }
}

function clampVariations(axes: CachedFace['axes'], requested: Variations): Variations {
  const out: Record<string, number> = {}
  for (const tag of Object.keys(requested).sort()) {
    const axis = axes[tag]
    const value = requested[tag]
    if (axis && value !== undefined) out[tag] = Math.min(Math.max(value, axis.min), axis.max)
  }
  return out
}

function wrapFont(
  hb: HarfBuzz,
  font: HbFont,
  cached: CachedFace,
  variations: Variations,
): ShaperFont {
  const extents = font.hExtents()
  const metrics: FontMetrics = {
    upem: cached.face.upem,
    ascender: extents.ascender,
    descender: extents.descender,
    lineGap: extents.lineGap,
  }
  const paths = new Map<number, string>()
  return {
    metrics,
    variations,
    trueType: cached.trueType,
    shape(text, start, end, { language }) {
      const buffer = new hb.Buffer()
      buffer.addText(text, start, end - start)
      buffer.setLanguage(language)
      buffer.guessSegmentProperties()
      hb.shape(font, buffer)
      const positions = buffer.getGlyphPositions()
      return buffer.getGlyphInfos().map((info, index): ShapedGlyph => {
        const position = positions[index]
        return {
          id: info.codepoint,
          cluster: info.cluster,
          xAdvance: position?.xAdvance ?? 0,
          yAdvance: position?.yAdvance ?? 0,
          xOffset: position?.xOffset ?? 0,
          yOffset: position?.yOffset ?? 0,
        }
      })
    },
    hasGlyph(codePoint) {
      return (font.nominalGlyph(codePoint) ?? 0) !== 0
    },
    glyphPath(id) {
      let path = paths.get(id)
      if (path === undefined) {
        path = font.glyphToPath(id)
        paths.set(id, path)
      }
      return path
    },
  }
}
