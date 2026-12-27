import type { DesignDocument } from '../design/types.ts'
import { parseFontFamily } from '../design/refs.ts'

export interface SnapshotAssetKeys {
  /** Uploaded fonts (SHA-256), sorted. Bundled fonts stay references in the document. */
  readonly fonts: readonly string[]
  /** The page background (image or PDF template) and image elements, sorted. */
  readonly images: readonly string[]
}

/** Assets a published snapshot carries: what the visible design draws. Never photos. */
export function snapshotAssetKeys(design: DesignDocument): SnapshotAssetKeys {
  const fonts = new Set<string>()
  const images = new Set<string>()
  const addFont = (family: string | undefined) => {
    const ref = family === undefined ? null : parseFontFamily(family)
    if (ref?.kind === 'asset') fonts.add(ref.sha256)
  }
  const { background } = design.page
  if (background.kind !== 'color') images.add(background.asset)
  for (const element of design.elements) {
    if (element.hidden) continue
    if (element.type === 'image') images.add(element.asset)
    if (element.type !== 'text') continue
    addFont(element.style.font.family)
    for (const run of element.runs) addFont(run.style?.font?.family)
  }
  return { fonts: [...fonts].sort(), images: [...images].sort() }
}
