import type { DesignDocument } from '../design/types.ts'
import type { RowValues } from '../runs/resolve.ts'
import type {
  FallbackReport,
  LayoutReport,
  MissingAssetReport,
  MissingPhotoReport,
  OverflowReport,
  RecordInputs,
  SubstitutionReport,
} from '../scene/types.ts'
import { isWhitespace } from '../text/script.ts'

export class ReportCollector {
  readonly overflows: OverflowReport[] = []
  readonly substitutions: SubstitutionReport[] = []
  readonly missingPhotos: MissingPhotoReport[] = []
  readonly missingAssets: MissingAssetReport[] = []
  private readonly fallbacks = new Map<
    string,
    { elementId: string; font: string | null; chars: Set<string> }
  >()

  /** Merges characters per element and font. */
  fallback(elementId: string, characters: string, font: string | null): void {
    const key = `${elementId}\u0000${font ?? ''}`
    let entry = this.fallbacks.get(key)
    if (!entry) {
      entry = { elementId, font, chars: new Set() }
      this.fallbacks.set(key, entry)
    }
    for (const char of characters) if (!isWhitespace(char)) entry.chars.add(char)
  }

  build(record: RecordInputs): LayoutReport {
    const fallbacks: FallbackReport[] = [...this.fallbacks.values()]
      .filter((entry) => entry.chars.size > 0)
      .map((entry) => ({
        elementId: entry.elementId,
        characters: [...entry.chars].join(''),
        font: entry.font,
      }))
    return {
      overflows: this.overflows,
      fallbacks,
      substitutions: this.substitutions,
      missingPhotos: this.missingPhotos,
      missingAssets: this.missingAssets,
      record,
    }
  }
}

/** The name and every other non-empty field value except photo files, for packages/record. */
export function recordInputs(design: DesignDocument, row: RowValues): RecordInputs {
  const photoFields = new Set(
    design.elements.flatMap((element) => (element.type === 'photo' ? [element.field] : [])),
  )
  let name: string | null = null
  const fields: Record<string, string> = {}
  for (const field of design.fields) {
    const value = row[field.key] ?? ''
    if (field.role === 'name') name = value
    else if (value !== '' && !photoFields.has(field.key)) fields[field.key] = value
  }
  return { name, fields }
}
