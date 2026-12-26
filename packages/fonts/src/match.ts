import { getBundledFamily } from './manifest.ts'
import type { BundledFontFile, FontMatch, FontRequest } from './types.ts'

/** Picks the file for a request: same slant if the family has it, then the nearest weight. */
export function matchFont(request: FontRequest): FontMatch | undefined {
  const family = getBundledFamily(request.family)
  if (!family) return undefined
  const sameSlant = family.files.filter((file) => file.italic === request.italic)
  const candidates = sameSlant.length > 0 ? sameSlant : family.files
  let best: BundledFontFile | undefined
  for (const file of candidates) {
    if (!best || closer(file, best, request.weight)) best = file
  }
  if (!best) return undefined
  return {
    family,
    file: best,
    weight: Math.min(Math.max(request.weight, best.weight.min), best.weight.max),
    italicMatched: best.italic === request.italic,
  }
}

function distance(file: BundledFontFile, weight: number): number {
  if (weight < file.weight.min) return file.weight.min - weight
  if (weight > file.weight.max) return weight - file.weight.max
  return 0
}

// On a tie, light requests prefer the lighter file and bold requests the heavier one.
function closer(a: BundledFontFile, b: BundledFontFile, weight: number): boolean {
  const da = distance(a, weight)
  const db = distance(b, weight)
  if (da !== db) return da < db
  return weight <= 500 ? a.weight.min < b.weight.min : a.weight.max > b.weight.max
}
