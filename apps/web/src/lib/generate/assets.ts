import {
  parseFontFamily,
  type DesignDocument,
  type PhotoInfo,
  type RowValues,
} from '@certinova/render'
import type { AssetData, ThreadContext } from './protocol.ts'

/** Where the main thread reads design assets and recipient photos for the drawing threads. */
export interface AssetSource {
  /** Fonts, images and templates by SHA-256; photos by the key `photo` returned. */
  read(key: string): Promise<AssetData | undefined>
  /** Pixel size of an image asset, EXIF orientation applied. */
  imageSize(sha256: string): Promise<{ width: number; height: number } | undefined>
  /** The photo for a photo-field value, or undefined when there is none. */
  photo?(value: string, field: string): PhotoInfo | undefined | Promise<PhotoInfo | undefined>
}

export interface DesignAssetKeys {
  /** Uploaded fonts (SHA-256). Bundled fonts load by URL in each thread. */
  readonly fonts: readonly string[]
  /** Image elements and the page background (image or PDF template). */
  readonly images: readonly string[]
}

export function designAssetKeys(design: DesignDocument): DesignAssetKeys {
  const fonts = new Set<string>()
  const images = new Set<string>()
  const addFont = (family: string | undefined) => {
    const ref = family === undefined ? null : parseFontFamily(family)
    if (ref?.kind === 'asset') fonts.add(ref.sha256)
  }
  const { background } = design.page
  if (background.kind !== 'color') images.add(background.asset)
  for (const element of design.elements) {
    if (element.hidden) continue
    if (element.type === 'image') images.add(element.asset)
    if (element.type !== 'text') continue
    addFont(element.style.font.family)
    for (const run of element.runs) addFont(run.style?.font?.family)
  }
  return { fonts: [...fonts], images: [...images] }
}

/** Bytes and sizes every thread needs, read once per job. Missing assets are left out. */
export async function loadDesignAssets(
  design: DesignDocument,
  source: AssetSource,
): Promise<Pick<ThreadContext, 'assets' | 'imageSizes'>> {
  const keys = designAssetKeys(design)
  const assets: Record<string, AssetData> = {}
  const imageSizes: Record<string, { width: number; height: number }> = {}
  for (const key of [...keys.fonts, ...keys.images]) {
    const data = await source.read(key)
    if (data) assets[key] = data
  }
  for (const key of keys.images) {
    const size = await source.imageSize(key).catch(() => undefined)
    if (size) imageSizes[key] = { width: size.width, height: size.height }
  }
  return { assets, imageSizes }
}

/** Fields of the visible photo elements. */
export function photoFields(design: DesignDocument): string[] {
  const fields = design.elements.flatMap((element) =>
    element.type === 'photo' && !element.hidden ? [element.field] : [],
  )
  return [...new Set(fields)]
}

/** The row's photos by value, for the layout engine in the thread. */
export async function rowPhotos(
  fields: readonly string[],
  values: RowValues,
  source: AssetSource,
): Promise<Record<string, PhotoInfo>> {
  const photos: Record<string, PhotoInfo> = {}
  if (!source.photo) return photos
  for (const field of fields) {
    const value = values[field] ?? ''
    if (value === '' || photos[value]) continue
    const info = await source.photo(value, field)
    if (info) photos[value] = info
  }
  return photos
}
