import { describe, expect, it } from 'vitest'
import { DirectoryError } from '@certinova/directory-client'
import { computeDesignHash } from '@certinova/record'
import { loadPublishedDesign } from './design.ts'
import { toHex } from './hex.ts'

const bytes = new TextEncoder().encode('CNSNAP' + 'x'.repeat(64))
const hash = computeDesignHash(bytes)

describe('loadPublishedDesign', () => {
  it('returns the bytes when they hash to the record’s d', async () => {
    const asked: string[] = []
    const directory = {
      design: async (hex: string) => {
        asked.push(hex)
        return bytes
      },
    }
    expect(await loadPublishedDesign(directory, hash)).toEqual({ ok: true, bytes })
    expect(asked).toEqual([toHex(hash)])
  })

  it('refuses bytes that hash to something else', async () => {
    const other = new TextEncoder().encode('CNSNAP' + 'y'.repeat(64))
    expect(await loadPublishedDesign({ design: async () => other }, hash)).toEqual({
      ok: false,
      problem: 'mismatch',
    })
  })

  it('tells missing designs from network failures', async () => {
    expect(await loadPublishedDesign({ design: async () => null }, hash)).toEqual({
      ok: false,
      problem: 'not_published',
    })
    const down = {
      design: async () => {
        throw new DirectoryError(0, 'network_error', 'offline')
      },
    }
    expect(await loadPublishedDesign(down, hash)).toEqual({ ok: false, problem: 'unreachable' })
  })
})
