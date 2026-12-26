/** Shrink step in pt. Sizes tried are `min + k * SIZE_STEP`, plus `max` itself. */
export const SIZE_STEP = 0.25

/**
 * The largest size from `max` down to `min` for which `fits` holds, by binary search over the
 * step grid. Returns `min` when nothing fits.
 */
export function chooseSize(max: number, min: number, fits: (size: number) => boolean): number {
  if (fits(max)) return max
  const at = (k: number) => Math.round((min + k * SIZE_STEP) * 1e6) / 1e6
  let hi = Math.floor((max - min) / SIZE_STEP + 1e-9)
  if (at(hi) >= max) hi--
  if (hi <= 0 || !fits(min)) return min
  let lo = 0
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (fits(at(mid))) lo = mid
    else hi = mid - 1
  }
  return at(lo)
}
