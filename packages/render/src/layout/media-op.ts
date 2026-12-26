import type { ImageElement, PhotoElement } from '../design/types.ts'
import type { ImageOp } from '../scene/types.ts'
import { fitImage, rotationAround } from './geometry.ts'
import type { LayoutContext } from './types.ts'

export async function layoutImageOp(
  element: ImageElement,
  context: LayoutContext,
): Promise<ImageOp | undefined> {
  const info = await context.services.assets.imageSize(element.asset)
  if (!info) {
    context.report.missingAssets.push({ elementId: element.id, asset: element.asset })
    return undefined
  }
  return {
    kind: 'image',
    id: element.id,
    transform: rotationAround(element, element.rotation),
    opacity: element.opacity,
    asset: element.asset,
    ...fitImage(info, element, element.fit),
    radius: 0,
  }
}

export async function layoutPhotoOp(
  element: PhotoElement,
  context: LayoutContext,
): Promise<ImageOp | undefined> {
  const value = context.request.row[element.field] ?? ''
  const photo =
    value === '' ? undefined : await context.services.assets.photo?.(value, element.field)
  if (!photo) {
    context.report.missingPhotos.push({ elementId: element.id, field: element.field, value })
    return undefined
  }
  const placement = fitImage(photo, element, element.fit)
  const limit = Math.min(placement.dest.width, placement.dest.height) / 2
  return {
    kind: 'image',
    id: element.id,
    transform: rotationAround(element, element.rotation),
    opacity: element.opacity,
    asset: photo.asset,
    ...placement,
    radius: Math.min(element.radius, limit),
  }
}
