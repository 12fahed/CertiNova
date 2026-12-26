import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import jsQR from 'jsqr'
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, degrees, rgb } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { Background } from '../design/types.ts'
import { RenderErrorCode } from '../errors.ts'
import { SAMPLE_VERIFY_URL } from '../layout/qr.ts'
import type { ImageOp, QrOp, Scene, TextOp } from '../scene/types.ts'
import { HASH_A, HASH_B } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { num } from './content.ts'
import { renderPdf } from './document.ts'
import { pageContent, pdfjsText } from './testing/inspect.ts'
import { PHOTO_JPEG_EXIF_6 } from './testing/images.ts'
import { HASH_TEMPLATE, certificate, templatePdf, testResources } from './testing/resources.ts'
import type { PdfAsset } from './types.ts'

const ROW = { name: 'प्रिया शर्मा', course: 'Data Science', photo: 'priya.jpg' }

async function certificateScene(background?: Background): Promise<Scene> {
  const { scene } = await layoutOk(await testEngine(), {
    design: certificate(background),
    row: ROW,
    sample: true,
  })
  return scene
}

async function render(scene: Scene, extra: Record<string, PdfAsset> = {}) {
  const result = await renderPdf(scene, testResources(extra))
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  const doc = await PDFDocument.load(result.value)
  return { bytes: result.value, doc, content: pageContent(doc.getPage(0)) }
}

function op<K extends Scene['ops'][number]['kind']>(scene: Scene, id: string, kind: K) {
  const found = scene.ops.find((entry) => entry.id === id)
  if (found?.kind !== kind) throw new Error(`no ${kind} op ${id}`)
  return found as Extract<Scene['ops'][number], { kind: K }>
}

function matrix(m: readonly number[]): string {
  return `${m
    .slice(0, 4)
    .map((v) => num(v, 6))
    .join(' ')} ${num(m[4]!)} ${num(m[5]!)} cm`
}

const pdftoppm = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

