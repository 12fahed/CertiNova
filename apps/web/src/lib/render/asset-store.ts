import type { AssetData } from '@certinova/render/canvas'
import type { Asset, AssetKind, DataSource } from '@certinova/storage'
import { photoIdOf } from '@/lib/recipients/photo-source.ts'
import { MIME, sniffFormat } from '@/lib/templates/template-file.ts'

/** Workspace assets by the SHA-256 designs reference them with, and recipient photos by key. */
export interface AssetStore {
  read(sha256: string): Promise<AssetData | undefined>
  /** Stores bytes in the current workspace. Same bytes are stored once. */
  put(input: { kind: AssetKind; name: string; mime: string; bytes: Uint8Array }): Promise<Asset>
  /** Assets of one kind in the current workspace, newest first. */
  list(kind: AssetKind): Promise<Asset[]>
}

const MAX_CACHED_FILES = 16

export function createAssetStore(data: DataSource, workspaceId: () => string | null): AssetStore {
  let indexFor: string | null = null
  let index = new Map<string, Asset>()
  const files = new Map<string, Promise<AssetData | undefined>>()

  async function refresh(workspace: string): Promise<void> {
    const assets = await data.assets.list(workspace)
    indexFor = workspace
    index = new Map(assets.map((asset) => [asset.sha256, asset]))
  }

  async function find(sha256: string): Promise<Asset | undefined> {
    const workspace = workspaceId()
    if (!workspace) return undefined
    if (indexFor !== workspace || !index.has(sha256)) await refresh(workspace)
    return index.get(sha256)
  }

  async function loadPhoto(photoId: string): Promise<AssetData | undefined> {
    const bytes = await data.recipients.photoBytes(photoId).catch(() => undefined)
    const format = bytes && sniffFormat(bytes.subarray(0, 16))
    return bytes && format ? { bytes, mime: MIME[format] } : undefined
  }

  async function load(sha256: string): Promise<AssetData | undefined> {
    const photoId = photoIdOf(sha256)
    if (photoId !== null) return loadPhoto(photoId)
    const asset = await find(sha256)
    if (!asset) return undefined
    return { bytes: await data.assets.bytes(asset.id), mime: asset.mime }
  }

  return {
    read(sha256) {
      // Keyed by workspace too: another workspace may not hold the same asset.
      const key = `${workspaceId()}:${sha256}`
      let file = files.get(key)
      if (!file) {
        file = load(sha256)
        files.set(key, file)
        file.then(
          (value) => value === undefined && files.delete(key),
          () => files.delete(key),
        )
        if (files.size > MAX_CACHED_FILES) files.delete(files.keys().next().value!)
      }
      return file
    },
    async put(input) {
      const workspace = workspaceId()
      if (!workspace) throw new Error('No workspace is open')
      const asset = await data.assets.create({ workspaceId: workspace, ...input })
      if (indexFor === workspace) index.set(asset.sha256, asset)
      return asset
    },
    async list(kind) {
      const workspace = workspaceId()
      if (!workspace) return []
      const assets = await data.assets.list(workspace, { kind })
      return [...assets].sort((a, b) => b.createdAt - a.createdAt)
    },
  }
}
