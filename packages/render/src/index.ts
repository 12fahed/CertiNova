const MM_PER_INCH = 25.4

export function mmToPx(mm: number, dpi = 96): number {
  return (mm / MM_PER_INCH) * dpi
}

export { RECORD_PDF_SAVE_OPTIONS, attachRecordToPdf, savePdfWithRecord } from './pdf-record.ts'

export { RenderError, RenderErrorCode } from './errors.ts'
export type { Failure, Result } from './errors.ts'

export type * from './design/types.ts'
export { parseDesign } from './design/parse.ts'
export { contrastRatio, isHexColor, relativeLuminance } from './design/color.ts'
export { isAssetHash, isFontFamily, parseFontFamily } from './design/refs.ts'
export type { FontFamilyRef } from './design/refs.ts'
export * from './design/limits.ts'
export { DATE_FORMATS } from './design/validate/runs.ts'

export { resolveRun, resolveRunsText, resolveTextSpans } from './runs/resolve.ts'
export type { ResolvedSpan, RowValues, SystemValues } from './runs/resolve.ts'
export { DEFAULT_DATE_FORMAT, formatDate } from './runs/date-format.ts'
export { applyTransform } from './runs/transform.ts'
export { sampleRow } from './runs/sample.ts'

export { createHarfBuzzShaper, importHarfBuzz, loadHarfBuzzShaper } from './shaping/harfbuzz.ts'
export type { HarfBuzz, HarfBuzzLoader } from './shaping/harfbuzz.ts'
export type * from './shaping/types.ts'

export { checkFontData } from './fonts/sniff.ts'
export type { FontFormatCheck } from './fonts/sniff.ts'
export type * from './fonts/types.ts'

export { createLayoutEngine } from './layout/engine.ts'
export type { LayoutEngine } from './layout/engine.ts'
export { QR_QUIET_ZONE, SAMPLE_VERIFY_URL, qrMatrix } from './layout/qr.ts'
export { recordInputs } from './layout/report.ts'
export { fitImage, rotationAround } from './layout/geometry.ts'
export type { Placement, Size } from './layout/geometry.ts'
export type * from './layout/types.ts'
export { SIZE_STEP } from './text/fit.ts'

export { SCENE_VERSION } from './scene/types.ts'
export type * from './scene/types.ts'
