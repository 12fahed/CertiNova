import type { ImportMode } from '@/composables/recipients/useRecipientList.ts'
import type { ImportResult } from '@/lib/recipients/table.ts'

/** What the import dialog hands back: a parsed table, or an empty list to type into. */
export type ImportChoice =
  | { kind: 'table'; result: ImportResult; name: string; mode: ImportMode }
  | { kind: 'empty'; name: string }