/** Rasterises page 1 with poppler at `scale` px per pt: RGB rows top to bottom. */
function rasterise(bytes: Uint8Array, scale: number) {
  const dir = mkdtempSync(join(tmpdir(), 'certinova-pdf-'))
  try {
    writeFileSync(join(dir, 'in.pdf'), bytes)
    const dpi = String(72 * scale)
    execFileSync('pdftoppm', [
      '-r',
      dpi,
      '-singlefile',
      '-aaVector',
      'no',
      join(dir, 'in.pdf'),
      join(dir, 'out'),
    ])
    const ppm = readFileSync(join(dir, 'out.ppm'))
    const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.toString('latin1', 0, 50))!
    const width = Number(header[1])
    const height = Number(header[2])
    const data = ppm.subarray(header[0].length)
    const pixel = (x: number, y: number) => {
      const at = (Math.round(y * scale) * width + Math.round(x * scale)) * 3
      return [data[at]!, data[at + 1]!, data[at + 2]!]
    }
    return { width, height, data, pixel }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('PDF painting', () => {
  it('converts y-down scene space to PDF space with one page matrix', async () => {
    const scene = await certificateScene()
    const { content } = await render(scene)
    expect(content.startsWith(`q\n1 0 0 -1 0 ${num(scene.height)} cm\n`)).toBe(true)
    expect(content.endsWith('\nQ')).toBe(true)
    // The page background colour fills the page.
    expect(content).toContain(`0 0 ${num(scene.width)} ${num(scene.height)} re\nf`)
  })

  it("applies an op's transform and its opacity as a fill alpha", async () => {
    const scene = await certificateScene()
    const stamp = op(scene, 'stamp', 'text') as TextOp
    expect(stamp.transform).not.toEqual([1, 0, 0, 1, 0, 0])
    const { doc, content } = await render(scene)
    expect(content).toContain(`q\n${matrix(stamp.transform)}\n/GS1 gs\n/Span`)
    const states = doc.getPage(0).node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict)
    const state = states.lookup(PDFName.of('GS1'), PDFDict)
    expect(state.lookup(PDFName.of('ca'), PDFNumber).asNumber()).toBe(0.5)
    // Other ops draw without an alpha.
    expect(content.match(/ gs\n/g)).toHaveLength(1)
  })

  it('draws the src crop of an image into dest, clipped to dest', async () => {
    const scene = await certificateScene()
    const logo = op(scene, 'logo', 'image') as ImageOp
    const photo = op(scene, 'photo', 'image') as ImageOp
    expect(logo.src).toEqual({ x: 0, y: 0, width: 400, height: 200 })
    expect(photo.src.y).toBeGreaterThan(0) // cover crops the 300 × 400 photo
    const { content } = await render(scene)
    const { dest } = logo
    expect(content).toContain(
      `${num(dest.x)} ${num(dest.y)} ${num(dest.width)} ${num(dest.height)} re\nW n\n` +
        `${matrix([dest.width, 0, 0, -dest.height, dest.x, dest.y + dest.height])}\n/X1 Do`,
    )
    // The whole photo is scaled so that src lands on dest; the clip hides the rest.
    const scale = photo.dest.width / photo.src.width
    const top = photo.dest.y - photo.src.y * scale
    expect(content).toContain(
      `${matrix([300 * scale, 0, 0, -400 * scale, photo.dest.x - photo.src.x * scale, top + 400 * scale])}\n/X2 Do`,
    )
  })

  it('turns JPEGs by their EXIF orientation, as browsers show them', async () => {
    // Stored sideways (400 × 300) with orientation 6; scenes size it upright (300 × 400).
    const scene = await certificateScene()
    const photo = op(scene, 'photo', 'image') as ImageOp
    const sideways = { bytes: PHOTO_JPEG_EXIF_6, mime: 'image/jpeg' }
    const { content, bytes } = await render(scene, { [HASH_B]: sideways })
    const scale = photo.dest.width / photo.src.width
    const left = photo.dest.x - photo.src.x * scale
    const top = photo.dest.y - photo.src.y * scale
    // Image u runs down the upright image and v runs right: [0 h w 0 left top].
    expect(content).toContain(`${matrix([0, 400 * scale, 300 * scale, 0, left, top])}\n/X2 Do`)
    if (!pdftoppm) return
    const { pixel } = rasterise(bytes, 2)
    const cx = photo.dest.x + photo.dest.width / 2
    const cy = photo.dest.y + photo.dest.height / 2
    expect(pixel(cx - 30, cy)[2]).toBeGreaterThan(150) // blue left
    expect(pixel(cx + 30, cy)[0]).toBeGreaterThan(150) // red right
  })

  it('clips photos to a rounded rectangle', async () => {
    const scene = await certificateScene()
    const photo = op(scene, 'photo', 'image') as ImageOp
    expect(photo.radius).toBe(75)
    const { content } = await render(scene)
    const block = content.slice(content.indexOf(`${num(photo.dest.x + 75)} ${num(photo.dest.y)} m`))
    expect(block.slice(0, block.indexOf('W n')).match(/ c\n/g)).toHaveLength(4)
  })

  it('draws QR modules as merged horizontal runs that decode to the payload', async () => {
    const scene = await certificateScene()
    const code = op(scene, 'qr', 'qr') as QrOp
    const { content } = await render(scene)
    const start = content.indexOf(`${num(code.box.x)} ${num(code.box.y)} ${num(code.box.width)}`)
    const block = content.slice(start, content.indexOf('\nf', content.indexOf('rg', start + 1)))
    const rects = [...block.matchAll(/^(\S+) (\S+) (\S+) (\S+) re$/gm)]
      .slice(1)
      .map((m) => m.slice(1, 5).map(Number) as [number, number, number, number])
    const dark = code.matrix
      .join('')
      .split('')
      .filter((m) => m === '1').length
    expect(rects.length).toBeLessThan(dark / 1.5)
    // Rasterise the rectangles, one pixel per 1/4 module, and read the code back.
    const scale = 4 / code.moduleSize
    const size = Math.round(code.box.width * scale)
    const data = new Uint8ClampedArray(size * size * 4).fill(255)
    for (const [x, y, w, h] of rects) {
      for (
        let py = Math.round((y - code.box.y) * scale);
        py < Math.round((y + h - code.box.y) * scale);
        py++
      ) {
        for (
          let px = Math.round((x - code.box.x) * scale);
          px < Math.round((x + w - code.box.x) * scale);
          px++
        ) {
          data.fill(0, (py * size + px) * 4, (py * size + px) * 4 + 3)
        }
      }
    }
    expect(jsQR(data, size, size)?.data).toBe(SAMPLE_VERIFY_URL)
  })

  it('draws a PDF template page as a vector form XObject scaled to dest', async () => {
    const template = { bytes: await templatePdf(), mime: 'application/pdf' }
    const scene = await certificateScene({ kind: 'pdf', asset: HASH_TEMPLATE, page: 0 })
    const { doc, content, bytes } = await render(scene, { [HASH_TEMPLATE]: template })
    const xObjects = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
    const form = xObjects.lookup(PDFName.of('X1'))
    if (!(form instanceof PDFRawStream)) throw new Error('expected a form stream')
    expect(form.dict.get(PDFName.of('Subtype'))).toBe(PDFName.of('Form'))
    expect(content).toContain(
      `q\n1 0 0 -1 0 ${num(scene.height)} cm\nq\n1 0 0 -1 0 ${num(scene.height)} cm\n/X1 Do\nQ`,
    )
    // Its text is still text: vector content, not an image.
    expect((await pdfjsText(bytes))[0]).toContain('Template')
  })

  it('applies the template page /Rotate as viewers show it', async () => {
    // Portrait page turned 90° clockwise: landscape on screen, its top-left corner now top-right.
    const doc = await PDFDocument.create({ updateMetadata: false })
    const page = doc.addPage([595.28, 841.89])
    page.drawRectangle({ x: 0, y: 741.89, width: 100, height: 100, color: rgb(1, 0, 0) })
    page.setRotation(degrees(90))
    const template = { bytes: await doc.save(), mime: 'application/pdf' }
    const scene = await certificateScene({ kind: 'pdf', asset: HASH_TEMPLATE, page: 0 })
    const { content, bytes } = await render(scene, { [HASH_TEMPLATE]: template })
    expect(content).toContain(`q\n1 0 0 -1 0 ${num(scene.height)} cm\nq\n0 1 1 0 0 0 cm\n/X1 Do\nQ`)
    if (!pdftoppm) return
    const { pixel } = rasterise(bytes, 1)
    expect(pixel(scene.width - 20, 20)).toEqual([255, 0, 0])
    expect(pixel(20, 20)).toEqual([255, 255, 255])
  })

  it('draws an image background with its crop', async () => {
    const scene = await certificateScene({ kind: 'image', asset: HASH_A, fit: 'cover' })
    expect(scene.background.kind).toBe('image')
    const { content } = await render(scene)
    expect(content).toMatch(
      /^q\n1 0 0 -1 0 \S+ cm\nq\n0 0 \S+ \S+ re\nW n\n\S+ 0 0 -595.28 -\S+ 595.28 cm\n\/X1 Do\nQ/,
    )
  })

  it('fails cleanly on images it cannot draw and on missing assets', async () => {
    const scene = await certificateScene()
    const gif = { bytes: new TextEncoder().encode('GIF89a'), mime: 'image/gif' }
    const webp = await renderPdf(scene, testResources({ [HASH_A]: gif }))
    expect(webp).toMatchObject({ ok: false, code: RenderErrorCode.ImageFormatUnsupported })
    const lying = { bytes: new TextEncoder().encode('GIF89a'), mime: 'image/png' }
    const mislabelled = await renderPdf(scene, testResources({ [HASH_A]: lying }))
    expect(mislabelled).toMatchObject({ ok: false, code: RenderErrorCode.ImageFormatUnsupported })
    const resources = testResources()
    const missing = await renderPdf(scene, {
      ...resources,
      assets: async (key) => (key === HASH_B ? undefined : resources.assets(key)),
    })
    expect(missing).toMatchObject({ ok: false, code: RenderErrorCode.AssetMissing })
  })

  it('fails cleanly on a template that is not a PDF or lacks the page', async () => {
    const template = { bytes: await templatePdf(), mime: 'application/pdf' }
    const second = await certificateScene({ kind: 'pdf', asset: HASH_TEMPLATE, page: 1 })
    expect(await renderPdf(second, testResources({ [HASH_TEMPLATE]: template }))).toMatchObject({
      ok: false,
      code: RenderErrorCode.PdfTemplateInvalid,
    })
    const first = await certificateScene({ kind: 'pdf', asset: HASH_TEMPLATE, page: 0 })
    const junk = { bytes: new TextEncoder().encode('%PDF-1.7 junk'), mime: 'application/pdf' }
    expect(await renderPdf(first, testResources({ [HASH_TEMPLATE]: junk }))).toMatchObject({
      ok: false,
      code: RenderErrorCode.PdfTemplateInvalid,
    })
  })

  it.skipIf(!pdftoppm)('rasterises as the scene says (poppler)', async () => {
    const scene = await certificateScene()
    const { bytes } = await render(scene)
    const scale = 3
    const { width, height, data, pixel } = rasterise(bytes, scale)
    expect([width, height]).toEqual([
      Math.round(scene.width * scale),
      Math.round(scene.height * scale),
    ])
    // QR: a real reader finds the sample URL in the rendered page.
    const code = op(scene, 'qr', 'qr') as QrOp
    const crop = Math.round(code.box.width * scale)
    const rgba = new Uint8ClampedArray(crop * crop * 4)
    for (let y = 0; y < crop; y++) {
      for (let x = 0; x < crop; x++) {
        const from =
          ((Math.round(code.box.y * scale) + y) * width + Math.round(code.box.x * scale) + x) * 3
        rgba.set([data[from]!, data[from + 1]!, data[from + 2]!, 255], (y * crop + x) * 4)
      }
    }
    expect(jsQR(rgba, crop, crop)?.data).toBe(SAMPLE_VERIFY_URL)
    // Photo: cover crop puts the red/blue split at the centre; the circle clips the corners.
    const photo = op(scene, 'photo', 'image') as ImageOp
    const cx = photo.dest.x + photo.dest.width / 2
    const cy = photo.dest.y + photo.dest.height / 2
    expect(pixel(cx, cy - 30)[0]).toBeGreaterThan(150)
    expect(pixel(cx, cy + 30)[2]).toBeGreaterThan(150)
    expect(pixel(photo.dest.x + 3, photo.dest.y + 3)).toEqual([0xfb, 0xf7, 0xee])
    // Logo: contain keeps the 2:1 image inside the box, red left and blue right.
    const logo = op(scene, 'logo', 'image') as ImageOp
    expect(pixel(logo.dest.x + 10, logo.dest.y + 10)).toEqual([220, 30, 30])
    expect(pixel(logo.dest.x + logo.dest.width - 10, logo.dest.y + 10)).toEqual([30, 30, 220])
    expect(pixel(logo.dest.x + 10, logo.dest.y - 10)).toEqual([0xfb, 0xf7, 0xee])
  })
})
