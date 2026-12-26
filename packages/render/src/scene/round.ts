/** Rounds to 1/1000 pt so scenes stay compact and stable. */
export function round(value: number): number {
  const rounded = Math.round(value * 1000) / 1000
  return Object.is(rounded, -0) ? 0 : rounded
}
