import type { DesignVersionSummary } from '@certinova/storage'
import type { SaveStatus } from './autosave.ts'

const statusText: Record<SaveStatus, string> = {
  saved: 'saved',
  pending: 'saving…',
  saving: 'saving…',
  error: 'not saved',
}

/** The header line after the design name: "version 4 · saved". */
export function saveStatusLine(
  status: SaveStatus,
  latest: Pick<DesignVersionSummary, 'number'> | null,
): string {
  const version = latest ? `version ${latest.number}` : 'draft'
  return `${version} · ${statusText[status]}`
}

/** For screen readers, announced when it changes. */
export function saveStatusAnnouncement(status: SaveStatus): string {
  switch (status) {
    case 'saved':
      return 'All changes saved on this device.'
    case 'error':
      return 'The last change could not be saved.'
    default:
      return 'Saving…'
  }
}
