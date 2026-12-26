/// <reference types="node" />
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import { createNodeFontSource } from '@certinova/fonts/node'
import {
  createLayoutEngine,
  loadHarfBuzzShaper,
  parseDesign,
  sampleRow,
  type DesignDocument,
  type LayoutEngine,
  type LayoutResult,
  type RowValues,
} from '@certinova/render'
import { renderPdf } from '@certinova/render/pdf'
import { PDFDocument } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { STARTERS } from './index.ts'

// Set to a folder to also write each render there, for a visual check (pdftoppm).
const PREVIEW_DIR = process.env['STARTERS_PREVIEW_DIR'] || undefined

const LONG_NAMES = {
  latin: 'Venkataraghavan Srinivasan Iyer',
  devanagari: 'क्षत्रिय त्र्यंबक श्रीनिवासन',
}

const SYSTEM = {
  shortId: 'K7QX-2M9D',
  issueDate: new Date(Date.UTC(2027, 2, 28)),
  expiryDate: null,
}

const PHOTO_KEY = 'photo:sample'

/** A small RGB PNG with a soft gradient, standing in for a recipient photo. */
function samplePhoto(size = 64): Uint8Array {
  const rows: number[] = []
  for (let y = 0; y < size; y++) {
    rows.push(0)
    for (let x = 0; x < size; x++) rows.push(150 + x, 160 + y, 175)
  }
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(rows))),
    chunk('IEND', new Uint8Array()),
  ])
}

const fonts = { bundled: createNodeFontSource() }
let engine: LayoutEngine

beforeAll(async () => {
  engine = createLayoutEngine({
    shaper: await loadHarfBuzzShaper(),
    fonts,
    assets: {
      imageSize: async () => undefined,
      photo: async () => ({ asset: PHOTO_KEY, width: 64, height: 64 }),
    },
  })
})

async function layout(design: DesignDocument, row: RowValues): Promise<LayoutResult> {
  const result = await engine.layout({ design, row, system: SYSTEM, sample: true })
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  return result.value
}

function nameKey(design: DesignDocument): string {
  const field = design.fields.find((f) => f.role === 'name')
  if (field === undefined) throw new Error('no name field')
  return field.key
}

it('has unique ids', () => {
  expect(new Set(STARTERS.map((s) => s.id)).size).toBe(STARTERS.length)
})

describe.each(STARTERS.map((s) => [s.id, s] as const))('%s', (_id, starter) => {
  let bytes: Uint8Array
  let sha256: string
  let design: DesignDocument

  beforeAll(async () => {
    bytes = new Uint8Array(await readFile(starter.template))
    sha256 = createHash('sha256').update(bytes).digest('hex')
    design = starter.createDocument(sha256)
  })

  it('has a small, text-free template of the paper size', async () => {
    expect(bytes.length).toBeLessThan(20_000)
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('/Font')
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(1)
    const page = pdf.getPage(0).getSize()
    expect(page.width).toBeCloseTo(starter.paper.width, 2)
    expect(page.height).toBeCloseTo(starter.paper.height, 2)
  })

  it('is a valid design on the template', () => {
    const parsed = parseDesign(JSON.parse(JSON.stringify(design)))
    expect(parsed.ok && parsed.value).toEqual(design)
    expect(design.page).toMatchObject({
      width: starter.paper.width,
      height: starter.paper.height,
      background: { kind: 'pdf', asset: sha256, page: 0 },
    })
    expect(design.fields.filter((f) => f.role === 'name')).toHaveLength(1)
    expect(design.elements.some((e) => e.type === 'qr')).toBe(true)
  })

  const rows: [string, (d: DesignDocument) => RowValues][] = [
    ['samples', (d) => sampleRow(d)],
    ['a long Latin name', (d) => ({ ...sampleRow(d), [nameKey(d)]: LONG_NAMES.latin })],
    ['a long Devanagari name', (d) => ({ ...sampleRow(d), [nameKey(d)]: LONG_NAMES.devanagari })],
  ]

  it.each(rows)('fits %s and renders to PDF', async (label, row) => {
    const { scene, report } = await layout(design, row(design))
    expect(report.overflows).toEqual([])
    expect(report.substitutions).toEqual([])
    expect(report.missingAssets).toEqual([])
    expect(report.missingPhotos).toEqual([])
    if (label === 'samples') expect(report.fallbacks).toEqual([])

    const pdf = await renderPdf(scene, {
      fonts,
      assets: async (key) => {
        if (key === sha256) return { bytes, mime: 'application/pdf' }
        if (key === PHOTO_KEY) return { bytes: samplePhoto(), mime: 'image/png' }
        return undefined
      },
    })
    expect(pdf.ok).toBe(true)
    if (PREVIEW_DIR !== undefined && pdf.ok) {
      await mkdir(PREVIEW_DIR, { recursive: true })
      const suffix = label === 'samples' ? '' : `-${label.split(' ').at(-2)}`
      await writeFile(`${PREVIEW_DIR}/${starter.id}${suffix}.pdf`, pdf.value)
    }
  })
})
