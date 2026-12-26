import type { TextElement } from '../design/types.ts'
import type { ResolvedFont } from '../fonts/resolver.ts'
import { round } from '../scene/round.ts'
import type { GlyphRun, SceneGlyph } from '../scene/types.ts'
import type { LineSegments } from './layout-text.ts'
import { clusterRanges, type Segment } from './shape.ts'

export interface BuiltRuns {
  readonly runs: GlyphRun[]
  /** Final width of each line in pt. */
  readonly widths: number[]
  readonly fonts: Map<string, ResolvedFont>
}

interface PendingRun {
  font: ResolvedFont
  color: string
  start: number
  end: number
  clusters: string[]
  glyphs: SceneGlyph[]
}

/** Places shaped lines in the element box and groups glyphs into runs of one font and colour. */
export function buildRuns(
  element: TextElement,
  primary: ResolvedFont,
  colors: readonly string[],
  size: number,
  lines: readonly LineSegments[],
): BuiltRuns {
  const { upem, ascender, descender } = primary.shaper.metrics
  const ascent = (ascender / upem) * size
  const descent = (-descender / upem) * size
  const lineHeight = element.style.lineHeight * size
  const blockHeight = lines.length * lineHeight
  const top =
    element.valign === 'top'
      ? element.y
      : element.valign === 'bottom'
        ? element.y + element.height - blockHeight
        : element.y + (element.height - blockHeight) / 2

  const runs: GlyphRun[] = []
  const widths: number[] = []
  const fonts = new Map<string, ResolvedFont>()
  lines.forEach((line, index) => {
    const baseline = top + index * lineHeight + (lineHeight - ascent - descent) / 2 + ascent
    const placed = placeLine(line, colors, size, element.style.letterSpacing)
    widths.push(placed.width)
    const x0 =
      element.align === 'left'
        ? element.x
        : element.align === 'right'
          ? element.x + element.width - placed.width
          : element.x + (element.width - placed.width) / 2
    for (const run of placed.runs) {
      fonts.set(run.font.key, run.font)
      runs.push({
        font: run.font.key,
        size,
        color: run.color,
        lang: element.lang,
        baseline: round(baseline),
        text: line.text.slice(run.start, run.end),
        clusters: run.clusters,
        glyphs: run.glyphs.map((glyph) => ({
          id: glyph.id,
          x: round(x0 + glyph.x),
          y: round(baseline + glyph.y),
          c: glyph.c,
        })),
      })
    }
  })
  return { runs, widths, fonts }
}

// Positions relative to the line origin. Letter spacing goes between clusters, not after the last.
function placeLine(
  line: LineSegments,
  colors: readonly string[],
  size: number,
  letterSpacing: number,
): { runs: PendingRun[]; width: number } {
  const runs: PendingRun[] = []
  let pen = 0
  let previous: string | undefined
  for (const segment of line.segments) {
    if (segment.glyphs.length === 0) continue
    const color = colors[segment.span] ?? '#000000'
    const run = currentRun(runs, segment, color)
    const scale = size / segment.font.shaper.metrics.upem
    const ranges = clusterRanges(segment.glyphs, segment.start, segment.end)
    const indexOf = new Map<number, number>()
    for (const range of ranges) {
      indexOf.set(range.start, run.clusters.length)
      run.clusters.push(line.text.slice(range.start, range.end))
    }
    for (const glyph of segment.glyphs) {
      const clusterKey = `${segment.start}:${glyph.cluster}`
      if (previous !== undefined && previous !== clusterKey) pen += letterSpacing
      previous = clusterKey
      run.glyphs.push({
        id: glyph.id,
        x: pen + glyph.xOffset * scale,
        y: -glyph.yOffset * scale,
        c: indexOf.get(glyph.cluster) ?? clusterIndex(ranges, glyph.cluster, run),
      })
      pen += glyph.xAdvance * scale
    }
    run.end = segment.end
  }
  return { runs, width: pen }
}

function currentRun(runs: PendingRun[], segment: Segment, color: string): PendingRun {
  const last = runs.at(-1)
  if (
    last &&
    last.font.key === segment.font.key &&
    last.color === color &&
    last.end === segment.start
  ) {
    return last
  }
  const run: PendingRun = {
    font: segment.font,
    color,
    start: segment.start,
    end: segment.end,
    clusters: [],
    glyphs: [],
  }
  runs.push(run)
  return run
}

// A cluster value before the first range start belongs to the first range.
function clusterIndex(
  ranges: ReturnType<typeof clusterRanges>,
  cluster: number,
  run: PendingRun,
): number {
  const offset = run.clusters.length - ranges.length
  const index = ranges.findIndex((range) => cluster >= range.start && cluster < range.end)
  return offset + Math.max(index, 0)
}
