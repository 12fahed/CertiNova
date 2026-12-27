import type { RecipientsRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import { sha256Hex } from '../hash.ts'
import type { SqlExecutor, SqlParams } from '../sql/driver.ts'
import type {
  Page,
  RecipientFieldMap,
  RecipientList,
  RecipientListSource,
  RecipientPhoto,
  RecipientPhotoInput,
  RecipientRow,
  RecipientSourceKind,
  RecipientValues,
} from '../types.ts'
import { requireMime } from './assets.ts'
import {
  chunks,
  fromJson,
  pageClause,
  placeholders,
  requireName,
  requireStringMap,
  toJson,
  type Context,
} from './context.ts'
import { requireProject, touchProject } from './projects.ts'
import { collectUnusedBlobs } from './workspaces.ts'

export const MAX_RECIPIENT_COLUMNS = 200
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024
export const MAX_PHOTO_PIXELS_SIDE = 100_000
export const MAX_FILE_NAME_LENGTH = 255
export const MAX_SOURCE_URL_LENGTH = 2048
export const RECIPIENT_SOURCE_KINDS: readonly RecipientSourceKind[] = [
  'csv',
  'xlsx',
  'paste',
  'sheet',
  'manual',
]

interface ListRow {
  id: string
  project_id: string
  name: string
  columns: string
  field_map: string
  source: string | null
  row_count: number
  photo_count: number
  created_at: number
  updated_at: number
  purged_at: number | null
}

interface RowRow {
  id: string
  list_id: string
  position: number
  values: string
}

interface PhotoRow {
  id: string
  list_id: string
  file_key: string
  file_name: string
  mime: string
  size: number
  width: number
  height: number
  sha256: string
  created_at: number
}

const LIST_COLUMNS = `*,
  (SELECT count(*) FROM recipient_rows WHERE list_id = recipient_lists.id) AS row_count,
  (SELECT count(*) FROM recipient_photos WHERE list_id = recipient_lists.id) AS photo_count`
const PHOTO_COLUMNS =
  'id, list_id, file_key, file_name, mime, size, width, height, sha256, created_at'

function toList(row: ListRow): RecipientList {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    columns: fromJson<string[]>(row.columns),
    fieldMap: fromJson<RecipientFieldMap>(row.field_map),
    source: row.source === null ? null : fromJson<RecipientListSource>(row.source),
    rowCount: row.row_count,
    photoCount: row.photo_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    purgedAt: row.purged_at,
  }
}

function toRow(row: RowRow): RecipientRow {
  return {
    id: row.id,
    listId: row.list_id,
    position: row.position,
    values: fromJson<RecipientValues>(row.values),
  }
}

function toPhoto(row: PhotoRow): RecipientPhoto {
  return {
    id: row.id,
    listId: row.list_id,
    fileKey: row.file_key,
    fileName: row.file_name,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
    createdAt: row.created_at,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireText(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string') throw invalid(`${what} must be text`)
  const text = value.trim()
  if (!text) throw invalid(`${what} must not be empty`)
  if (text.length > max) throw invalid(`${what} is longer than ${max}`)
  return text
}

/**
 * The key photos are matched on: the file name without folders, trimmed, NFC, lower case.
 * Use it for the values in a photo column too. Returns '' when nothing is left.
 */
export function photoFileKey(fileName: string): string {
  const base = fileName.split(/[\\/]/).at(-1) ?? ''
  return base.trim().normalize('NFC').toLowerCase().normalize('NFC')
}

export function requireFieldMap(value: unknown): RecipientFieldMap {
  if (!isRecord(value)) throw invalid('Field map must be an object')
  const entries = Object.entries(value)
  if (entries.length > MAX_RECIPIENT_COLUMNS) throw invalid('Field map has too many columns')
  const seen = new Set<string>()
  const out: [string, string | null][] = []
  for (const [column, field] of entries) {
    const key = requireName(column, 'Field map column')
    if (seen.has(key)) throw invalid('Field map columns must be unique')
    seen.add(key)
    out.push([key, field === null ? null : requireName(field, 'Design field key')])
  }
  return Object.fromEntries(out)
}

export function requireSource(value: unknown): RecipientListSource | null {
  if (value === null) return null
  if (!isRecord(value)) throw invalid('Source must be an object')
  for (const key of Object.keys(value)) {
    if (!['kind', 'name', 'sheet', 'url'].includes(key))
      throw invalid(`Unknown source field ${key}`)
  }
  const kind = value['kind']
  if (!RECIPIENT_SOURCE_KINDS.includes(kind as RecipientSourceKind)) {
    throw invalid('Unknown source kind')
  }
  const source: RecipientListSource = { kind: kind as RecipientSourceKind }
  if (value['name'] !== undefined) {
    source.name = requireText(value['name'], 'Source name', MAX_FILE_NAME_LENGTH)
  }
  if (value['sheet'] !== undefined) source.sheet = requireName(value['sheet'], 'Sheet name')
  if (value['url'] !== undefined) {
    const url = requireText(value['url'], 'Source link', MAX_SOURCE_URL_LENGTH)
    if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
      throw invalid('Source link must be an http or https URL')
    }
    source.url = url
  }
  return source
}

export interface PhotoParams {
  key: string
  fileName: string
  mime: string
  bytes: Uint8Array
  width: number
  height: number
}

export function requirePhoto(value: unknown): PhotoParams {
  if (!isRecord(value)) throw invalid('Photo must be an object')
  const fileName = requireText(value['fileName'], 'File name', MAX_FILE_NAME_LENGTH)
  const key = photoFileKey(fileName)
  if (!key) throw invalid(`File name ${fileName} has no name part`)
  const mime = requireMime(value['mime'])
  if (!mime.startsWith('image/')) throw invalid(`${fileName} is not an image`)
  const bytes = value['bytes']
  if (!(bytes instanceof Uint8Array)) throw invalid('Photo bytes must be a Uint8Array')
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw invalid(`${fileName} is too large`)
  const side = (n: unknown): number => {
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > MAX_PHOTO_PIXELS_SIDE) {
      throw invalid(`${fileName} has an invalid width or height`)
    }
    return n as number
  }
  return { key, fileName, mime, bytes, width: side(value['width']), height: side(value['height']) }
}

