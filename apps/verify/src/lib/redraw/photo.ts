import type { AssetData } from '@certinova/render/canvas'

let cached: Promise<AssetData> | null = null

/** A neutral head-and-shoulders outline: recipient photos are never published. */
export function photoPlaceholder(size: { width: number; height: number }): Promise<AssetData> {
  cached ??= draw(size)
  return cached
}

async function draw({ width, height }: { width: number; height: number }): Promise<AssetData> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas context unavailable')
  context.fillStyle = '#e8e6dc'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#c9c6ba'
  const cx = width / 2
  context.beginPath()
  context.arc(cx, height * 0.38, width * 0.2, 0, Math.PI * 2)
  context.fill()
  context.beginPath()
  context.ellipse(cx, height * 0.95, width * 0.38, height * 0.3, 0, Math.PI, 0)
  context.fill()
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/png' }
}
