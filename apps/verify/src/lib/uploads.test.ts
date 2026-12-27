import { describe, expect, it, vi } from 'vitest'
import { embedInPng } from '@certinova/record/png'
import { pdfWithLink, signed, tinyPng } from '@/test/fixtures.ts'
import { MAX_UPLOAD_BYTES, UPLOAD_MESSAGES, readUpload, type UploadDeps } from './uploads.ts'

function decoder(values: string[] = []) {
  const decode = vi.fn(async (_image: Blob) => values)
  const load = vi.fn(async () => decode)
  const deps: UploadDeps = { decodeQr: load }
  return { deps, load, decode }
}

const file = (bytes: Uint8Array, type = '') => new Blob([new Uint8Array(bytes)], { type })

describe('readUpload', () => {
  it('reads the link embedded in a PDF without loading the QR decoder', async () => {
    const { fragment } = await signed()
    const { deps, load } = decoder()
    const pdf = pdfWithLink(`https://verify.example/#${fragment}`)
    expect(await readUpload(file(pdf, 'application/pdf'), deps)).toEqual({
      ok: true,
      fragment,
      source: 'pdf',
    })
    expect(load).not.toHaveBeenCalled()
  })

  it('asks for a scan when a PDF lost its link', async () => {
    const { deps, load } = decoder()
    expect(await readUpload(file(pdfWithLink(null)), deps)).toEqual({
      ok: false,
      problem: 'pdf_without_record',
    })
    expect(load).not.toHaveBeenCalled()
    expect(UPLOAD_MESSAGES.pdf_without_record).toMatch(/Scan the QR code/)
  })

  it('reads the link embedded in a PNG', async () => {
    const { fragment } = await signed()
    const { deps, load } = decoder()
    const png = embedInPng(tinyPng(), `https://verify.example/#${fragment}`)
    expect(await readUpload(file(png, 'image/png'), deps)).toEqual({
      ok: true,
      fragment,
      source: 'png',
    })
    expect(load).not.toHaveBeenCalled()
  })

  it('decodes the QR code of a PNG without an embedded link', async () => {
    const { fragment } = await signed()
    const { deps, decode } = decoder(['https://example.com', `https://verify.example/#${fragment}`])
    expect(await readUpload(file(tinyPng(), 'image/png'), deps)).toEqual({
      ok: true,
      fragment,
      source: 'qr',
    })
    expect(decode).toHaveBeenCalledOnce()
  })

  it('decodes photos and screenshots', async () => {
    const { fragment } = await signed()
    const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0)
    expect(await readUpload(file(jpeg), decoder([fragment]).deps)).toMatchObject({
      ok: true,
      source: 'qr',
    })
    expect(await readUpload(file(jpeg), decoder([]).deps)).toEqual({
      ok: false,
      problem: 'no_qr_code',
    })
    expect(await readUpload(file(jpeg), decoder(['https://example.com']).deps)).toEqual({
      ok: false,
      problem: 'not_certinova',
    })
  })

  it('treats a failing decoder as no QR code', async () => {
    const deps: UploadDeps = { decodeQr: async () => async () => Promise.reject(new Error('x')) }
    expect(await readUpload(file(tinyPng(), 'image/png'), deps)).toEqual({
      ok: false,
      problem: 'no_qr_code',
    })
  })

  it('refuses other and very large files', async () => {
    const { deps, load } = decoder()
    expect(await readUpload(file(new TextEncoder().encode('hello'), 'text/plain'), deps)).toEqual({
      ok: false,
      problem: 'unsupported',
    })
    const large = { size: MAX_UPLOAD_BYTES + 1, type: 'application/pdf' } as Blob
    expect(await readUpload(large, deps)).toEqual({ ok: false, problem: 'too_large' })
    expect(load).not.toHaveBeenCalled()
  })
})
