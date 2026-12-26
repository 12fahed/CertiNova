import { describe, expect, it, vi } from 'vitest'
import { parseDesign } from '@certinova/render'
import { hideVerifyQrs } from '@/lib/design/verify-qr.ts'
import { STARTERS } from '@/starters/index.ts'
import { bundledStarterSource, starterOption } from './bundled-starters.ts'
import { sha256Hex } from './starter-source.ts'

describe('bundled starters', () => {
  it('lists every starter', async () => {
    const options = await bundledStarterSource.list()
    expect(options.map((o) => o.id)).toEqual(STARTERS.map((s) => s.id))
    expect(options[0]!.detail).toBe(`${STARTERS[0]!.paper.size} ${STARTERS[0]!.paper.orientation}`)
  })

  it('fetches the template once and builds the document from its hash', async () => {
    const fetchBytes = vi.fn(async () => new TextEncoder().encode('%PDF-1.7'))
    const option = starterOption(STARTERS[0]!, fetchBytes)
    const [first] = await option.assets()
    await option.assets()
    expect(fetchBytes).toHaveBeenCalledOnce()
    expect(first).toMatchObject({ kind: 'template', mime: 'application/pdf' })
    const hash = await sha256Hex(first!.bytes)
    const doc = option.createDocument([hash])
    expect(doc.page.background).toEqual({ kind: 'pdf', asset: hash, page: 0 })
    expect(parseDesign(doc).ok).toBe(true)
  })

  it('stays valid with verify codes hidden', () => {
    for (const starter of STARTERS) {
      const doc = hideVerifyQrs(starter.createDocument('b'.repeat(64)))
      expect(parseDesign(doc).ok).toBe(true)
      expect(doc.elements.some((e) => e.type === 'qr' && e.kind === 'verify' && !e.hidden)).toBe(
        false,
      )
    }
  })
})
