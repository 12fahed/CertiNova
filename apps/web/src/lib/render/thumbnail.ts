import { renderToCanvas } from '@certinova/render/canvas'
import { validateDocument } from '@/lib/studio/design-session.ts'
import type { RenderService } from './render-service.ts'

/** Thumbnail width in device px. Cards are about 210 CSS px wide. */
export const THUMBNAIL_WIDTH = 480
const MAX_CACHED = 48

const cache = new Map<string, Promise<string | null>>()

/** A PNG object URL of the design at thumbnail size, or null when it cannot be drawn. */
export function designThumbnail(
  service: RenderService,
  key: string,
  document: unknown,
): Promise<string | null> {
  let url = cache.get(key)
  if (!url) {
    url = draw(service, document).catch(() => null)
    cache.set(key, url)
    if (cache.size > MAX_CACHED) {
      const [oldest, evicted] = cache.entries().next().value!
      cache.delete(oldest)
      void evicted.then((old) => old && URL.revokeObjectURL(old))
    }
  }
  return url
}

async function draw(service: RenderService, document: unknown): Promise<string | null> {
  const parsed = validateDocument(document)
  if (!parsed.ok) return null
  const laid = await service.layout(parsed.value)
  if (!laid.ok) return null
  const { scene } = laid.value
  const scale = THUMBNAIL_WIDTH / scene.width
  const resources = await service.resources(scene, scale)
  const canvas = renderToCanvas(scene, resources, scale)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return URL.createObjectURL(blob)
}
