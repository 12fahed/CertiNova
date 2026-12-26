import { createNodeFontSource } from '@certinova/fonts/node'
import type { FontAssetLoader } from '../fonts/types.ts'
import { createLayoutEngine, type LayoutEngine } from '../layout/engine.ts'
import type { LayoutRequest } from '../layout/types.ts'
import type { LayoutResult } from '../scene/types.ts'
import { loadHarfBuzzShaper } from '../shaping/harfbuzz.ts'
import type { Shaper } from '../shaping/types.ts'
import { IMAGES, SYSTEM } from './fixtures.ts'

let shaper: Promise<Shaper> | undefined
export function testShaper(): Promise<Shaper> {
  shaper ??= loadHarfBuzzShaper()
  return shaper
}

export async function testEngine(
  assets: FontAssetLoader = async () => undefined,
): Promise<LayoutEngine> {
  return createLayoutEngine({
    shaper: await testShaper(),
    fonts: { bundled: createNodeFontSource(), assets },
    assets: IMAGES,
  })
}

export async function layoutOk(
  engine: LayoutEngine,
  request: Omit<LayoutRequest, 'system'> & { system?: LayoutRequest['system'] },
): Promise<LayoutResult> {
  const result = await engine.layout({ system: SYSTEM, ...request })
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  return result.value
}
