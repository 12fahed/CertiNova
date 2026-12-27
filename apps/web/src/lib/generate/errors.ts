/** Why one row was not drawn. The batch goes on without it. */
export interface RowFailure {
  readonly code: string
  readonly message: string
}

export class RowError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'RowError'
    this.code = code
  }
}

export function toRowFailure(error: unknown): RowFailure {
  if (error instanceof Error) {
    const code = 'code' in error && typeof error.code === 'string' ? error.code : 'render_failed'
    return { code, message: error.message }
  }
  return { code: 'render_failed', message: String(error) }
}

export type GenerateErrorCode =
  | 'no_rows'
  | 'project_title_missing'
  | 'name_field_missing'
  | 'signer_missing'
  | 'invalid_origin'
  | 'expiry_before_issue'
  | 'design_hash_invalid'
  | 'output_failed'
  | 'thread_failed'

/** The whole job cannot run or had to stop. */
export class GenerateError extends Error {
  readonly code: GenerateErrorCode

  constructor(code: GenerateErrorCode, message: string) {
    super(message)
    this.name = 'GenerateError'
    this.code = code
  }
}
