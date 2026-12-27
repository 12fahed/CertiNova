import type { BatchPhoto, BatchesRepository } from '@certinova/storage'
import type { AssetData } from '@certinova/render/canvas'
import type { AssetStore } from '@/lib/render/asset-store.ts'
import { createPhotoIndex } from '@/lib/recipients/photo-match.ts'
import { photoIdOf, type PhotoResolver } from '@/lib/recipients/photo-source.ts'
import { MIME, sniffFormat } from '@/lib/templates/template-file.ts'
import type { AssetSource } from './assets.ts'
import type { RowOutcome } from './outcome.ts'

const BATCH_PREFIX = 'batch-photo:'

/** A batch's own photos: what "download again" draws, whatever happened to the list since. */
export interface BatchPhotoSource {
  readonly photo: PhotoResolver
  read(key: string): Promise<AssetData | undefined>
}

export async function loadBatchPhotos(
  batches: Pick<BatchesRepository, 'photos' | 'photoBytes'>,
  batchId: string,
): Promise<BatchPhotoSource> {
  const photos = await batches.photos(batchId)
  const index = createPhotoIndex(photos)
  const byKey = new Map(photos.map((photo) => [batchPhotoKey(photo), photo]))
  return {
    photo(value) {
      const found = index.lookup(value)
      if (found.kind !== 'match') return undefined
      const { width, height } = found.photo
      return { asset: batchPhotoKey(found.photo), width, height }
    },
    async read(key) {
      const photo = byKey.get(key)
      if (!photo) return undefined
      const bytes = await batches.photoBytes(batchId, photo.fileKey).catch(() => undefined)
      const format = bytes && sniffFormat(bytes.subarray(0, 16))
      return bytes && format ? { bytes, mime: MIME[format] } : undefined
    },
  }
}

// The hash is part of the key, as for list photos.
function batchPhotoKey(photo: Pick<BatchPhoto, 'batchId' | 'fileKey' | 'sha256'>): string {
  return `${BATCH_PREFIX}${photo.batchId}:${photo.sha256}:${photo.fileKey}`
}

export interface AppAssetSourceOptions {
  readonly store: AssetStore
  readonly imageSize: AssetSource['imageSize']
  /** Issue: the list's photos. Download again: the batch's (`loadBatchPhotos`). */
  readonly photos?: PhotoResolver | BatchPhotoSource
}

/** Design assets from the workspace store; photos from the list or from the batch. */
export function createAppAssetSource(options: AppAssetSourceOptions): AssetSource {
  const { store, photos } = options
  const batch = photos && typeof photos !== 'function' ? photos : null
  const resolve = batch ? batch.photo : (photos as PhotoResolver | undefined)
  return {
    read: (key) => (batch && key.startsWith(BATCH_PREFIX) ? batch.read(key) : store.read(key)),
    imageSize: options.imageSize,
    ...(resolve && { photo: (value: string) => resolve(value) }),
  }
}

/** List photo IDs the rows were drawn with, for `batches.create` / `addRows` (`photoIds`). */
export function listPhotoIds(rows: readonly RowOutcome[]): string[] {
  const ids = new Set<string>()
  for (const row of rows) {
    for (const key of row.photos) {
      const id = photoIdOf(key)
      if (id !== null) ids.add(id)
    }
  }
  return [...ids]
}
