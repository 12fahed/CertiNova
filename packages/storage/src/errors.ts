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
  // Team workspaces (Supabase).
  /** Not signed in, or the session expired. */
  | 'unauthenticated'
  /** The role does not allow it (CN011, RLS). */
  | 'forbidden'
  /** A team limit: members, storage, recipient rows or owned teams. See `reason`. */
  | 'limit'
  /** Another member holds the design lock (CN030). `detail` is the holder's user ID. */
  | 'locked'
  /** Renewing a design lock that another member took (CN031). Not the tab lock (`lock-lost`). */
  | 'design-lock-lost'
  /** The server cannot be reached. */
  | 'offline'
  /** The operation does not exist for this kind of workspace. */
  | 'unsupported'

/** The database's stable error keys (supabase/README.md), plus auth errors as `auth:<code>`. */
export type TeamErrorReason =
  | 'not_authenticated'
  | 'member_limit'
  | 'storage_limit'
  | 'recipient_row_limit'
  | 'file_size_mismatch'
  | 'team_limit'
  | 'last_owner'
  | 'forbidden'
  | 'not_found'
  | 'invalid_role'
  | 'invite_not_found'
  | 'invite_expired'
  | 'invite_revoked'
  | 'invite_used'
  | 'already_member'
  | 'design_locked'
  | 'lock_lost'
  | 'batch_immutable'
  | 'project_has_batches'
  | 'version_pinned'
  | 'folder_cycle'
  | 'owns_shared_teams'
  | 'team_id_used'
  | `auth:${string}`

export interface StorageErrorOptions {
  reason?: TeamErrorReason | undefined
  /** Extra data from the server, e.g. the lock holder's user ID. */
  detail?: string | undefined
  cause?: unknown
}

/** Every error this package throws on purpose. `code` survives the worker boundary. */
export class StorageError extends Error {
  override name = 'StorageError'
  readonly reason: TeamErrorReason | undefined
  readonly detail: string | undefined

  constructor(
    readonly code: StorageErrorCode,
    message: string,
    options: StorageErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.reason = options.reason
    this.detail = options.detail
  }
}

export function notFound(what: string, id: string): StorageError {
  return new StorageError('not-found', `${what} ${id} not found`)
}

export function invalid(message: string): StorageError {
  return new StorageError('invalid', message)
}

export function unsupported(message: string): StorageError {
  return new StorageError('unsupported', message)
}
