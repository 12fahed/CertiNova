import {
  parseFontFamily,
  type DesignDocument,
  type RowValues,
  type SystemValues,
} from '@certinova/render'
import type { FieldMapping } from '@/lib/rows/field-mapper.ts'
import { rowValues, type RecipientCells } from '@/lib/rows/row-values.ts'
import { scanDesign } from './collect.ts'
import type { ScanInput } from './client.ts'

/** SHA-256 of every uploaded font the scanned elements use. */
export function uploadedFontHashes(design: DesignDocument): string[] {
  const hashes = new Set<string>()
  const add = (family: string | undefined): void => {
    if (!family) return
    const ref = parseFontFamily(family)
    if (ref.kind === 'asset') hashes.add(ref.sha256)
  }
  for (const element of scanDesign(design).elements) {
    if (element.type !== 'text') continue
    add(element.style.font.family)
    for (const run of element.runs) add(run.style?.font?.family)
  }
  return [...hashes]
}

export interface ScanInputOptions {
  readonly design: DesignDocument
  readonly mapping: FieldMapping
  readonly rows: readonly RecipientCells[]
  readonly labels: readonly string[]
  readonly system: SystemValues
  /** The list's photo for a row's file name. Without it, every photo counts as missing. */
  readonly photo?: (value: string) => { width: number; height: number } | undefined
  /** Bytes of an uploaded font, or undefined when it is missing (the scan then substitutes). */
  readFont(sha256: string): Promise<Uint8Array | undefined>
}

/** Everything a scan needs, copied out of the page: the worker can't reach storage. */
export async function buildScanInput(options: ScanInputOptions): Promise<ScanInput> {
  const { design, mapping } = options
  const fonts: Record<string, Uint8Array> = {}
  for (const sha256 of uploadedFontHashes(design)) {
    const bytes = await options.readFont(sha256)
    if (bytes) fonts[sha256] = bytes
  }
  const rows = options.rows.map((cells) => rowValues(design, mapping, cells))
  return {
    design,
    rows,
    names: options.labels,
    fonts,
    system: options.system,
    ...(options.photo && { photos: photoSizes(design, rows, options.photo) }),
  }
}

/** Sizes of the photos the rows name, so the worker can tell found photos from missing ones. */
export function photoSizes(
  design: DesignDocument,
  rows: readonly RowValues[],
  photo: NonNullable<ScanInputOptions['photo']>,
): Map<string, { width: number; height: number }> {
  const fields = new Set(
    design.elements.flatMap((element) => (element.type === 'photo' ? [element.field] : [])),
  )
  const sizes = new Map<string, { width: number; height: number }>()
  for (const row of rows) {
    for (const field of fields) {
      const value = row[field] ?? ''
      if (value === '' || sizes.has(value)) continue
      const found = photo(value)
      if (found) sizes.set(value, { width: found.width, height: found.height })
    }
  }
  return sizes
}
