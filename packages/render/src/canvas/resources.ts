import type { Scene, SceneBackground } from '../scene/types.ts'
import type { PaintImage, PaintResources } from './types.ts'

export type PdfBackground = Extract<SceneBackground, { kind: 'pdf' }>

/** Supplies decoded resources. `createResourceLoaders` builds a caching one from asset bytes. */
export interface ResourceLoaders {
  /** An image or photo by asset key. */
  image(key: string): Promise<PaintImage | undefined>
  /** A PDF template page rasterised for `scale` device pixels per pt. */
  template?(background: PdfBackground, scale: number): Promise<PaintImage | undefined>
}

export interface PreparedResources extends PaintResources {
  /** Asset keys that could not be loaded or decoded. They draw nothing. */
  readonly missing: readonly string[]
}

export function templateKey(asset: string, page: number): string {
  return `${asset}#${page}`
}

/**
 * Loads and decodes everything `paintScene` needs for `scene` at `scale` device pixels per pt
 * (include any view zoom). Never rejects: a failed resource is listed in `missing`.
 */
export async function prepareResources(
  scene: Scene,
  loaders: ResourceLoaders,
  scale = 1,
): Promise<PreparedResources> {
  const images = new Map<string, PaintImage>()
  const templates = new Map<string, PaintImage>()
  const missing: string[] = []
  const pending: Promise<void>[] = []

  for (const key of imageKeys(scene)) {
    pending.push(
      settle(loaders.image(key)).then((image) => {
        if (image) images.set(key, image)
        else missing.push(key)
      }),
    )
  }
  const { background } = scene
  if (background.kind === 'pdf') {
    pending.push(
      settle(loaders.template?.(background, scale)).then((raster) => {
        if (raster) templates.set(templateKey(background.asset, background.page), raster)
        else missing.push(background.asset)
      }),
    )
  }
  await Promise.all(pending)
  return { images, templates, missing: missing.sort() }
}

export function imageKeys(scene: Scene): Set<string> {
  const keys = new Set<string>()
  if (scene.background.kind === 'image') keys.add(scene.background.asset)
  for (const op of scene.ops) if (op.kind === 'image') keys.add(op.asset)
  return keys
}

async function settle<T>(promise: Promise<T> | undefined): Promise<T | undefined> {
  try {
    return await promise
  } catch {
    return undefined
  }
}
