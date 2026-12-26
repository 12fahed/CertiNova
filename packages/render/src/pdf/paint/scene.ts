import type { Scene, SceneOp } from '../../scene/types.ts'
import { num } from '../content.ts'
import type { PaintContext } from './context.ts'
import { paintBackground } from './background.ts'
import { paintImage } from './image.ts'
import { paintQr } from './qr.ts'
import { paintText } from './text.ts'

/**
 * Paints a scene into `context.content`. One matrix turns the scene's y-down space into PDF's
 * y-up page space; everything below it uses scene coordinates.
 */
export function paintScene(scene: Scene, context: PaintContext): void {
  const { content } = context
  content.save().raw(`1 0 0 -1 0 ${num(scene.height)} cm`)
  paintBackground(scene.background, scene, context)
  for (const op of scene.ops) paintOp(op, context)
  content.restore()
}

function paintOp(op: SceneOp, context: PaintContext): void {
  switch (op.kind) {
    case 'text':
      return paintText(op, context)
    case 'image':
      return paintImage(op, context)
    case 'qr':
      return paintQr(op, context)
  }
}
