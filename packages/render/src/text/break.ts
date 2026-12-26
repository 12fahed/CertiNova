/** One shaping cluster, measured in em (advance / units per em) so it scales with size. */
export interface ClusterMeasure {
  readonly start: number
  readonly end: number
  readonly advance: number
  readonly whitespace: boolean
}

/** A line as UTF-16 offsets. Trailing whitespace is not part of it. */
export interface LineRange {
  readonly start: number
  readonly end: number
  /** Width in pt at the size it was broken for. */
  readonly width: number
}

export interface BreakOptions {
  readonly size: number
  readonly letterSpacing: number
  /** Undefined: keep one line. */
  readonly maxWidth?: number
  /** Offsets where a word may be split when it is wider than the line. */
  readonly graphemeStarts: ReadonlySet<number>
}

const EPSILON = 1e-6

/** Measures cluster ranges at one size. Letter spacing goes between clusters. */
export class LineMeter {
  private readonly prefix: number[]

  constructor(
    readonly clusters: readonly ClusterMeasure[],
    private readonly size: number,
    private readonly letterSpacing: number,
  ) {
    this.prefix = [0]
    for (const cluster of clusters) this.prefix.push((this.prefix.at(-1) ?? 0) + cluster.advance)
  }

  /** Width of clusters [from, to). */
  width(from: number, to: number): number {
    if (to <= from) return 0
    const em = (this.prefix[to] ?? 0) - (this.prefix[from] ?? 0)
    return em * this.size + this.letterSpacing * (to - from - 1)
  }

  /** Index after the last non-whitespace cluster in [from, to). */
  trimEnd(from: number, to: number): number {
    let end = to
    while (end > from && this.clusters[end - 1]?.whitespace) end--
    return end
  }
}

/** Greedy line breaking at whitespace; words wider than the line split at grapheme boundaries. */
export function breakLines(
  clusters: readonly ClusterMeasure[],
  options: BreakOptions,
): LineRange[] {
  const meter = new LineMeter(clusters, options.size, options.letterSpacing)
  const toRange = (from: number, to: number): LineRange => {
    const start = clusters[from]?.start ?? 0
    const end = to > from ? (clusters[to - 1]?.end ?? start) : start
    return { start, end, width: meter.width(from, to) }
  }
  if (clusters.length === 0) return [{ start: 0, end: 0, width: 0 }]
  const max = options.maxWidth
  if (max === undefined) return [toRange(0, meter.trimEnd(0, clusters.length))]

  const lines: LineRange[] = []
  let lineStart = 0
  let lineEnd = 0
  for (const word of words(clusters)) {
    const candidateStart = lineEnd > lineStart ? lineStart : word.start
    if (meter.width(candidateStart, word.end) <= max + EPSILON) {
      lineStart = candidateStart
      lineEnd = word.end
      continue
    }
    if (lineEnd > lineStart) lines.push(toRange(lineStart, lineEnd))
    lineStart = word.start
    lineEnd = word.end
    if (meter.width(word.start, word.end) <= max + EPSILON) continue
    let from = word.start
    for (const cut of splitWord(meter, from, word.end, max, clusters, options.graphemeStarts)) {
      lines.push(toRange(from, cut))
      from = cut
    }
    lineStart = from
  }
  if (lineEnd > lineStart || lines.length === 0) lines.push(toRange(lineStart, lineEnd))
  return lines
}

interface Word {
  readonly start: number
  /** After the last non-whitespace cluster. */
  readonly end: number
}

// A word runs up to the end of the whitespace that follows it. Leading spaces stay with the first word.
function words(clusters: readonly ClusterMeasure[]): Word[] {
  const out: Word[] = []
  let start = 0
  let end = 0
  for (let i = 0; i < clusters.length; i++) {
    const cluster = clusters[i]
    if (!cluster?.whitespace) {
      if (i > 0 && clusters[i - 1]?.whitespace && end > start) {
        out.push({ start, end })
        start = i
      }
      end = i + 1
    }
  }
  if (end > start) out.push({ start, end })
  return out
}

// Cut points inside [from, to) so every piece but the last fits. A piece holds at least one unit.
function splitWord(
  meter: LineMeter,
  from: number,
  to: number,
  max: number,
  clusters: readonly ClusterMeasure[],
  graphemeStarts: ReadonlySet<number>,
): number[] {
  const cuts: number[] = []
  let pieceStart = from
  let lastFit = -1
  for (let i = from + 1; i < to; i++) {
    const at = clusters[i]?.start ?? -1
    if (!graphemeStarts.has(at)) continue
    if (meter.width(pieceStart, i) <= max + EPSILON) {
      lastFit = i
      continue
    }
    const cut = lastFit > pieceStart ? lastFit : i
    cuts.push(cut)
    pieceStart = cut
    lastFit = meter.width(pieceStart, i) <= max + EPSILON && i > pieceStart ? i : -1
  }
  return cuts
}
