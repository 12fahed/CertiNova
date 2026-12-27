/** Rows per second over a sliding window, and the time left at that rate. */
export interface RateMeter {
  record(done: number, at: number): void
  /** Null until there is enough to measure. */
  rate(): number | null
  secondsLeft(done: number, total: number): number | null
  /** Forget the samples, for example after a pause. */
  reset(): void
}

export function createRateMeter(windowMs = 5000, minSpanMs = 250): RateMeter {
  let samples: { done: number; at: number }[] = []
  const meter: RateMeter = {
    record(done, at) {
      samples.push({ done, at })
      while (samples.length > 2 && at - samples[1]!.at >= windowMs) samples.shift()
    },
    rate() {
      const first = samples[0]
      const last = samples.at(-1)
      if (!first || !last || last.at - first.at < minSpanMs) return null
      return ((last.done - first.done) * 1000) / (last.at - first.at)
    },
    secondsLeft(done, total) {
      const rate = meter.rate()
      return rate === null || rate <= 0 ? null : Math.max(0, total - done) / rate
    },
    reset() {
      samples = []
    },
  }
  return meter
}
