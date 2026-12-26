import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createNodeFontSource } from '@certinova/fonts/node'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Background } from '../../design/types.ts'
import type { FontAssetLoader } from '../../fonts/types.ts'
import { image, photo, qr, text, font } from '../../testing/elements.ts'
import { HASH_A, HASH_B, design } from '../../testing/fixtures.ts'
import type { PdfAsset, PdfResources } from '../types.ts'
import { PHOTO_JPEG, makePng } from './images.ts'

export const NAMES = [
  'क्षत्रिय',
  'श्री',
  'प्रिया',
  'कृष्ण',
  'अर्जुन',
  'द्वारका',
  'हिन्दी',
  'ज़ैनब',
  'त्र्यंबक',
  'स्त्री',
  'शर्मा',
  'विद्या',
  'ट्रक',
  'रुपये',
  'दृष्टि',
]

/** 400 × 200 PNG (the size fixtures give HASH_A): left half red, right half blue. */
export const LOGO_PNG = makePng(400, 200, (x) =>
  x < 200 ? [220, 30, 30, 255] : [30, 30, 220, 255],
)

export { font, image, photo, qr, text } from '../../testing/elements.ts'

/** Uploaded fonts, by SHA-256. */
export class FontAssets {
  private readonly fonts = new Map<string, Uint8Array>()

  add(bytes: Uint8Array): string {
    const sha = createHash('sha256').update(bytes).digest('hex')
    this.fonts.set(sha, bytes)
    return sha
  }

  readonly load: FontAssetLoader = async (sha) => this.fonts.get(sha)
}

export function testResources(
  extra: Record<string, PdfAsset> = {},
  fonts: FontAssetLoader = async () => undefined,
): PdfResources {
  const assets: Record<string, PdfAsset> = {
    [HASH_A]: { bytes: LOGO_PNG, mime: 'image/png' },
    [HASH_B]: { bytes: PHOTO_JPEG, mime: 'image/jpeg' },
    ...extra,
  }
  return {
    fonts: { bundled: createNodeFontSource(), assets: fonts },
    assets: async (key) => assets[key],
  }
}

/** Source Serif 4 Regular OTF (CFF outlines), from github.com/adobe-fonts/source-serif. */
export function sourceSerifOtf(): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL('./fixtures/SourceSerif4-Regular.otf', import.meta.url)),
  )
}

/**
 * The same font with its `CFF ` table tagged `CFF2`, as a variable OpenType font's directory
 * reads. The table data stays CFF; only the directory says CFF2.
 */
export function cff2Directory(otf: Uint8Array): Uint8Array {
  const out = otf.slice()
  const view = new DataView(out.buffer)
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16
    if (String.fromCharCode(...out.subarray(at, at + 4)) === 'CFF ') out.set([0x32], at + 3)
  }
  return out
}

/**
 * The real CFF2 font is 1.9 MB and not in the repo. Set CERTINOVA_OTF_DIR to a folder with
 * SourceSerif4Variable-Roman.otf from github.com/adobe-fonts/source-serif to test with it too.
 */
export function otfFixture(name: string): Uint8Array | undefined {
  const dir = process.env['CERTINOVA_OTF_DIR']
  if (!dir) return undefined
  const path = join(dir, name)
  return existsSync(path) ? new Uint8Array(readFileSync(path)) : undefined
}

export const HASH_TEMPLATE = 'c'.repeat(64)

/** A certificate with every op kind: logo, photo, name, course, rotated stamp and verify QR. */
export function certificate(background: Background = { kind: 'color', color: '#FBF7EE' }) {
  const doc = design([
    image(),
    photo(),
    text(
      { id: 'name', y: 220, width: 642, height: 70, align: 'center', lang: 'hi' },
      { font: font('noto-sans-devanagari', 600), size: 40 },
    ),
    text(
      {
        id: 'course',
        y: 300,
        width: 642,
        height: 40,
        align: 'center',
        runs: [{ field: 'course' }],
      },
      { font: font('source-serif-4'), size: 22, color: '#5A4632' },
    ),
    text(
      {
        id: 'stamp',
        x: 80,
        y: 420,
        width: 240,
        height: 50,
        rotation: -15,
        opacity: 0.5,
        runs: [{ text: 'AVA office' }],
      },
      { font: font('inter', 700), size: 30, color: '#B22222' },
    ),
    qr(),
  ])
  return { ...doc, page: { ...doc.page, background } }
}

/** A one-page PDF with vector content to use as a template background. */
export async function templatePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  const page = doc.addPage([841.89, 595.28])
  page.drawRectangle({
    x: 20,
    y: 20,
    width: 801.89,
    height: 555.28,
    borderWidth: 6,
    borderColor: rgb(0.6, 0.45, 0.1),
  })
  page.drawText('Template', {
    x: 60,
    y: 520,
    size: 18,
    font: await doc.embedFont(StandardFonts.Helvetica),
  })
  return doc.save()
}
