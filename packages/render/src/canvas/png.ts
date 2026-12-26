import { embedInPng } from '@certinova/record/png'
import type { Scene } from '../scene/types.ts'
import { paintScene } from './paint.ts'
import type { PaintOptions, PaintResources } from './types.ts'

/** Device pixels per pt for common exports. `print` is 300 dpi: 3508 × 2480 px for A4. */
export const PNG_SCALES = { screen: 1, retina: 2, print: 300 / 72 } as const

export interface PngOptions extends Omit<PaintOptions, 'scale' | 'view'> {
  /** Signed verify URL to store in the PNG's `certinova` iTXt chunk (`@certinova/record/png`). */
  readonly recordUrl?: string
}

/** Paints the scene on a new OffscreenCanvas of `ceil(size × scale)` pixels. */
export function renderToCanvas(
  scene: Scene,
  resources: PaintResources,
  scale = 1,
  options: Omit<PaintOptions, 'scale' | 'view'> = {},
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(
    devicePixels(scene.width, scale),
    devicePixels(scene.height, scale),
  )
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas context unavailable')
  paintScene(ctx, scene, resources, { ...options, scale })
  return canvas
}

// Rounds away float noise first: 120 pt at 300/72 is 500.00000000000006.
function devicePixels(pt: number, scale: number): number {
  return Math.max(1, Math.ceil(Math.round(pt * scale * 1e6) / 1e6))
}

/** Encodes the painted scene as PNG, with the record URL attached when given. Windows and workers. */
export async function renderToPng(
  scene: Scene,
  resources: PaintResources,
  scale = 1,
  options: PngOptions = {},
): Promise<Uint8Array> {
  const { recordUrl, ...paint } = options
  const canvas = renderToCanvas(scene, resources, scale, paint)
  try {
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const png = new Uint8Array(await blob.arrayBuffer())
    return recordUrl === undefined ? png : embedInPng(png, recordUrl)
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
