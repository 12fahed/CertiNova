/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import type { ImageCodec } from './image-convert.ts'
import { webpToPng } from './image-convert.ts'
import { displayedSize, PdfReadError, readPdfPages } from './pdf-pages.ts'
import { storeTemplate } from './store-template.ts'
import { checkFile, MAX_TEMPLATE_BYTES, sniffFormat } from './template-file.ts'
import { matchImageSize, prepareImage, prepareTemplate, templatePageSize } from './template.ts'

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0]
const WEBP_HEAD = [...'RIFF']
  .map((c) => c.charCodeAt(0))
  .concat(
    [0, 0, 0, 0],
    [...'WEBP'].map((c) => c.charCodeAt(0)),
  )
const bytes = (head: number[], size = 64) => {
  const out = new Uint8Array(size)
  out.set(head)
  return out
}
const file = (data: Uint8Array, name: string) => new File([data as Uint8Array<ArrayBuffer>], name)

function fakeCodec(width = 300, height = 200) {
  const codec = {
    closed: 0,
    decode: vi.fn(async () => ({ width, height, close: () => void codec.closed++ })),
    encodePng: vi.fn(async () => bytes(PNG_HEAD, 16)),
  } satisfies ImageCodec & { closed: number }
  return codec
}

describe('file checks', () => {
  it('knows formats by their first bytes', () => {
    expect(sniffFormat(bytes(PNG_HEAD))).toBe('png')
    expect(sniffFormat(bytes(JPEG_HEAD))).toBe('jpeg')
    expect(sniffFormat(bytes(WEBP_HEAD))).toBe('webp')
    expect(sniffFormat(new TextEncoder().encode('\n%PDF-1.7\n'))).toBe('pdf')
    expect(sniffFormat(new TextEncoder().encode('GIF89a'))).toBeNull()
  })

  it('refuses files over 10 MB with their size', () => {
    const check = checkFile({ name: 'big.png', size: MAX_TEMPLATE_BYTES + 1 }, bytes(PNG_HEAD))
    expect(check).toEqual({
      ok: false,
      message: '“big.png” is 10 MB. Templates can be up to 10 MB.',
    })
    expect(checkFile({ name: 'ok.png', size: MAX_TEMPLATE_BYTES }, bytes(PNG_HEAD)).ok).toBe(true)
    const larger = checkFile({ name: 'big.pdf', size: 12_400_000 }, bytes(PNG_HEAD))
    expect(larger.ok ? '' : larger.message).toContain('12.4 MB')
  })

  it('refuses other formats and empty files', () => {
    const gif = checkFile({ name: 'a.gif', size: 10 }, new TextEncoder().encode('GIF89a'))
    expect(gif).toEqual({ ok: false, message: '“a.gif” is not a PNG, JPEG, WebP or PDF file.' })
    expect(checkFile({ name: 'e.png', size: 0 }, new Uint8Array()).ok).toBe(false)
    const pdfAsImage = checkFile(
      { name: 'x.pdf', size: 10 },
      new TextEncoder().encode('%PDF-1.4'),
      { formats: ['png', 'jpeg', 'webp'], what: 'Images' },
    )
    expect(pdfAsImage.ok ? '' : pdfAsImage.message).toBe('“x.pdf” is not a PNG, JPEG or WebP file.')
  })
})

describe('WebP conversion', () => {
  it('decodes, re-encodes as PNG and frees the bitmap', async () => {
    const codec = fakeCodec(120, 80)
    const png = await webpToPng(bytes(WEBP_HEAD), codec)
    expect(codec.decode).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/webp')
    expect(png).toEqual({ bytes: bytes(PNG_HEAD, 16), width: 120, height: 80 })
    expect(codec.closed).toBe(1)
  })

  it('stores uploads as PNG with a .png name', async () => {
    const codec = fakeCodec()
    const result = await prepareTemplate(file(bytes(WEBP_HEAD), 'Border.WEBP'), { codec })
    expect(result.ok && result.template).toMatchObject({
      kind: 'image',
      name: 'Border.png',
      mime: 'image/png',
      convertedFromWebp: true,
      pixels: { width: 300, height: 200 },
    })
  })

  it('reports an image the browser cannot decode', async () => {
    const codec = fakeCodec()
    codec.decode.mockRejectedValueOnce(new Error('bad'))
    const result = await prepareImage(file(bytes(PNG_HEAD), 'logo.png'), codec)
    expect(result).toEqual({ ok: false, message: '“logo.png” could not be opened as an image.' })
  })
})

