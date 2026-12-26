import {
  buildVerifyUrl,
  createRecord,
  createSeedSigner,
  deriveKeyId,
  signRecord,
  verifyRecordUrl,
} from '@certinova/record'
import { extractFromPdf } from '@certinova/record/pdf'
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { RenderErrorCode } from '../errors.ts'
import type { Scene } from '../scene/types.ts'
import { HASH_A } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { createPdfDocument, renderPdf } from './document.ts'
import { documentFonts, pageFontRefs, pdfjsText } from './testing/inspect.ts'
import { NAMES, certificate, testResources } from './testing/resources.ts'

const signer = createSeedSigner(new Uint8Array(32).fill(7))
const keyId = deriveKeyId(signer.publicKey)

async function signedUrl(name: string): Promise<string> {
  const record = createRecord({ keyId, project: 'Workshop', recipientName: name, fields: {} })
  return buildVerifyUrl('https://verify.example', await signRecord(record, signer))
}

async function scenes(names: readonly string[]): Promise<Scene[]> {
  const engine = await testEngine()
  const out: Scene[] = []
  for (const name of names) {
    const { scene } = await layoutOk(engine, {
      design: certificate(),
      row: { name, course: 'Data Science', photo: 'priya.jpg' },
      sample: true,
    })
    out.push(scene)
  }
  return out
}

async function combined(pages: readonly Scene[], options = {}): Promise<Uint8Array> {
  const builder = await createPdfDocument(testResources(), options)
  for (const scene of pages) expect((await builder.addPage(scene)).ok).toBe(true)
  return builder.save()
}

function imageXObjects(doc: PDFDocument): number {
  let count = 0
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (
      object instanceof PDFRawStream &&
      object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')
    ) {
      count++
    }
  }
  return count
}

describe('PDF documents', () => {
  it('shares one font object per font key and one image per asset across pages', async () => {
    const pages = await scenes(NAMES.slice(0, 4))
    const keys = new Set(pages.flatMap((scene) => Object.keys(scene.fonts)))
    const bytes = await combined(pages)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(4)
    const fonts = documentFonts(doc)
    expect(fonts.size).toBe(keys.size)
    const firstPage = pageFontRefs(doc.getPage(0)).sort()
    for (const page of doc.getPages()) expect(pageFontRefs(page).sort()).toEqual(firstPage)
    // The logo PNG (opaque, so no soft mask) and the photo JPEG, once each.
    expect(imageXObjects(doc)).toBe(2)
    expect(await pdfjsText(bytes)).toEqual(
      NAMES.slice(0, 4).map((name) => `${name}Data ScienceAVA office`),
    )
  })

  it('writes the same bytes for the same input', async () => {
    const pages = await scenes(NAMES.slice(0, 3))
    const date = new Date(Date.UTC(2026, 2, 5, 12))
    const a = await combined(pages, { title: 'Workshop', date })
    const b = await combined(pages, { title: 'Workshop', date })
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
    const c = await combined(pages)
    expect(Buffer.from(c).equals(Buffer.from(await combined(pages)))).toBe(true)
  })

  it('writes metadata only when given, with CertiNova as producer', async () => {
    const [scene] = await scenes([NAMES[0]!])
    const bare = await PDFDocument.load(await combined([scene!]), { updateMetadata: false })
    expect(bare.getProducer()).toBe('CertiNova')
    expect(bare.getCreationDate()).toBeUndefined()
    expect(bare.getTitle()).toBeUndefined()
    const date = new Date(Date.UTC(2026, 2, 5))
    const full = await PDFDocument.load(
      await combined([scene!], { title: 'प्रिया', author: 'Workshop', date }),
      { updateMetadata: false },
    )
    expect(full.getTitle()).toBe('प्रिया')
    expect(full.getAuthor()).toBe('Workshop')
    expect(full.getCreationDate()?.getTime()).toBe(date.getTime())
  })

  it('attaches a signed record that extracts and verifies', async () => {
    const [scene] = await scenes(['Ada Lovelace'])
    const url = await signedUrl('Ada Lovelace')
    const result = await renderPdf(scene!, testResources(), { record: url })
    if (!result.ok) throw new Error(result.message)
    const extracted = extractFromPdf(result.value)
    expect(extracted).toEqual({ ok: true, value: url })
    if (!extracted.ok) return
    const verified = await verifyRecordUrl(extracted.value, (id) =>
      id.every((byte, i) => byte === keyId[i]) ? signer.publicKey : undefined,
    )
    expect(verified.ok).toBe(true)
    expect(await pdfjsText(result.value)).toEqual(['Ada LovelaceData ScienceAVA office'])
  })

  it('keeps call order for overlapping addPage calls', async () => {
    const pages = await scenes(NAMES.slice(0, 3))
    const builder = await createPdfDocument(testResources())
    const results = await Promise.all(pages.map((scene) => builder.addPage(scene)))
    expect(results.every((result) => result.ok)).toBe(true)
    const texts = await pdfjsText(await builder.save())
    expect(texts.map((text) => text.split('Data')[0])).toEqual(NAMES.slice(0, 3))
  })

  it('skips a page that fails and keeps going', async () => {
    const [good, other] = await scenes(NAMES.slice(0, 2))
    const missing = 'f'.repeat(64)
    const broken: Scene = {
      ...good!,
      ops: good!.ops.map((op) => (op.kind === 'image' ? { ...op, asset: missing } : op)),
    }
    const builder = await createPdfDocument(testResources())
    expect(await builder.addPage(good!)).toEqual({ ok: true, value: undefined })
    expect(await builder.addPage(broken)).toMatchObject({
      ok: false,
      code: RenderErrorCode.AssetMissing,
    })
    expect(builder.pageCount).toBe(1)
    expect((await builder.addPage(other!)).ok).toBe(true)
    const bytes = await builder.save()
    expect((await pdfjsText(bytes)).map((text) => text.split('Data')[0])).toEqual(NAMES.slice(0, 2))
    await expect(builder.save()).rejects.toThrow('already saved')
    await expect(builder.addPage(good!)).rejects.toThrow('already saved')
  })

  it('reports fonts the scene does not describe', async () => {
    const [scene] = await scenes([NAMES[0]!])
    const result = await renderPdf({ ...scene!, fonts: {} }, testResources())
    expect(result).toMatchObject({ ok: false, code: RenderErrorCode.FontMissing })
  })

  it('names a resource once per page however often it is drawn', async () => {
    const [scene] = await scenes([NAMES[0]!])
    const logo = scene!.ops.find((op) => op.kind === 'image')!
    const twice: Scene = { ...scene!, ops: [...scene!.ops, { ...logo, id: 'logo2' }] }
    const result = await renderPdf(twice, testResources())
    if (!result.ok) throw new Error(result.message)
    const doc = await PDFDocument.load(result.value)
    const xObjects = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
    expect(xObjects.keys().map(String)).toEqual(['/X1', '/X2'])
    expect(logo.kind === 'image' && logo.asset).toBe(HASH_A)
  })
})
