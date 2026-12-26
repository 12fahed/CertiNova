import type { FontRef, TextElement } from '../design/types.ts'
import type { FontResolver, ResolvedFont } from '../fonts/resolver.ts'
import type { SubstitutionReason } from '../fonts/types.ts'
import type { ResolvedSpan } from '../runs/resolve.ts'
import type { GlyphRun } from '../scene/types.ts'
import { breakLines, type ClusterMeasure, type LineRange } from './break.ts'
import { itemize, type SpanRange } from './itemize.ts'
import { chooseSize } from './fit.ts'
import { buildRuns } from './runs.ts'
import { isWhitespace } from './script.ts'
import {
  clusterRanges,
  shapeRange,
  type FallbackUse,
  type Segment,
  type ShapeInput,
} from './shape.ts'

export interface TextLayout {
  readonly runs: GlyphRun[]
  readonly size: number
  readonly overflow: boolean
  readonly fallbacks: FallbackUse[]
  readonly substitutions: { requested: FontRef; used: string; reason: SubstitutionReason }[]
  /** Fonts used by the runs, by key. */
  readonly fonts: Map<string, ResolvedFont>
}

interface HardLine {
  readonly input: ShapeInput
  readonly segments: Segment[]
  readonly fallbacks: FallbackUse[]
  readonly clusters: ClusterMeasure[]
  readonly graphemeStarts: ReadonlySet<number>
}

interface PlacedLine {
  readonly hard: HardLine
  readonly range: LineRange
}

const EPSILON = 1e-6

/** Lays out one text element: shaping, fallback, fitting, line breaking and alignment. */
export async function layoutText(
  element: TextElement,
  spans: readonly ResolvedSpan[],
  resolver: FontResolver,
): Promise<TextLayout> {
  const resolutions = await Promise.all(spans.map((span) => resolver.resolve(span.font)))
  const substitutions = uniqueSubstitutions(spans, resolutions)
  const primary = (await resolver.resolve(element.style.font)).font
  const fonts = resolutions.map((resolution) => resolution.font)
  const hardLines = await Promise.all(
    splitHardLines(spans).map(({ text, ranges }) =>
      shapeHardLine({
        text,
        items: itemize(text, ranges),
        fonts,
        refs: spans.map((span) => span.font),
        language: element.lang,
        resolver,
      }),
    ),
  )

  const wrap = element.fit === 'wrap' || element.fit === 'wrap-shrink'
  const breakAt = (size: number): PlacedLine[] =>
    hardLines.flatMap((hard) =>
      breakLines(hard.clusters, {
        size,
        letterSpacing: element.style.letterSpacing,
        graphemeStarts: hard.graphemeStarts,
        ...(wrap && { maxWidth: element.width }),
      }).map((range) => ({ hard, range })),
    )
  const fits = (lines: readonly PlacedLine[], size: number) =>
    lines.every((line) => line.range.width <= element.width + EPSILON) &&
    lines.length * element.style.lineHeight * size <= element.height + EPSILON &&
    (element.maxLines === undefined || lines.length <= element.maxLines)

  const shrink = element.fit === 'shrink' || element.fit === 'wrap-shrink'
  const size = shrink
    ? chooseSize(element.style.size, element.minSize, (s) => fits(breakAt(s), s))
    : element.style.size
  const lines = breakAt(size)

  const placed = await Promise.all(lines.map((line) => finalSegments(line)))
  const colors = spans.map((span) => span.color)
  const built = buildRuns(element, primary, colors, size, placed)
  return {
    runs: built.runs,
    size,
    overflow: !fits(lines, size) || built.widths.some((width) => width > element.width + EPSILON),
    fallbacks: placed.flatMap((line) => line.fallbacks),
    substitutions,
    fonts: built.fonts,
  }
}

async function shapeHardLine(input: ShapeInput): Promise<HardLine> {
  const shaped = await shapeRange(input, 0, input.text.length)
  const segmenter = new Intl.Segmenter(input.language, { granularity: 'grapheme' })
  const graphemeStarts = new Set([...segmenter.segment(input.text)].map((part) => part.index))
  return { input, ...shaped, clusters: measure(input.text, shaped.segments), graphemeStarts }
}

function measure(text: string, segments: readonly Segment[]): ClusterMeasure[] {
  return segments.flatMap((segment) => {
    const upem = segment.font.shaper.metrics.upem
    return clusterRanges(segment.glyphs, segment.start, segment.end).map((cluster) => {
      let advance = 0
      for (const glyph of segment.glyphs) {
        if (glyph.cluster >= cluster.start && glyph.cluster < cluster.end) advance += glyph.xAdvance
      }
      return {
        start: cluster.start,
        end: cluster.end,
        advance: advance / upem,
        whitespace: [...text.slice(cluster.start, cluster.end)].every(isWhitespace),
      }
    })
  })
}

export interface LineSegments {
  readonly text: string
  readonly segments: readonly Segment[]
  readonly fallbacks: FallbackUse[]
}

// A line that is a whole hard line keeps the glyphs shaped with its full context. A wrapped
// line is shaped again on its own, as its ends are no longer joined to the neighbours.
async function finalSegments({ hard, range }: PlacedLine): Promise<LineSegments> {
  const text = hard.input.text
  const whole = range.start === (hard.clusters[0]?.start ?? 0) && !hasContentAfter(hard, range.end)
  if (whole) {
    const segments = hard.segments
      .map((segment) => ({
        ...segment,
        end: Math.min(segment.end, range.end),
        glyphs: segment.glyphs.filter((glyph) => glyph.cluster < range.end),
      }))
      .filter((segment) => segment.start < range.end)
    return { text, segments, fallbacks: hard.fallbacks }
  }
  const shaped = await shapeRange(hard.input, range.start, range.end)
  return { text, ...shaped }
}

function hasContentAfter(hard: HardLine, end: number): boolean {
  return hard.clusters.some((cluster) => cluster.start >= end && !cluster.whitespace)
}

// Joins spans into one text and splits it at line feeds. Span ranges are per hard line.
function splitHardLines(spans: readonly ResolvedSpan[]): { text: string; ranges: SpanRange[] }[] {
  const lines: { text: string; ranges: SpanRange[] }[] = [{ text: '', ranges: [] }]
  spans.forEach((span, index) => {
    const parts = span.text.split(/\r\n|\r|\n/)
    parts.forEach((part, partIndex) => {
      if (partIndex > 0) lines.push({ text: '', ranges: [] })
      const line = lines[lines.length - 1]
      if (!line || part === '') return
      line.ranges.push({
        start: line.text.length,
        end: line.text.length + part.length,
        span: index,
      })
      line.text += part
    })
  })
  return lines
}

function uniqueSubstitutions(
  spans: readonly ResolvedSpan[],
  resolutions: readonly { font: ResolvedFont; substitution?: SubstitutionReason }[],
): TextLayout['substitutions'] {
  const seen = new Set<string>()
  const out: TextLayout['substitutions'] = []
  resolutions.forEach((resolution, index) => {
    const span = spans[index]
    if (!resolution.substitution || !span) return
    const key = JSON.stringify(span.font)
    if (seen.has(key)) return
    seen.add(key)
    out.push({
      requested: span.font,
      used: resolution.font.family,
      reason: resolution.substitution,
    })
  })
  return out
}
