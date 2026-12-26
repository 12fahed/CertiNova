import type { Background, Page } from '../design/types.ts'
import type { SceneBackground } from '../scene/types.ts'
import { fitImage, roundRect } from './geometry.ts'
import type { LayoutContext } from './types.ts'

const WHITE: SceneBackground = { kind: 'color', color: '#FFFFFF' }

export async function layoutBackground(
  page: Page,
  context: LayoutContext,
): Promise<SceneBackground> {
  const background: Background = page.background
  const box = { x: 0, y: 0, width: page.width, height: page.height }
  switch (background.kind) {
    case 'color':
      return { kind: 'color', color: background.color }
    case 'pdf':
      return { kind: 'pdf', asset: background.asset, page: background.page, dest: roundRect(box) }
    case 'image': {
      const info = await context.services.assets.imageSize(background.asset)
      if (!info) {
        context.report.missingAssets.push({ elementId: null, asset: background.asset })
        return WHITE
      }
      return { kind: 'image', asset: background.asset, ...fitImage(info, box, background.fit) }
    }
  }
}
