import { PDFDocument, degrees, rgb } from 'pdf-lib'

// Fixture images and the template PDF, drawn in the browser so no binaries are committed.

export const LOGO = 'd'.repeat(64)
export const PHOTO = 'e'.repeat(64)
export const TEMPLATE = 'f'.repeat(64)
export const PHOTO_FILE = 'asha.jpg'

export interface GoldenAsset {
  readonly bytes: Uint8Array
  readonly mime: string
  /** Pixels for images; undefined for the PDF. */
  readonly width?: number
  readonly height?: number
}

export type GoldenAssets = ReadonlyMap<string, GoldenAsset>

export async function goldenAssets(): Promise<GoldenAssets> {
  return new Map([
    [LOGO, await logoPng()],
    [PHOTO, await photoJpeg()],
    [TEMPLATE, { bytes: await templatePdf(), mime: 'application/pdf' }],
  ])
}

/** 240 × 120 PNG: a teal-to-amber gradient with a navy ring off centre. */
async function logoPng(): Promise<GoldenAsset> {
  const { canvas, ctx } = surface(240, 120)
  const gradient = ctx.createLinearGradient(0, 0, 240, 120)
  gradient.addColorStop(0, '#1C7C7D')
  gradient.addColorStop(1, '#E3A03A')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 240, 120)
  ctx.lineWidth = 14
  ctx.strokeStyle = '#1D2B53'
  ctx.beginPath()
  ctx.arc(80, 60, 36, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(150, 30, 60, 60)
  return encode(canvas, 'image/png')
}

/** 180 × 240 JPEG portrait: sky gradient, head and shoulders. */
async function photoJpeg(): Promise<GoldenAsset> {
  const { canvas, ctx } = surface(180, 240)
  const sky = ctx.createLinearGradient(0, 0, 0, 240)
  sky.addColorStop(0, '#9CC3E6')
  sky.addColorStop(1, '#E8F1F8')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 180, 240)
  ctx.fillStyle = '#6B3E26'
  ctx.beginPath()
  ctx.ellipse(90, 230, 80, 70, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#C98B62'
  ctx.beginPath()
  ctx.arc(90, 105, 45, 0, Math.PI * 2)
  ctx.fill()
  return encode(canvas, 'image/jpeg', 0.92)
}

/**
 * Page 0 (420 × 220 pt): cream page, gold double border, a green band with two white diamonds
 * and a red disc. No text: pdf.js would draw non-embedded fonts with whatever the machine has. Page 1: a 220 × 420 pt page with /Rotate 90, so it shows as 420 × 220, with a
 * marker in one corner that only lands in the right place when the rotation is applied.
 */
export async function templatePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  const page = doc.addPage([420, 220])
  page.drawRectangle({ x: 0, y: 0, width: 420, height: 220, color: rgb(0.98, 0.96, 0.9) })
  page.drawRectangle({
    x: 8,
    y: 8,
    width: 404,
    height: 204,
    borderWidth: 3,
    borderColor: rgb(0.7, 0.55, 0.15),
  })
  page.drawRectangle({
    x: 14,
    y: 14,
    width: 392,
    height: 192,
    borderWidth: 1,
    borderColor: rgb(0.7, 0.55, 0.15),
  })
  page.drawRectangle({ x: 14, y: 170, width: 392, height: 24, color: rgb(0.1, 0.45, 0.3) })
  page.drawSvgPath('M 0 0 L 12 -10 L 24 0 L 12 10 Z M 40 0 L 52 -10 L 64 0 L 52 10 Z', {
    x: 178,
    y: 182,
    color: rgb(1, 1, 1),
  })
  page.drawCircle({ x: 370, y: 50, size: 22, color: rgb(0.75, 0.15, 0.15) })

  const turned = doc.addPage([220, 420])
  turned.setRotation(degrees(90))
  turned.drawRectangle({ x: 0, y: 0, width: 220, height: 420, color: rgb(0.93, 0.95, 1) })
  turned.drawRectangle({
    x: 10,
    y: 10,
    width: 200,
    height: 400,
    borderWidth: 4,
    borderColor: rgb(0.2, 0.3, 0.6),
  })
  turned.drawRectangle({ x: 20, y: 20, width: 50, height: 90, color: rgb(0.85, 0.3, 0.1) })
  return doc.save()
}

function surface(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  return { canvas, ctx }
}

async function encode(canvas: OffscreenCanvas, mime: string, quality = 1): Promise<GoldenAsset> {
  const blob = await canvas.convertToBlob({ type: mime, quality })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return { bytes, mime, width: canvas.width, height: canvas.height }
}
