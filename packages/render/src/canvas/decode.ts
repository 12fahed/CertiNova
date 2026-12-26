/**
 * Decodes image bytes to an ImageBitmap, in windows and workers. EXIF orientation is applied, so
 * `imageSize` for the layout should report the oriented size. Raster formats only (PNG, JPEG,
 * WebP): `createImageBitmap` does not take SVG.
 */
export function decodeImage(bytes: Uint8Array, mime: string): Promise<ImageBitmap> {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime })
  return createImageBitmap(blob, { imageOrientation: 'from-image' })
}
