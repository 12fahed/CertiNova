/** Lengths the studio shows. Designs always store PDF points. */
export type LengthUnit = 'mm' | 'in' | 'pt'

export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'in', 'pt']

const PT_PER_UNIT: Record<LengthUnit, number> = { mm: 72 / 25.4, in: 72, pt: 1 }
const DECIMALS: Record<LengthUnit, number> = { mm: 1, in: 2, pt: 1 }

export function toPt(value: number, unit: LengthUnit): number {
  return value * PT_PER_UNIT[unit]
}

export function fromPt(pt: number, unit: LengthUnit): number {
  return pt / PT_PER_UNIT[unit]
}

export function mmToPt(mm: number): number {
  return toPt(mm, 'mm')
}

export function ptToMm(pt: number): number {
  return fromPt(pt, 'mm')
}

/** Rounded for display and editing, e.g. 74.1 (mm). */
export function roundLength(pt: number, unit: LengthUnit): number {
  const factor = 10 ** DECIMALS[unit]
  return Math.round(fromPt(pt, unit) * factor) / factor
}

/** Rounds pt to 0.01, enough for print and free of float noise. */
export function roundPt(pt: number): number {
  return Math.round(pt * 100) / 100 || 0
}

/** "74.1 mm" */
export function formatLength(pt: number, unit: LengthUnit): string {
  return `${roundLength(pt, unit)} ${unit}`
}
