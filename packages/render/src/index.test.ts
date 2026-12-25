import { describe, expect, it } from 'vitest'
import { mmToPx } from './index.ts'

describe('mmToPx', () => {
  it('converts one inch at the given dpi', () => {
    expect(mmToPx(25.4)).toBe(96)
    expect(mmToPx(25.4, 300)).toBe(300)
  })
})
