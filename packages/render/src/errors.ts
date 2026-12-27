// Stable error codes. Part of the public contract: never rename or reuse one.
export const RenderErrorCode = {
  DesignNotObject: 'design_not_object',
  DesignUnsupportedFormat: 'design_unsupported_format',
  DesignUnsupportedVersion: 'design_unsupported_version',
  DesignUnknownKey: 'design_unknown_key',
  DesignMissingKey: 'design_missing_key',
  DesignInvalidValue: 'design_invalid_value',
  DesignOutOfRange: 'design_out_of_range',
  DesignLimitExceeded: 'design_limit_exceeded',
  DesignInvalidColor: 'design_invalid_color',
  DesignInvalidAsset: 'design_invalid_asset',
  DesignInvalidFont: 'design_invalid_font',
  DesignDuplicateId: 'design_duplicate_id',
  DesignDuplicateFieldKey: 'design_duplicate_field_key',
  DesignMultipleNameFields: 'design_multiple_name_fields',
  DesignUnknownField: 'design_unknown_field',
  DesignQrNotSquare: 'design_qr_not_square',
  DesignQrLowContrast: 'design_qr_low_contrast',

  VerifyUrlMissing: 'verify_url_missing',
  QrDataTooLong: 'qr_data_too_long',

  FontMissing: 'font_missing',
  FontFormatUnsupported: 'font_format_unsupported',
  AssetMissing: 'asset_missing',
  ImageFormatUnsupported: 'image_format_unsupported',
  PdfTemplateInvalid: 'pdf_template_invalid',

  SnapshotInvalid: 'snapshot_invalid',
  SnapshotUnsupportedVersion: 'snapshot_unsupported_version',
  SnapshotAssetMismatch: 'snapshot_asset_mismatch',
} as const

export type RenderErrorCode = (typeof RenderErrorCode)[keyof typeof RenderErrorCode]

export class RenderError extends Error {
  readonly code: RenderErrorCode
  /** Where in the design the problem is, for example `elements[2].style.size`. */
  readonly path: string

  constructor(code: RenderErrorCode, message: string = code, path = '') {
    super(path ? `${path}: ${message}` : message)
    this.name = 'RenderError'
    this.code = code
    this.path = path
  }
}

export interface Failure {
  readonly ok: false
  readonly code: RenderErrorCode
  readonly message: string
  readonly path: string
}

export type Result<T> = { readonly ok: true; readonly value: T } | Failure

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

export function fail(error: RenderError): Failure {
  return { ok: false, code: error.code, message: error.message, path: error.path }
}

// Runs code that throws RenderError and turns expected failures into a Result.
export function attempt<T>(run: () => T): Result<T> {
  try {
    return ok(run())
  } catch (error) {
    if (error instanceof RenderError) return fail(error)
    throw error
  }
}

export async function attemptAsync<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await run())
  } catch (error) {
    if (error instanceof RenderError) return fail(error)
    throw error
  }
}
