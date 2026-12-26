import { StorageError } from '@certinova/storage'

const messages: Partial<Record<StorageError['code'], string>> = {
  'not-found': 'It no longer exists. It may have been deleted.',
  conflict: 'Something with that name already exists here.',
  'lock-lost': 'CertiNova is open in another tab.',
  closed: 'The database is closed. Reload the page.',
  'backup-invalid': 'This file is not a CertiNova backup, or it is damaged.',
  'backup-too-large': 'This backup is too large to import.',
  'backup-unsupported': 'This backup comes from a newer version of CertiNova.',
}

/** A sentence for the user. Storage errors keep their code across the worker boundary. */
export function errorMessage(error: unknown): string {
  // Import errors (lib/recipients) are written for the user.
  if (error instanceof Error && error.name === 'ImportError') return error.message
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && code in messages) return messages[code as StorageError['code']]!
  if (error instanceof StorageError && error.code === 'invalid') return error.message
  return 'Something went wrong. Please try again.'
}
