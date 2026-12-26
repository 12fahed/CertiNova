import type { Element } from '../design/types.ts'
import { attemptAsync, type Result } from '../errors.ts'
import { FontResolver, type ResolvedFont } from '../fonts/resolver.ts'
import {
  SCENE_VERSION,
  type LayoutResult,
  type Scene,
  type SceneFont,
  type SceneOp,
} from '../scene/types.ts'
import { layoutBackground } from './background.ts'
import { layoutImageOp, layoutPhotoOp } from './media-op.ts'
import { layoutQrOp } from './qr-op.ts'
import { ReportCollector, recordInputs } from './report.ts'
import { layoutTextOp } from './text-op.ts'
import type { LayoutContext, LayoutRequest, LayoutServices } from './types.ts'

export interface LayoutEngine {
  /** Lays out one certificate. Fails only on caller errors, such as a missing verify URL. */
  layout(request: LayoutRequest): Promise<Result<LayoutResult>>
}

/** One engine per worker or batch: fonts stay loaded between rows. */
export function createLayoutEngine(services: LayoutServices): LayoutEngine {
  const resolver = new FontResolver(services.fonts, services.shaper)
  return {
    layout: (request) => attemptAsync(() => layout(request, { services, resolver })),
  }
}

async function layout(
  request: LayoutRequest,
  shared: Pick<LayoutContext, 'services' | 'resolver'>,
): Promise<LayoutResult> {
  const { design } = request
  const report = new ReportCollector()
  const context: LayoutContext = { ...shared, request, report }
  const fonts = new Map<string, ResolvedFont>()
  const background = await layoutBackground(design.page, context)
  const ops: SceneOp[] = []
  for (const element of design.elements) {
    if (element.hidden) continue
    const op = await layoutElement(element, context, fonts)
    if (op) ops.push(op)
  }
  const scene: Scene = {
    version: SCENE_VERSION,
    width: design.page.width,
    height: design.page.height,
    background,
    ops,
    fonts: sceneFonts(fonts),
    ...(request.outlines && { outlines: outlines(ops, fonts) }),
  }
  return { scene, report: report.build(recordInputs(design, request.row)) }
}

function layoutElement(
  element: Element,
  context: LayoutContext,
  fonts: Map<string, ResolvedFont>,
): Promise<SceneOp | undefined> | SceneOp | undefined {
  switch (element.type) {
    case 'text':
      return layoutTextOp(element, context, fonts)
    case 'image':
      return layoutImageOp(element, context)
    case 'photo':
      return layoutPhotoOp(element, context)
    case 'qr':
      return layoutQrOp(element, context)
  }
}

function sceneFonts(fonts: ReadonlyMap<string, ResolvedFont>): Record<string, SceneFont> {
  const out: Record<string, SceneFont> = {}
  for (const [key, font] of [...fonts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    out[key] = {
      source: font.source,
      variations: font.shaper.variations,
      unitsPerEm: font.shaper.metrics.upem,
      trueType: font.shaper.trueType,
    }
  }
  return out
}

function outlines(
  ops: readonly SceneOp[],
  fonts: ReadonlyMap<string, ResolvedFont>,
): Record<string, Record<number, string>> {
  const out: Record<string, Record<number, string>> = {}
  for (const op of ops) {
    if (op.kind !== 'text') continue
    for (const run of op.runs) {
      const font = fonts.get(run.font)
      if (!font) continue
      const paths = (out[run.font] ??= {})
      for (const glyph of run.glyphs) paths[glyph.id] ??= font.shaper.glyphPath(glyph.id)
    }
  }
  return out
}
