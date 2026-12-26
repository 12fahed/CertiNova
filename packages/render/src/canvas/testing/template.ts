import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Scene } from '../../scene/types.ts'
import { scene } from './scenes.ts'

export const TEMPLATE_HASH = 'c'.repeat(64)

/**
 * Page 0 (400 × 200 pt): red left half, blue right half, green band across the top fifth and a
 * black Helvetica (not embedded) "HH" in the lower right. Page 1: black.
 */
export async function templatePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 200])
  page.drawRectangle({ x: 0, y: 0, width: 200, height: 200, color: rgb(1, 0, 0) })
  page.drawRectangle({ x: 200, y: 0, width: 200, height: 200, color: rgb(0, 0, 1) })
  page.drawRectangle({ x: 0, y: 160, width: 400, height: 40, color: rgb(0, 1, 0) })
  page.drawRectangle({ x: 260, y: 10, width: 130, height: 60, color: rgb(1, 1, 1) })
  const helvetica = await doc.embedFont(StandardFonts.Helvetica)
  page.drawText('HH', { x: 270, y: 20, size: 48, font: helvetica, color: rgb(0, 0, 0) })
  doc
    .addPage([400, 200])
    .drawRectangle({ x: 0, y: 0, width: 400, height: 200, color: rgb(0, 0, 0) })
  return doc.save()
}

/** A 200 × 100 pt scene with the template page stretched over it. */
export function templateScene(page = 0): Scene {
  return scene([], {
    kind: 'pdf',
    asset: TEMPLATE_HASH,
    page,
    dest: { x: 0, y: 0, width: 200, height: 100 },
  })
}

/** At 2×: device pixels to sample. */
export const SAMPLES = {
  red: [50, 100],
  blue: [300, 100],
  green: [200, 10],
} as const

/** At 2×: the white box holding the Helvetica text, in device pixels. */
export const TEXT_BOX = { x: 262, y: 132, width: 126, height: 56 }
