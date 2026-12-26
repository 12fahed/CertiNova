import { onMounted, shallowRef, type ShallowRef } from 'vue'
import type { Asset, AssetKind } from '@certinova/storage'
import type { StudioContext } from './useStudio.ts'

/** Workspace assets of one kind, loaded on mount and after `refresh()`. */
export function useAssetList(
  studio: StudioContext,
  kind: AssetKind,
): { assets: ShallowRef<Asset[]>; refresh: () => Promise<void> } {
  const assets = shallowRef<Asset[]>([])
  async function refresh(): Promise<void> {
    try {
      assets.value = await studio.render.assets.list(kind)
    } catch {
      assets.value = []
    }
  }
  onMounted(() => void refresh())
  return { assets, refresh }
}
