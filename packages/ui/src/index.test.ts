import { describe, expect, it } from 'vitest'
import { cx } from './index.ts'

describe('cx', () => {
  it('joins truthy class names', () => {
    expect(cx('a', false, null, undefined, 'b')).toBe('a b')
  })
})
