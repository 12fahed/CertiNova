import {
  buildVerifyUrl,
  createRecord,
  createSeedSigner,
  deriveKeyId,
  signRecord,
  verifyRecordUrl,
} from '@certinova/record'
import { extractFromPdf } from '@certinova/record/pdf'
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { RECORD_PDF_SAVE_OPTIONS, attachRecordToPdf, savePdfWithRecord } from './pdf-record.ts'

const signer = createSeedSigner(new Uint8Array(32).fill(7))
const keyId = deriveKeyId(signer.publicKey)
const resolve = (id: Uint8Array) =>
  id.every((byte, i) => byte === keyId[i]) ? signer.publicKey : undefined

async function signedUrl(name = 'Ada Lovelace'): Promise<string> {
  const record = createRecord({
    keyId,
    project: 'Workshop',
    recipientName: name,
    fields: { grade: 'A' },
  })
  return buildVerifyUrl('https://verify.example', await signRecord(record, signer))
}

async function onePagePdf(): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([842, 595])
  page.drawText('Certificate of Completion', {
    x: 72,
    y: 500,
    size: 32,
    font: await doc.embedFont(StandardFonts.Helvetica),
  })
  return doc
}

describe('PDF record embedding', () => {
  it('round-trips write → extract → verify', async () => {
    const url = await signedUrl()
    const bytes = await savePdfWithRecord(await onePagePdf(), url)
    const extracted = extractFromPdf(bytes)
    expect(extracted).toEqual({ ok: true, value: url })
    if (!extracted.ok) return
    const verified = await verifyRecordUrl(extracted.value, resolve)
    expect(verified.ok).toBe(true)
  })

  it('stores an uncompressed XMP stream and the Info entry', async () => {
    const url = await signedUrl()
    const bytes = await savePdfWithRecord(await onePagePdf(), url)
    expect(new TextDecoder('latin1').decode(bytes)).toContain(`/CertiNovaRecord (${url})`)
    const loaded = await PDFDocument.load(bytes)
    const metadata = loaded.catalog.lookup(PDFName.of('Metadata'))
    expect(metadata).toBeInstanceOf(PDFRawStream)
    const stream = metadata as PDFRawStream
    expect(stream.dict.get(PDFName.of('Filter'))).toBeUndefined()
    expect(new TextDecoder().decode(stream.contents)).toContain(
      `<certinova:record>${url}</certinova:record>`,
    )
    const info = loaded.context.lookup(loaded.context.trailerInfo.Info, PDFDict)
    expect(info.lookup(PDFName.of('CertiNovaRecord'), PDFString).decodeText()).toBe(url)
  })

  it('still finds the XMP copy when saved with object streams', async () => {
    const url = await signedUrl()
    const doc = await onePagePdf()
    attachRecordToPdf(doc, url)
    expect(extractFromPdf(await doc.save())).toEqual({ ok: true, value: url })
  })

  it('replaces an earlier record on the same document', async () => {
    const doc = await onePagePdf()
    attachRecordToPdf(doc, await signedUrl('First Name'))
    const second = await signedUrl('Second Name')
    attachRecordToPdf(doc, second)
    expect(extractFromPdf(await doc.save(RECORD_PDF_SAVE_OPTIONS))).toEqual({
      ok: true,
      value: second,
    })
  })

  it('rejects anything that is not a verify URL', async () => {
    const doc = await onePagePdf()
    expect(() => attachRecordToPdf(doc, 'hello')).toThrow(TypeError)
    expect(() => attachRecordToPdf(doc, 'https://verify.example/#ab.cd\n')).toThrow(TypeError)
  })
})
