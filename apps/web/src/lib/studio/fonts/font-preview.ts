import { fontFileUrl, getBundledFamily } from '@certinova/fonts'
import { parseFontFamily } from '@certinova/render'
import { previewFile } from './catalog.ts'

/** CSS family name a design font is previewed under in the studio's own UI. */
export function previewFamily(family: string): string {
  return `cn-preview-${family.replace(/[^a-z0-9]+/gi, '-')}`
}

const loaded = new Map<string, Promise<boolean>>()

/**
 * Registers the font with the page through FontFace, once, so pickers can show a sample in it.
 * Bundled fonts load from their asset URL; uploaded ones from `bytes`. Resolves false where the
 * browser has no FontFace (tests) or the font does not load.
 */
export function loadPreviewFont(
  family: string,
  bytes?: () => Promise<Uint8Array | undefined>,
): Promise<boolean> {
  let pending = loaded.get(family)
  if (pending) return pending
  pending = load(family, bytes).catch(() => false)
  loaded.set(family, pending)
  return pending
}

async function load(
  family: string,
  bytes?: () => Promise<Uint8Array | undefined>,
): Promise<boolean> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts)
    return false
  const ref = parseFontFamily(family)
  let source: string | ArrayBuffer
  if (ref.kind === 'bundled') {
    const bundled = getBundledFamily(ref.id)
    if (!bundled) return false
    source = `url(${fontFileUrl(previewFile(bundled)).href})`
  } else {
    const data = await bytes?.()
    if (!data) return false
    source = data.slice().buffer
  }
  const face = new FontFace(previewFamily(family), source)
  await face.load()
  document.fonts.add(face)
  return true
}
