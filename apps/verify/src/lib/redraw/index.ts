// Loaded on demand: the layout engine, HarfBuzz, bundled fonts and the canvas painter.
import { createWebFontSource } from '@certinova/fonts'
import type { CertificateRecord } from '@certinova/record'
import type { DesignDocument } from '@certinova/render'
import {
  createResourceLoaders,
  prepareResources,
  renderToCanvas,
  type AssetData,
} from '@certinova/render/canvas'
import { createLayoutEngine, loadHarfBuzzShaper } from '@certinova/render/layout'
import { readSnapshot } from '@certinova/render/snapshot'
import { photoPlaceholder } from './photo.ts'
import { PHOTO_PLACEHOLDER, fieldLabels, recordRow, recordSystem } from './rows.ts'

export interface RedrawRequest {
  readonly record: CertificateRecord
  /** The verify link the QR code holds. */
  readonly url: string
  /** The privacy-mode name once the visitor typed a matching one. */
  readonly shownName: string | null
  /** Width of the picture in device pixels. */
  readonly width: number
}

export interface Redrawn {
  readonly blob: Blob
  readonly width: number
  readonly height: number
}

export interface PublishedDesign {
  readonly design: DesignDocument
  /** Field labels by key. */
  readonly labels: Record<string, string>
  draw(request: RedrawRequest): Promise<Redrawn>
  dispose(): Promise<void>
}

export class RedrawError extends Error {
  override readonly name = 'RedrawError'
}

const PHOTO_SIZE = { width: 600, height: 800 }

/** Opens a published snapshot (already checked against the record's `d`). */
export async function openPublishedDesign(bytes: Uint8Array): Promise<PublishedDesign> {
  const snapshot = await readSnapshot(bytes)
  if (!snapshot.ok) throw new RedrawError(snapshot.message)
  const { design, assets } = snapshot.value

  const read = async (key: string): Promise<AssetData | undefined> =>
    key === PHOTO_PLACEHOLDER ? photoPlaceholder(PHOTO_SIZE) : assets.get(key)
  const loaders = createResourceLoaders({ asset: read })
  const engine = loadHarfBuzzShaper().then((shaper) =>
    createLayoutEngine({
      shaper,
      fonts: { bundled: createWebFontSource(), assets: async (sha) => assets.get(sha)?.bytes },
      assets: {
        imageSize: async (sha) => {
          const image = await loaders.image(sha)
          return image ? { width: image.width, height: image.height } : undefined
        },
        photo: async (value) =>
          value === PHOTO_PLACEHOLDER ? { asset: PHOTO_PLACEHOLDER, ...PHOTO_SIZE } : undefined,
      },
    }),
  )

  return {
    design,
    labels: fieldLabels(design),
    async draw(request) {
      const laid = await (
        await engine
      ).layout({
        design,
        row: recordRow(design, request.record, request.shownName),
        system: recordSystem(request.record),
        verifyUrl: request.url,
        outlines: true,
      })
      if (!laid.ok) throw new RedrawError(laid.message)
      const { scene } = laid.value
      const scale = request.width / scene.width
      const resources = await prepareResources(scene, loaders, scale)
      const canvas = renderToCanvas(scene, resources, scale)
      try {
        const blob = await canvas.convertToBlob({ type: 'image/png' })
        return { blob, width: canvas.width, height: canvas.height }
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    },
    dispose: () => loaders.dispose(),
  }
}
