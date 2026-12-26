import { RenderError, RenderErrorCode, attempt, type Result } from '../errors.ts'
import { DESIGN_FORMAT, DESIGN_VERSION } from './limits.ts'
import type { DesignDocument } from './types.ts'
import { parseElements } from './validate/elements.ts'
import { parseFields } from './validate/fields.ts'
import { parsePage } from './validate/page.ts'
import { ObjectReader } from './validate/reader.ts'

/** Validates a design document strictly. Unknown keys, bad values and broken references fail. */
export function parseDesign(json: unknown): Result<DesignDocument> {
  return attempt(() => readDesign(json))
}

function readDesign(json: unknown): DesignDocument {
  const doc = ObjectReader.of(json, '', ['format', 'v', 'page', 'fields', 'elements'])
  if (doc.raw('format') !== DESIGN_FORMAT) {
    throw new RenderError(
      RenderErrorCode.DesignUnsupportedFormat,
      `expected format "${DESIGN_FORMAT}"`,
      'format',
    )
  }
  if (doc.raw('v') !== DESIGN_VERSION) {
    throw new RenderError(
      RenderErrorCode.DesignUnsupportedVersion,
      `expected version ${DESIGN_VERSION}, got ${JSON.stringify(doc.raw('v'))}`,
      'v',
    )
  }
  const page = parsePage(doc.raw('page'), 'page')
  const fields = parseFields(doc.raw('fields'), 'fields')
  const context = {
    fieldKeys: new Set(fields.map((field) => field.key)),
    elementIds: new Set<string>(),
  }
  const elements = parseElements(doc.raw('elements'), 'elements', context)
  return { format: DESIGN_FORMAT, v: DESIGN_VERSION, page, fields, elements }
}
