import type { DesignDocument } from '@certinova/render'
import type { RecipientFieldMap, RecipientList, RecipientPhoto } from '@certinova/storage'
import { findEmailColumn, type GenerateRow } from '@/lib/generate/index.ts'
import {
  checkRows,
  requirements,
  type CheckSummary,
  type RowProblem,
} from '@/lib/recipients/checks.ts'
import { listFieldMapper } from '@/lib/recipients/match.ts'
import { createPhotoIndex } from '@/lib/recipients/photo-match.ts'
import type { FieldMapping } from '@/lib/rows/field-mapper.ts'
import { rowValues, type RecipientCells } from '@/lib/rows/row-values.ts'

export interface IssueListRow {
  readonly id: string
  readonly values: RecipientCells
}

export interface IssueRowsInput {
  readonly design: DesignDocument
  readonly list: Pick<RecipientList, 'columns' | 'fieldMap'>
  readonly rows: readonly IssueListRow[]
  readonly photos: readonly Pick<RecipientPhoto, 'fileName' | 'id'>[]
  /** Row IDs picked on the recipients screen; null issues the whole list. */
  readonly selection?: ReadonlySet<string> | null
}

export interface IssueRows {
  /** Rows considered: the selection, or the whole list. */
  readonly considered: number
  /** Rows that can be drawn, in list order, numbered by list position. */
  readonly ready: readonly GenerateRow[]
  readonly summary: CheckSummary
  /** Problems by list row number (1-based). */
  readonly problems: ReadonlyMap<number, readonly RowProblem[]>
}

function mapFromMapping(mapping: FieldMapping): RecipientFieldMap {
  const map: RecipientFieldMap = {}
  for (const [field, column] of mapping.columns) map[column] = field
  return map
}

/** Checks the rows against one design and turns the ready ones into generate rows. */
export function issueRows(input: IssueRowsInput): IssueRows {
  const { design, list, selection } = input
  const mapping = listFieldMapper(list.fieldMap).map(design.fields, list.columns)
  const need = requirements(design)
  const photos = createPhotoIndex(input.photos)
  const email = findEmailColumn(list.columns)
  const picked: { row: IssueListRow; number: number }[] = []
  input.rows.forEach((row, index) => {
    if (!selection || selection.has(row.id)) picked.push({ row, number: index + 1 })
  })
  const result = checkRows(
    picked.map(({ row }) => row.values),
    mapFromMapping(mapping),
    need.required,
    { nameField: need.nameField, photoFields: need.photoFields, hasPhoto: photos.has },
  )
  const ready: GenerateRow[] = []
  const problems = new Map<number, readonly RowProblem[]>()
  picked.forEach(({ row, number }, index) => {
    const found = result.problems.get(index)
    if (found) problems.set(number, found)
    if (found?.some((problem) => problem.blocks)) return
    const address = email === null ? '' : (row.values[email] ?? '').trim()
    ready.push({
      number,
      values: rowValues(design, mapping, row.values),
      ...(address && { email: address }),
    })
  })
  return { considered: picked.length, ready, summary: result.summary, problems }
}
