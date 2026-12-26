/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { createNodeFontSource } from '@certinova/fonts/node'
import { qrMatrix, SAMPLE_VERIFY_URL, type QrElement } from '@certinova/render'
import { design, NAME, qr, text } from '@/test/docs.ts'
import { createRenderService } from './render-service.ts'

describe('previewing a recipient row', () => {
  it('draws the row values and keeps the verify QR on the sample URL', async () => {
    const service = createRenderService({
      assets: { read: async () => undefined, put: async () => never(), list: async () => [] },
      fonts: createNodeFontSource(),
    })
    const doc = design([text('name', { runs: [{ field: 'name' }] }), verifyQr()])
    const result = await service.layout(doc, { row: { [NAME.key]: 'Priya Sharma' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const ops = result.value.scene.ops
    const name = ops.find((op) => op.id === 'name')
    expect(name?.kind === 'text' && name.runs.map((r) => r.text).join('')).toBe('Priya Sharma')
    const code = ops.find((op) => op.id === 'verify')
    expect(code?.kind === 'qr' && code.matrix).toEqual(qrMatrix(SAMPLE_VERIFY_URL))
    await service.dispose()
  })
})

function verifyQr(): QrElement {
  const { runs: _runs, ...rest } = qr('verify', { width: 120, height: 120 })
  return { ...rest, kind: 'verify' }
}

function never(): never {
  throw new Error('not used')
}
