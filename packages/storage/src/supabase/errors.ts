import { StorageError, type StorageErrorCode, type TeamErrorReason } from '../errors.ts'

interface CnCode {
  code: StorageErrorCode
  reason: TeamErrorReason
  message: string
}

/** The database's error codes (supabase/README.md). */
export const CN_CODES: Readonly<Record<string, CnCode>> = {
  CN000: { code: 'unauthenticated', reason: 'not_authenticated', message: 'Sign in first' },
  CN001: { code: 'limit', reason: 'member_limit', message: 'The team has 10 members' },
  CN002: { code: 'limit', reason: 'storage_limit', message: 'The team has no storage left' },
  CN003: {
    code: 'limit',
    reason: 'recipient_row_limit',
    message: 'The team holds 50,000 recipient rows',
  },
  CN004: {
    code: 'invalid',
    reason: 'file_size_mismatch',
    message: 'The file is larger than declared',
  },
  CN005: { code: 'limit', reason: 'team_limit', message: 'An account owns at most 3 teams' },
  CN010: { code: 'conflict', reason: 'last_owner', message: 'A team needs at least one owner' },
  CN011: { code: 'forbidden', reason: 'forbidden', message: 'Your role does not allow this' },
  CN012: { code: 'not-found', reason: 'not_found', message: 'Not found' },
  CN013: { code: 'invalid', reason: 'invalid_role', message: 'This role cannot be invited' },
  CN020: { code: 'not-found', reason: 'invite_not_found', message: 'This invite does not exist' },
  CN021: { code: 'conflict', reason: 'invite_expired', message: 'This invite has expired' },
  CN022: { code: 'conflict', reason: 'invite_revoked', message: 'This invite was revoked' },
  CN023: { code: 'conflict', reason: 'invite_used', message: 'This invite was already used' },
  CN024: { code: 'conflict', reason: 'already_member', message: 'You are already in this team' },
  CN030: {
    code: 'locked',
    reason: 'design_locked',
    message: 'Someone else is editing this design',
  },
  CN031: { code: 'design-lock-lost', reason: 'lock_lost', message: 'Someone else took the design' },
  CN040: { code: 'conflict', reason: 'batch_immutable', message: 'The batch can no longer change' },
  CN041: {
    code: 'conflict',
    reason: 'project_has_batches',
    message: 'Delete the project’s batches first',
  },
  CN042: {
    code: 'conflict',
    reason: 'version_pinned',
    message: 'A batch uses this version, so it cannot be deleted',
  },
  CN043: {
    code: 'invalid',
    reason: 'folder_cycle',
    message: 'A folder cannot move into itself or its subfolders',
  },
  CN044: {
    code: 'conflict',
    reason: 'owns_shared_teams',
    message: 'Hand over your shared teams first',
  },
  CN045: {
    code: 'conflict',
    reason: 'team_id_used',
    message: 'This team ID belonged to a deleted team',
  },
}

// Their detail is data for the app (a user ID, a list of teams), not a sentence.
const DATA_DETAIL: ReadonlySet<TeamErrorReason> = new Set([
  'design_locked',
  'lock_lost',
  'owns_shared_teams',
])

const POSTGRES_CODES: Readonly<Record<string, StorageErrorCode>> = {
  '42501': 'forbidden',
  '23503': 'invalid',
  '23505': 'conflict',
  '23502': 'invalid',
  '23514': 'invalid',
  '22001': 'invalid',
  '22023': 'invalid',
  '22P02': 'invalid',
  PGRST116: 'not-found',
  PGRST301: 'unauthenticated',
  PGRST302: 'unauthenticated',
  PGRST303: 'unauthenticated',
}

type ErrorLike = {
  name?: unknown
  message?: unknown
  code?: unknown
  details?: unknown
  status?: unknown
  statusCode?: unknown
  __isAuthError?: unknown
  __isStorageError?: unknown
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function isOffline(message: string): boolean {
  return /fetch failed|failed to fetch|networkerror|network request failed|load failed|econnrefused/i.test(
    message,
  )
}

function fromCn(cn: string, details: string, cause: unknown): StorageError {
  const known = CN_CODES[cn]
  if (!known) return new StorageError('internal', `Server error ${cn}`, { cause })
  return new StorageError(
    known.code,
    details && !DATA_DETAIL.has(known.reason) ? details : known.message,
    {
      reason: known.reason,
      detail: details || undefined,
      cause,
    },
  )
}

/**
 * Turns anything supabase-js returns or throws (PostgREST, Storage, Auth, fetch) into a
 * `StorageError`. `what` names the thing for not-found messages.
 */
export function toStorageError(error: unknown, what = 'Item'): StorageError {
  if (error instanceof StorageError) return error
  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike
  const message = text(e.message) || String(error)
  const code = text(e.code)
  const details = text(e.details)

  if (isOffline(message) || (e.name === 'AuthRetryableFetchError' && !e.status)) {
    return new StorageError('offline', 'The server cannot be reached', { cause: error })
  }

  if (e.__isAuthError) {
    const status = typeof e.status === 'number' ? e.status : 0
    const reason: TeamErrorReason = `auth:${code || 'unknown'}`
    const kind: StorageErrorCode =
      status === 429
        ? 'limit'
        : /session|refresh_token|jwt|bad_jwt|not_authenticated/.test(code)
          ? 'unauthenticated'
          : 'invalid'
    return new StorageError(kind, message, { reason, cause: error })
  }

  if (e.__isStorageError || e.name === 'StorageApiError') {
    const cn = /code: (CN\d{3})/.exec(message)?.[1]
    if (cn) return fromCn(cn, '', error)
    const status = Number(e.status ?? e.statusCode)
    if (/row-level security|unauthorized|access ?denied/i.test(message) || status === 403) {
      return new StorageError('forbidden', 'Your role does not allow this', { cause: error })
    }
    if (status === 404 || /not ?found/i.test(message) || code === 'NoSuchKey') {
      return new StorageError('not-found', `${what} not found`, { cause: error })
    }
    if (status === 413 || /too large|maximum allowed size/i.test(message)) {
      return new StorageError('invalid', 'The file is too large', { cause: error })
    }
    if (status === 401)
      return new StorageError('unauthenticated', 'Sign in first', { cause: error })
    if (status === 409) return new StorageError('conflict', message, { cause: error })
    return new StorageError('internal', message, { cause: error })
  }

  if (/^CN\d{3}$/.test(code)) return fromCn(code, details, error)
  const mapped = POSTGRES_CODES[code]
  if (mapped === 'not-found')
    return new StorageError('not-found', `${what} not found`, { cause: error })
  if (mapped === 'forbidden') {
    return new StorageError('forbidden', 'Your role does not allow this', { cause: error })
  }
  if (mapped) return new StorageError(mapped, details || message, { cause: error })
  return new StorageError('internal', message, { cause: error })
}

/** Unwraps a supabase-js `{ data, error }` result. */
export function unwrap<T>(result: { data: T; error: unknown }, what?: string): NonNullable<T> {
  if (result.error) throw toStorageError(result.error, what)
  return result.data as NonNullable<T>
}

/** Like `unwrap`, but `null` data is fine. */
export function unwrapNullable<T>(result: { data: T; error: unknown }, what?: string): T {
  if (result.error) throw toStorageError(result.error, what)
  return result.data
}
