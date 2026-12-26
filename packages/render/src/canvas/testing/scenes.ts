import type {
  ImageOp,
  QrOp,
  Rect,
  Scene,
  SceneBackground,
  SceneOp,
  TextOp,
} from '../../scene/types.ts'
import type { PaintImage, PaintResources } from '../types.ts'

export const NO_RESOURCES: PaintResources = { images: new Map(), templates: new Map() }

export function scene(
  ops: SceneOp[],
  background: SceneBackground = { kind: 'color', color: '#FFFFFF' },
  size: { width: number; height: number } = { width: 200, height: 100 },
): Scene {
  return { version: 1, ...size, background, ops, fonts: {} }
}

export function imageOp(
  asset: string,
  src: Rect,
  dest: Rect,
  extra: Partial<ImageOp> = {},
): ImageOp {
  return {
    kind: 'image',
    id: 'img',
    transform: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    asset,
    src,
    dest,
    radius: 0,
    ...extra,
  }
}

export function qrOp(matrix: string[], box: Rect, extra: Partial<QrOp> = {}): QrOp {
  const moduleSize = box.width / (matrix.length + 8)
  return {
    kind: 'qr',
    id: 'qr',
    transform: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    box,
    dark: '#000000',
    light: '#FFFFFF',
    x: box.x + 4 * moduleSize,
    y: box.y + 4 * moduleSize,
    moduleSize,
    matrix,
    ...extra,
  }
}

export function images(entries: Record<string, PaintImage>): PaintResources {
  return { images: new Map(Object.entries(entries)), templates: new Map() }
}

export function textOps(target: Scene): TextOp[] {
  return target.ops.filter((op): op is TextOp => op.kind === 'text')
}
