import type { TextElement } from '../design/types.ts'
import type { ResolvedFont } from '../fonts/resolver.ts'
import { resolveTextSpans } from '../runs/resolve.ts'
import type { TextOp } from '../scene/types.ts'
import { layoutText } from '../text/layout-text.ts'
import { rotationAround } from './geometry.ts'
import type { LayoutContext } from './types.ts'

export async function layoutTextOp(
  element: TextElement,
  context: LayoutContext,
  fonts: Map<string, ResolvedFont>,
): Promise<TextOp | undefined> {
  const { row, system } = context.request
  const spans = resolveTextSpans(element, row, system)
  if (spans.length === 0) return undefined
  const layout = await layoutText(element, spans, context.resolver)
  const { report } = context
  if (layout.overflow) report.overflows.push({ elementId: element.id, size: layout.size })
  for (const use of layout.fallbacks) report.fallback(element.id, use.characters, use.family)
  for (const substitution of layout.substitutions) {
    report.substitutions.push({ elementId: element.id, ...substitution })
  }
  for (const [key, font] of layout.fonts) fonts.set(key, font)
  if (layout.runs.length === 0) return undefined
  return {
    kind: 'text',
    id: element.id,
    transform: rotationAround(element, element.rotation),
    opacity: element.opacity,
    runs: layout.runs,
  }
}
