import { describe, expect, it } from 'vitest'
import { BUDGET, descendants, overBudget, peak } from '../scripts/perf.ts'

const run = { totalMs: 60_000, pauseReactsMs: 100 }

describe('perf script', () => {
  it('follows the process tree down from the app', () => {
    const parents = new Map([
      [10, 1],
      [11, 10],
      [12, 11],
      [20, 1],
    ])
    expect(descendants(10, parents)).toEqual([11, 12])
  })

  it('takes the peak of each kind of memory within a window', () => {
    const samples = [
      { at: 1, app: 100, web: 300, total: 450 },
      { at: 2, app: 120, web: 280, total: 420 },
      { at: 3, app: 90, web: 600, total: 700 },
    ]
    expect(peak(samples)).toEqual({ appMb: 120, webMb: 600, totalMb: 700 })
    expect(peak(samples, 1, 2)).toEqual({ appMb: 120, webMb: 300, totalMb: 450 })
  })

  it('lists numbers over budget and missing ones', () => {
    const results = {
      importMs: 1000,
      gridScroll: { frameMaxMs: 40 },
      pdfFiles: run,
      pngFiles: { ...run, pauseReactsMs: BUDGET.reactsMs + 1 },
      zipOfPdfs: run,
      combinedPdf: run,
      cancelReactsMs: 200,
      memory: { totalMb: 900 },
    }
    expect(overBudget(results)).toEqual([`pngFiles pause: 1001 (budget ${BUDGET.reactsMs})`])
    expect(overBudget({ ...results, importMs: undefined })).toEqual([
      `import: missing (budget ${BUDGET.importMs})`,
      `pngFiles pause: 1001 (budget ${BUDGET.reactsMs})`,
    ])
  })
})