async function photoHashes(tx: SqlExecutor, where: string, params: SqlParams): Promise<string[]> {
  const rows = await tx.all<{ sha256: string }>(
    `SELECT DISTINCT sha256 FROM recipient_photos WHERE ${where}`,
    params,
  )
  return rows.map((row) => row.sha256)
}

/** Deletes a list's photos and frees bytes nothing else uses. Returns the number deleted. */
export async function deleteListPhotos(tx: SqlExecutor, listId: string): Promise<number> {
  const hashes = await photoHashes(tx, 'list_id = ?', [listId])
  const { changes } = await tx.run('DELETE FROM recipient_photos WHERE list_id = ?', [listId])
  await collectUnusedBlobs(tx, hashes)
  return changes
}

export function requireColumns(value: unknown): string[] {
  if (!Array.isArray(value)) throw invalid('Columns must be a list')
  if (value.length > MAX_RECIPIENT_COLUMNS) throw invalid('Too many columns')
  const columns = value.map((column) => requireName(column, 'Column name'))
  if (new Set(columns).size !== columns.length) throw invalid('Column names must be unique')
  return columns
}

export async function requireList(db: SqlExecutor, id: string): Promise<RecipientList> {
  const row = await db.get<ListRow>(`SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE id = ?`, [
    id,
  ])
  if (!row) throw notFound('Recipient list', id)
  return toList(row)
}

