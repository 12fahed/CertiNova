import { createWebFontSource, type FontSource } from '@certinova/fonts'
import {
  createLayoutEngine,
  loadHarfBuzzShaper,
  sampleRow,
  type DesignDocument,
  type LayoutEngine,
  type LayoutResult,
  type Result,
  type RowValues,
  type Shaper,
  type SystemValues,
} from '@certinova/render'
import {
  createResourceLoaders,
  prepareResources,
  type CachingResourceLoaders,
  type PreparedResources,
} from '@certinova/render/canvas'
import type { Scene } from '@certinova/render'
import type { PhotoResolver } from '@/lib/recipients/photo-source.ts'
import type { AssetStore } from './asset-store.ts'

/** System values the studio shows until a row is issued. */
export const SAMPLE_SYSTEM: SystemValues = {
  shortId: 'K7QX-2M9D',
  issueDate: new Date(),
  expiryDate: null,
}

export interface LayoutOptions {
  /** Values by field key. Default: each field's sample. Stage C passes recipient rows. */
  readonly row?: RowValues
  readonly system?: SystemValues
  /** Recipient photos for the row's photo fields. Without it, photos show as missing. */
  readonly photos?: PhotoResolver
}

/** Layout and canvas resources for the app. One per open database. */
export interface RenderService {
  readonly assets: AssetStore
  readonly loaders: CachingResourceLoaders
  /** Lays out a design with outlines, for the canvas painter. Verify QR codes draw a sample. */
  layout(design: DesignDocument, options?: LayoutOptions): Promise<Result<LayoutResult>>
  /** Decoded images and PDF rasters for `scale` device px per pt. Never rejects. */
  resources(scene: Scene, scale: number): Promise<PreparedResources>
  /** Pixel size of an image asset (EXIF orientation applied), or undefined. */
  imageSize(sha256: string): Promise<{ width: number; height: number } | undefined>
  dispose(): Promise<void>
}

// HarfBuzz and the bundled fonts are the same for every database: load them once per page.
let shaper: Promise<Shaper> | null = null
let fonts: FontSource | null = null

function sharedShaper(): Promise<Shaper> {
  shaper ??= loadHarfBuzzShaper().catch((error: unknown) => {
    shaper = null
    throw error
  })
  return shaper
}

export interface RenderServiceOptions {
  readonly assets: AssetStore
  readonly shaper?: () => Promise<Shaper>
  readonly fonts?: FontSource
}

export function createRenderService(options: RenderServiceOptions): RenderService {
  const { assets } = options
  const loaders = createResourceLoaders({ asset: (key) => assets.read(key) })
  let engine: Promise<LayoutEngine> | null = null
  // The engine's services are fixed, so each photo resolver (one per previewed list) gets its own.
  let photoEngines = new WeakMap<PhotoResolver, Promise<LayoutEngine>>()

  async function imageSize(sha256: string) {
    const image = await loaders.image(sha256)
    return image ? { width: image.width, height: image.height } : undefined
  }

  function createEngine(photos?: PhotoResolver): Promise<LayoutEngine> {
    return (options.shaper ?? sharedShaper)().then((loaded) =>
      createLayoutEngine({
        shaper: loaded,
        fonts: {
          bundled: options.fonts ?? (fonts ??= createWebFontSource()),
          assets: async (sha256) => (await assets.read(sha256))?.bytes,
        },
        assets: { imageSize, ...(photos && { photo: async (value) => photos(value) }) },
      }),
    )
  }

  function getEngine(photos?: PhotoResolver): Promise<LayoutEngine> {
    if (photos) {
      let found = photoEngines.get(photos)
      if (!found) {
        found = createEngine(photos)
        photoEngines.set(photos, found)
        found.catch(() => photoEngines.delete(photos))
      }
      return found
    }
    engine ??= createEngine()
    engine.catch(() => (engine = null))
    return engine
  }

  return {
    assets,
    loaders,
    imageSize,
    async layout(design, layoutOptions = {}) {
      const ready = await getEngine(layoutOptions.photos)
      return ready.layout({
        design,
        row: layoutOptions.row ?? sampleRow(design),
        system: layoutOptions.system ?? SAMPLE_SYSTEM,
        sample: true,
        outlines: true,
      })
    },
    resources: (scene, scale) => prepareResources(scene, loaders, scale),
    dispose() {
      photoEngines = new WeakMap()
      return loaders.dispose()
    },
  }
}
