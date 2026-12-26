import { getBundledFamily } from '@certinova/fonts'
import { create, registerFormat, type Font } from 'fontkit/core'
import { TTFFont } from 'fontkit/formats/TTFFont'
import { RenderError, RenderErrorCode } from '../../errors.ts'
import { checkFontData } from '../../fonts/sniff.ts'
import type { FontProvider, SceneFontSource } from '../../fonts/types.ts'
import type { SceneFont } from '../../scene/types.ts'

// fontkit/core has no formats until one is registered; TTFFont covers TTF and OTF (CFF).
registerFormat(TTFFont)

export type Outlines = 'truetype' | 'cff'

/** A font instance ready to subset: variations applied. */
export interface LoadedFace {
  readonly font: Font
  readonly outlines: Outlines
}

/** Opens font files with fontkit once per source and instances them per scene font. */
export class FaceLoader {
  private readonly faces = new Map<string, Promise<{ font: Font; outlines: Outlines }>>()

  constructor(private readonly provider: FontProvider) {}

  async load(key: string, sceneFont: SceneFont): Promise<LoadedFace> {
    const { font, outlines } = await this.face(sceneFont.source, key)
    if (outlines !== (sceneFont.trueType ? 'truetype' : 'cff')) {
      throw new RenderError(
        RenderErrorCode.FontFormatUnsupported,
        `font ${key}: outlines do not match the scene`,
      )
    }
    return { font: instance(font, sceneFont.variations, key), outlines }
  }

  private face(source: SceneFontSource, key: string) {
    const faceKey = source.kind === 'bundled' ? `bundled:${source.path}` : `asset:${source.sha256}`
    let pending = this.faces.get(faceKey)
    if (!pending) {
      pending = this.open(source, key)
      this.faces.set(faceKey, pending)
      pending.catch(() => this.faces.delete(faceKey))
    }
    return pending
  }

  private async open(source: SceneFontSource, key: string) {
    const data = await fontBytes(this.provider, source)
    if (!data) throw new RenderError(RenderErrorCode.FontMissing, `font ${key} is not available`)
    const check = checkFontData(data)
    if (!check.ok) {
      throw new RenderError(RenderErrorCode.FontFormatUnsupported, `font ${key}: ${check.reason}`)
    }
    if (check.flavor === 'cff' && !tableTags(data).has('CFF ')) {
      throw new RenderError(
        RenderErrorCode.FontFormatUnsupported,
        `font ${key}: CFF2 (variable OpenType) fonts cannot be embedded, use the TTF`,
      )
    }
    let font: Font
    try {
      const opened = create(data)
      if (!('unitsPerEm' in opened)) throw new Error('font collection')
      font = opened
    } catch (error) {
      throw new RenderError(
        RenderErrorCode.FontFormatUnsupported,
        `font ${key}: ${(error as Error).message}`,
      )
    }
    return { font, outlines: check.flavor === 'cff' ? ('cff' as const) : ('truetype' as const) }
  }
}

async function fontBytes(
  provider: FontProvider,
  source: SceneFontSource,
): Promise<Uint8Array | undefined> {
  if (source.kind === 'asset') return provider.assets?.(source.sha256)
  const file = getBundledFamily(source.family)?.files.find((entry) => entry.path === source.path)
  if (!file) return undefined
  const loaded = await provider.bundled.load({
    family: source.family,
    weight: file.weight.min,
    italic: file.italic,
  })
  return loaded?.file.path === source.path ? loaded.data : undefined
}

function instance(font: Font, variations: Readonly<Record<string, number>>, key: string): Font {
  const axes = font.variationAxes
  const settings = Object.fromEntries(
    Object.entries(variations).filter(([tag]) => axes[tag] !== undefined),
  )
  if (Object.keys(settings).length === 0) return font
  try {
    return font.getVariation(settings)
  } catch (error) {
    throw new RenderError(
      RenderErrorCode.FontFormatUnsupported,
      `font ${key}: ${(error as Error).message}`,
    )
  }
}

function tableTags(data: Uint8Array): Set<string> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const tags = new Set<string>()
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16
    tags.add(String.fromCharCode(...data.subarray(at, at + 4)))
  }
  return tags
}
