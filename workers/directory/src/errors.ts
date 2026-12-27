import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { ErrorCode, type ErrorBody } from '@certinova/directory-client'

export { ErrorCode }
export type { ErrorBody }

export class ApiError extends Error {
  readonly status: ContentfulStatusCode
  readonly code: ErrorCode
  readonly headers: Readonly<Record<string, string>>

  constructor(
    status: ContentfulStatusCode,
    code: ErrorCode,
    message: string,
    headers: Record<string, string> = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.headers = headers
  }
}

export const badBody = (message: string): ApiError =>
  new ApiError(400, ErrorCode.InvalidBody, message)

export const notFound = (code: ErrorCode, message: string): ApiError =>
  new ApiError(404, code, message)

export const conflict = (code: ErrorCode, message: string): ApiError =>
  new ApiError(409, code, message)

export function errorBody(code: ErrorCode, message: string): ErrorBody {
  return { error: { code, message } }
}
