import { createWebFontSource, type FontSource } from '@certinova/fonts'
import { createLayoutEngine, loadHarfBuzzShaper, type LayoutEngine } from '@certinova/render'
import type { ScanRequest } from './protocol.ts'

export interface ScanEngineOptions {
  readonly fonts?: FontSource
}

/**
 * One layout engine for every scan of a worker (or the page fallback): HarfBuzz and fonts stay
 * loaded between scans. Uploaded fonts arrive with each request and are kept.
 */
export function createScanEngines(
  options: ScanEngineOptions = {},
): (request: ScanRequest) => Promise<LayoutEngine> {
  const uploaded = new Map<string, Uint8Array>()
  let photos: ScanRequest['photos'] = undefined
  let engine: Promise<LayoutEngine> | null = null
  return (request) => {
    for (const [sha256, bytes] of Object.entries(request.fonts)) uploaded.set(sha256, bytes)
    // One scan runs at a time, so the engine reads the newest request's photos.
    photos = request.photos
    engine ??= loadHarfBuzzShaper().then((shaper) =>
      createLayoutEngine({
        shaper,
        fonts: {
          bundled: options.fonts ?? createWebFontSource(),
          assets: async (sha256) => uploaded.get(sha256),
        },
        // The scan lays out text and photos only (see scanDesign): no image sizes needed.
        assets: {
          imageSize: async () => undefined,
          photo: async (value) => {
            const size = photos?.get(value)
            return size && { asset: 'photo', ...size }
          },
        },
      }),
    )
    engine.catch(() => (engine = null))
    return engine
  }
}
