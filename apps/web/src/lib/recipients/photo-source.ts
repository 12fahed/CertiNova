import type { PhotoInfo } from '@certinova/render'
import type { RecipientPhoto } from '@certinova/storage'
import { createPhotoIndex } from './photo-match.ts'

/** Scene asset keys for recipient photos, so painters fetch them like workspace images. */
const PREFIX = 'photo:'

/** The hash is part of the key, so a replaced photo is not served from a cache. */
export function photoAssetKey(photo: Pick<RecipientPhoto, 'id' | 'sha256'>): string {
  return `${PREFIX}${photo.id}:${photo.sha256}`
}

/** The photo ID behind an asset key, or null for workspace assets (SHA-256 keys). */
export function photoIdOf(key: string): string | null {
  if (!key.startsWith(PREFIX)) return null
  return key.slice(PREFIX.length).split(':')[0] || null
}

/** The layout engine's photo lookup for a row's file name. */
export type PhotoResolver = (value: string) => PhotoInfo | undefined

type PhotoMeta = Pick<RecipientPhoto, 'id' | 'fileName' | 'width' | 'height' | 'sha256'>

/** Finds a list's photo the way the checks do (file name, then name without extension). */
export function createPhotoResolver(photos: readonly PhotoMeta[]): PhotoResolver {
  const index = createPhotoIndex(photos)
  return (value) => {
    const found = index.lookup(value)
    if (found.kind !== 'match') return undefined
    const { width, height } = found.photo
    return { asset: photoAssetKey(found.photo), width, height }
  }
}
