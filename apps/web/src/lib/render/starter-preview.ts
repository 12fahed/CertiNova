import type { AssetData } from '@certinova/render/canvas'
import { sha256Hex, type StarterOption } from '@/lib/studio/starter-source.ts'
import { createRenderService, type RenderService } from './render-service.ts'
import { designThumbnail } from './thumbnail.ts'

// Starters are previewed before anything is stored, so their files are served from memory.
const files = new Map<string, AssetData>()
let service: RenderService | null = null

function previewService(): RenderService {
  service ??= createRenderService({
    assets: {
      read: async (sha256) => files.get(sha256),
      put: () => Promise.reject(new Error('Starter previews are read-only')),
      list: async () => [],
    },
  })
  return service
}

/** A thumbnail object URL of a starter design, or null when it cannot be drawn. */
export async function starterThumbnail(option: StarterOption): Promise<string | null> {
  try {
    const assets = await option.assets()
    const hashes = await Promise.all(assets.map((asset) => sha256Hex(asset.bytes)))
    assets.forEach((asset, i) => files.set(hashes[i]!, { bytes: asset.bytes, mime: asset.mime }))
    return await designThumbnail(
      previewService(),
      `starter:${option.id}`,
      option.createDocument(hashes),
    )
  } catch {
    return null
  }
}
