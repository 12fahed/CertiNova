import { mmToPt, ptToMm, roundPt } from './units.ts'

// FORMAT.md limits, copied so the project list does not load the render engine. A test keeps them
// equal to MIN_PAGE_SIDE and MAX_PAGE_SIDE.
export const MIN_PAGE_PT = 72
export const MAX_PAGE_PT = 14_400

export interface PageSize {
  /** pt */
  readonly width: number
  /** pt */
  readonly height: number
}

export type PaperId = 'a4' | 'letter'
export type Orientation = 'landscape' | 'portrait'

interface Paper {
  readonly label: string
  /** Short side, mm. */
  readonly short: number
  /** Long side, mm. */
  readonly long: number
}

export const PAPERS: Readonly<Record<PaperId, Paper>> = {
  a4: { label: 'A4', short: 210, long: 297 },
  letter: { label: 'Letter', short: 215.9, long: 279.4 },
}

export type PaperChoice =
  | { readonly kind: 'paper'; readonly paper: PaperId; readonly orientation: Orientation }
  | { readonly kind: 'custom'; readonly widthMm: number; readonly heightMm: number }

export const PAPER_PRESETS: readonly { paper: PaperId; orientation: Orientation }[] = [
  { paper: 'a4', orientation: 'landscape' },
  { paper: 'a4', orientation: 'portrait' },
  { paper: 'letter', orientation: 'landscape' },
  { paper: 'letter', orientation: 'portrait' },
]

export const DEFAULT_PAPER: PaperChoice = { kind: 'paper', paper: 'a4', orientation: 'landscape' }

export function paperSize(paper: PaperId, orientation: Orientation): PageSize {
  const { short, long } = PAPERS[paper]
  const [w, h] = orientation === 'landscape' ? [long, short] : [short, long]
  return { width: roundPt(mmToPt(w)), height: roundPt(mmToPt(h)) }
}

export function paperLabel(paper: PaperId, orientation: Orientation): string {
  return `${PAPERS[paper].label} ${orientation}`
}

export const PAGE_SIDE_MM = {
  min: Math.ceil(ptToMm(MIN_PAGE_PT)),
  max: Math.floor(ptToMm(MAX_PAGE_PT)),
}

export type SizeResult =
  { readonly ok: true; readonly size: PageSize } | { readonly ok: false; readonly message: string }

export function isPageSideValid(pt: number): boolean {
  return Number.isFinite(pt) && pt >= MIN_PAGE_PT && pt <= MAX_PAGE_PT
}

export function resolvePaper(choice: PaperChoice): SizeResult {
  if (choice.kind === 'paper')
    return { ok: true, size: paperSize(choice.paper, choice.orientation) }
  const width = roundPt(mmToPt(choice.widthMm))
  const height = roundPt(mmToPt(choice.heightMm))
  if (!isPageSideValid(width) || !isPageSideValid(height)) {
    return {
      ok: false,
      message: `Each side must be between ${PAGE_SIDE_MM.min} and ${PAGE_SIDE_MM.max} mm.`,
    }
  }
  return { ok: true, size: { width, height } }
}

/** "A4 landscape", or the size in mm for anything else. */
export function describePageSize(size: PageSize): string {
  for (const { paper, orientation } of PAPER_PRESETS) {
    const preset = paperSize(paper, orientation)
    if (Math.abs(preset.width - size.width) < 1 && Math.abs(preset.height - size.height) < 1) {
      return paperLabel(paper, orientation)
    }
  }
  const mm = (pt: number) => Math.round(ptToMm(pt))
  return `${mm(size.width)} × ${mm(size.height)} mm`
}
