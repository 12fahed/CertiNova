import { describe, expect, it } from 'vitest'
import { OG_HEIGHT, OG_WIDTH, renderOgCard, rendererFingerprint } from './render.ts'

describe('renderOgCard', () => {
  it('draws a 1200×630 PNG', () => {
    const png = renderOgCard({
      eyebrow: 'Docs',
      title: 'A title long enough to wrap onto a second line of the card, and then some more words',
      description: 'A short description.',
      host: 'certinova.example',
    })
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(view.getUint32(16)).toBe(OG_WIDTH)
    expect(view.getUint32(20)).toBe(OG_HEIGHT)
  })

  it('has a fingerprint that covers the renderer and fonts', () => {
    expect(rendererFingerprint()).toMatch(/^[0-9a-f]{16}$/)
    expect(rendererFingerprint()).toBe(rendererFingerprint())
  })
})