export class SqliteRecipients implements RecipientsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async lists(projectId: string): Promise<RecipientList[]> {
    const rows = await this.#db.all<ListRow>(
      `SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE project_id = ? ORDER BY created_at, id`,
      [projectId],
    )
    return rows.map(toList)
  }

  async getList(id: string): Promise<RecipientList | null> {
    const row = await this.#db.get<ListRow>(
      `SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE id = ?`,
      [id],
    )
    return row ? toList(row) : null
  }

  async createList(input: {
    projectId: string
    name: string
    columns: string[]
    rows?: RecipientValues[]
    fieldMap?: RecipientFieldMap
    source?: RecipientListSource | null
  }): Promise<RecipientList> {
    const name = requireName(input.name)
    const columns = requireColumns(input.columns)
    const fieldMap = requireFieldMap(input.fieldMap ?? {})
    const source = requireSource(input.source ?? null)
    const rows = this.#rowParams(input.rows ?? [])
    return this.#db.transaction(async (tx) => {
      await requireProject(tx, input.projectId)
      const now = this.#ctx.now()
      const id = this.#ctx.newId()
      await tx.run(
        'INSERT INTO recipient_lists (id, project_id, name, columns, field_map, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          input.projectId,
          name,
          JSON.stringify(columns),
          JSON.stringify(fieldMap),
          source && JSON.stringify(source),
          now,
          now,
        ],
      )
      await this.#insertRows(tx, id, rows, 0)
      await touchProject(tx, input.projectId, now)
      return requireList(tx, id)
    })
  }

  async updateList(
    id: string,
    patch: {
      name?: string
      columns?: string[]
      fieldMap?: RecipientFieldMap
      source?: RecipientListSource | null
    },
  ): Promise<RecipientList> {
    const name = patch.name === undefined ? null : requireName(patch.name)
    const columns =
      patch.columns === undefined ? null : JSON.stringify(requireColumns(patch.columns))
    const fieldMap =
      patch.fieldMap === undefined ? null : JSON.stringify(requireFieldMap(patch.fieldMap))
    const setSource = patch.source !== undefined
    const source = setSource ? requireSource(patch.source) : null
    return this.#db.transaction(async (tx) => {
      await requireList(tx, id)
      await tx.run(
        `UPDATE recipient_lists SET name = coalesce(?, name), columns = coalesce(?, columns),
           field_map = coalesce(?, field_map), source = iif(?, ?, source), updated_at = ?
         WHERE id = ?`,
        [
          name,
          columns,
          fieldMap,
          setSource ? 1 : 0,
          source && JSON.stringify(source),
          this.#ctx.now(),
          id,
        ],
      )
      return requireList(tx, id)
    })
  }

  async deleteList(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      const hashes = await photoHashes(tx, 'list_id = ?', [id])
      await tx.run('DELETE FROM recipient_lists WHERE id = ?', [id])
      await collectUnusedBlobs(tx, hashes)
    })
  }

  async rows(listId: string, page?: Page): Promise<RecipientRow[]> {
    const { sql, params } = pageClause(page)
    const rows = await this.#db.all<RowRow>(
      `SELECT * FROM recipient_rows WHERE list_id = ? ORDER BY position, id ${sql}`,
      [listId, ...params],
    )
    return rows.map(toRow)
  }

  async replaceRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const values = this.#rowParams(rows)
    return this.#db.transaction(async (tx) => {
      await requireList(tx, listId)
      await tx.run('DELETE FROM recipient_rows WHERE list_id = ?', [listId])
      await this.#insertRows(tx, listId, values, 0)
      await this.#touch(tx, listId)
      return requireList(tx, listId)
    })
  }

  async appendRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const values = this.#rowParams(rows)
    return this.#db.transaction(async (tx) => {
      await requireList(tx, listId)
      const next = await tx.get<{ next: number }>(
        'SELECT coalesce(max(position), -1) + 1 AS next FROM recipient_rows WHERE list_id = ?',
        [listId],
      )
      await this.#insertRows(tx, listId, values, next?.next ?? 0)
      await this.#touch(tx, listId)
      return requireList(tx, listId)
    })
  }

  async updateRow(rowId: string, values: RecipientValues): Promise<RecipientRow> {
    const json = toJson(requireStringMap(values))
    return this.#db.transaction(async (tx) => {
      const row = await tx.get<RowRow>('SELECT * FROM recipient_rows WHERE id = ?', [rowId])
      if (!row) throw notFound('Recipient row', rowId)
      await tx.run('UPDATE recipient_rows SET "values" = ? WHERE id = ?', [json, rowId])
      await this.#touch(tx, row.list_id)
      return { ...toRow(row), values: fromJson<RecipientValues>(json) }
    })
  }

  async deleteRows(rowIds: string[]): Promise<void> {
    await this.#db.transaction(async (tx) => {
      const listIds = new Set<string>()
      for (const ids of chunks(rowIds)) {
        const rows = await tx.all<{ list_id: string }>(
          `SELECT DISTINCT list_id FROM recipient_rows WHERE id IN (${placeholders(ids.length)})`,
          ids,
        )
        for (const row of rows) listIds.add(row.list_id)
        await tx.run(`DELETE FROM recipient_rows WHERE id IN (${placeholders(ids.length)})`, ids)
      }
      for (const listId of listIds) await this.#touch(tx, listId)
    })
  }

  async photos(listId: string): Promise<RecipientPhoto[]> {
    const rows = await this.#db.all<PhotoRow>(
      `SELECT ${PHOTO_COLUMNS} FROM recipient_photos WHERE list_id = ? ORDER BY file_key`,
      [listId],
    )
    return rows.map(toPhoto)
  }

  async putPhotos(listId: string, photos: RecipientPhotoInput[]): Promise<RecipientPhoto[]> {
    if (!Array.isArray(photos)) throw invalid('Photos must be a list')
    const inputs = photos.map(requirePhoto)
    const latest = new Map<string, PhotoParams>()
    for (const photo of inputs) latest.set(photo.key, photo)
    const hashes = new Map<string, string>()
    for (const [key, photo] of latest) hashes.set(key, await sha256Hex(photo.bytes))

    return this.#db.transaction(async (tx) => {
      await requireList(tx, listId)
      if (!latest.size) return []
      const keys = [...latest.keys()]
      const replaced: string[] = []
      for (const part of chunks(keys)) {
        replaced.push(
          ...(await photoHashes(tx, `list_id = ? AND file_key IN (${placeholders(part.length)})`, [
            listId,
            ...part,
          ])),
        )
      }
      const now = this.#ctx.now()
      for (const [key, photo] of latest) {
        const sha256 = hashes.get(key)!
        await tx.run('INSERT OR IGNORE INTO asset_blobs (sha256, size, data) VALUES (?, ?, ?)', [
          sha256,
          photo.bytes.byteLength,
          photo.bytes,
        ])
        await tx.run(
          `INSERT INTO recipient_photos (${PHOTO_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (list_id, file_key) DO UPDATE SET file_name = excluded.file_name,
             mime = excluded.mime, size = excluded.size, width = excluded.width,
             height = excluded.height, sha256 = excluded.sha256, created_at = excluded.created_at`,
          [
            this.#ctx.newId(),
            listId,
            key,
            photo.fileName,
            photo.mime,
            photo.bytes.byteLength,
            photo.width,
            photo.height,
            sha256,
            now,
          ],
        )
      }
      await collectUnusedBlobs(tx, replaced)
      await this.#touch(tx, listId)
      const stored = await this.#photosByKeys(tx, listId, keys)
      return inputs.map((photo) => stored.get(photo.key)!)
    })
  }

  async photoBytes(photoId: string): Promise<Uint8Array> {
    const row = await this.#db.get<{ data: Uint8Array }>(
      'SELECT asset_blobs.data FROM recipient_photos JOIN asset_blobs USING (sha256) WHERE recipient_photos.id = ?',
      [photoId],
    )
    if (!row) throw notFound('Recipient photo', photoId)
    return row.data
  }

  async deletePhotos(photoIds: string[]): Promise<void> {
    if (!Array.isArray(photoIds)) throw invalid('Photo IDs must be a list')
    await this.#db.transaction(async (tx) => {
      const listIds = new Set<string>()
      const hashes: string[] = []
      for (const ids of chunks(photoIds)) {
        const rows = await tx.all<{ list_id: string; sha256: string }>(
          `SELECT list_id, sha256 FROM recipient_photos WHERE id IN (${placeholders(ids.length)})`,
          ids,
        )
        for (const row of rows) {
          listIds.add(row.list_id)
          hashes.push(row.sha256)
        }
        await tx.run(`DELETE FROM recipient_photos WHERE id IN (${placeholders(ids.length)})`, ids)
      }
      await collectUnusedBlobs(tx, hashes)
      for (const listId of listIds) await this.#touch(tx, listId)
    })
  }

  async photosByKeys(listId: string, keys: string[]): Promise<(RecipientPhoto | null)[]> {
    if (!Array.isArray(keys) || keys.some((key) => typeof key !== 'string')) {
      throw invalid('Keys must be a list of text')
    }
    const normalised = keys.map(photoFileKey)
    const found = await this.#photosByKeys(this.#db, listId, normalised)
    return normalised.map((key) => found.get(key) ?? null)
  }

  async #photosByKeys(
    db: SqlExecutor,
    listId: string,
    keys: readonly string[],
  ): Promise<Map<string, RecipientPhoto>> {
    const out = new Map<string, RecipientPhoto>()
    for (const part of chunks([...new Set(keys)].filter(Boolean))) {
      const rows = await db.all<PhotoRow>(
        `SELECT ${PHOTO_COLUMNS} FROM recipient_photos
         WHERE list_id = ? AND file_key IN (${placeholders(part.length)})`,
        [listId, ...part],
      )
      for (const row of rows) out.set(row.file_key, toPhoto(row))
    }
    return out
  }

  #rowParams(rows: readonly RecipientValues[]): string[] {
    if (!Array.isArray(rows)) throw invalid('Rows must be a list')
    return rows.map((row) => toJson(requireStringMap(row, 'Row values')))
  }

  async #insertRows(tx: SqlExecutor, listId: string, rows: string[], start: number): Promise<void> {
    const params: SqlParams[] = rows.map((values, index) => [
      this.#ctx.newId(),
      listId,
      start + index,
      values,
    ])
    await tx.runMany(
      'INSERT INTO recipient_rows (id, list_id, position, "values") VALUES (?, ?, ?, ?)',
      params,
    )
  }

  async #touch(tx: SqlExecutor, listId: string): Promise<void> {
    await tx.run('UPDATE recipient_lists SET updated_at = ?, purged_at = NULL WHERE id = ?', [
      this.#ctx.now(),
      listId,
    ])
  }
}