describe('PDF pages', () => {
  it('turns the crop box by /Rotate', () => {
    expect(displayedSize({ width: 612, height: 792 }, 0)).toEqual({ width: 612, height: 792 })
    expect(displayedSize({ width: 612, height: 792 }, 90)).toEqual({ width: 792, height: 612 })
    expect(displayedSize({ width: 612, height: 792 }, -270)).toEqual({ width: 792, height: 612 })
    expect(displayedSize({ width: 612, height: 792 }, 180)).toEqual({ width: 612, height: 792 })
  })

  it('reads every page size, crop box and rotation included', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([842, 595])
    const turned = pdf.addPage([612, 792])
    turned.setRotation(degrees(90))
    const cropped = pdf.addPage([600, 600])
    cropped.setCropBox(50, 50, 300, 200)
    const pages = await readPdfPages(await pdf.save())
    expect(pages).toEqual([
      { width: 842, height: 595 },
      { width: 792, height: 612 },
      { width: 300, height: 200 },
    ])
  })

  it('reads the starter templates', async () => {
    const data = readFileSync(
      new URL('../../starters/templates/formal-achievement.pdf', import.meta.url),
    )
    const pages = await readPdfPages(new Uint8Array(data))
    expect(pages).toEqual([{ width: 792, height: 612 }])
  })

  it('refuses files pdf-lib cannot read', async () => {
    await expect(
      readPdfPages(new TextEncoder().encode('%PDF-1.4 nonsense')),
    ).rejects.toBeInstanceOf(PdfReadError)
  })

  it('explains a broken PDF upload', async () => {
    const result = await prepareTemplate(file(new TextEncoder().encode('%PDF-1.4 junk'), 'a.pdf'), {
      readPdf: () => Promise.reject(new PdfReadError('encrypted')),
    })
    expect(result.ok ? '' : result.message).toContain('password-protected')
  })
})

describe('page size for a template', () => {
  const image = {
    kind: 'image' as const,
    name: 'bg.png',
    mime: 'image/png' as const,
    bytes: new Uint8Array(),
    pixels: { width: 1754, height: 1240 },
    convertedFromWebp: false,
  }

  it('matches an image at 150 dpi', () => {
    expect(matchImageSize({ width: 1500, height: 1000 })).toEqual({
      size: { width: 720, height: 480 },
      scaled: false,
    })
  })

  it('scales images too small or too large for a page', () => {
    const tiny = matchImageSize({ width: 100, height: 50 })
    expect(tiny.size.height).toBe(72)
    expect(tiny.size.width).toBe(144)
    expect(tiny.scaled).toBe(true)
    const huge = matchImageSize({ width: 60_000, height: 30_000 })
    expect(huge.size).toEqual({ width: 14_400, height: 7200 })
  })

  it('uses paper, match or keep for images, and the page itself for PDFs', () => {
    expect(
      templatePageSize(image, { kind: 'paper', paper: 'a4', orientation: 'portrait' }),
    ).toEqual({
      ok: true,
      size: { width: 595.28, height: 841.89 },
    })
    const keep = { width: 500, height: 400 }
    expect(templatePageSize(image, { kind: 'keep', size: keep })).toEqual({ ok: true, size: keep })
    const pdf = {
      kind: 'pdf' as const,
      name: 'a.pdf',
      mime: 'application/pdf' as const,
      bytes: new Uint8Array(),
      pages: [
        { width: 612, height: 792 },
        { width: 20, height: 20 },
      ],
    }
    expect(templatePageSize(pdf, { kind: 'keep', size: keep }, 0)).toEqual({
      ok: true,
      size: { width: 612, height: 792 },
    })
    expect(templatePageSize(pdf, { kind: 'match' }, 1).ok).toBe(false)
  })

  it('stores the template and builds the background', async () => {
    const put = vi.fn(async () => ({ sha256: 'f'.repeat(64) }) as never)
    const stored = await storeTemplate({ put }, image, { kind: 'match' })
    expect(put).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'template', mime: 'image/png' }),
    )
    expect(stored).toEqual({
      ok: true,
      background: { kind: 'image', asset: 'f'.repeat(64), fit: 'cover' },
      size: { width: 841.92, height: 595.2 },
    })
  })
})
