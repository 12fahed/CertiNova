import { describe, expect, it } from 'vitest'
import { cn } from './utils.ts'

describe('cn', () => {
  it('merges conflicting tailwind classes', () => {
    expect(cn('px-2 text-muted', false, 'px-4')).toBe('text-muted px-4')
  })
})
