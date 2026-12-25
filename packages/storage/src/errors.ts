export type StorageErrorCode =
  | 'not-found'
  | 'invalid'
  | 'conflict'
  | 'schema-too-new'
  | 'backup-invalid'
  | 'backup-too-large'
  | 'backup-unsupported'
  | 'closed'
  | 'lock-lost'
  | 'internal'

/** Every error this package throws on purpose. `code` survives the worker boundary. */
export class StorageError extends Error {
  override name = 'StorageError'
  constructor(
    readonly code: StorageErrorCode,
    message: string,
  ) {
    super(message)
  }
}

export function notFound(what: string, id: string): StorageError {
  return new StorageError('not-found', `${what} ${id} not found`)
}

export function invalid(message: string): StorageError {
  return new StorageError('invalid', message)
}
