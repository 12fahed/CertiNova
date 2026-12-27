import type { RecipientsRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import { requireName, requireStringMap } from '../sqlite/context.ts'
import {
  photoFileKey,
  requireColumns,
  requireFieldMap,
  requirePhoto,
  requireSource,
  type PhotoParams,
} from '../sqlite/recipients.ts'
import type {
  Page,
  RecipientFieldMap,
  RecipientList,
  RecipientListSource,
  RecipientPhoto,
  RecipientPhotoInput,
  RecipientRow,
  RecipientValues,
} from '../types.ts'
import type { Json, Tables } from './database.types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import type { StoredFile } from './files.ts'
import { toList, toPhoto, toRecipientRow } from './mappers.ts'
import { chunk, readPages } from './paging.ts'
import type { TeamScope } from './scope.ts'

function rowsJson(rows: readonly RecipientValues[]): Json {
  if (!Array.isArray(rows)) throw invalid('Rows must be a list')
  return rows.map((row) => ({ ...requireStringMap(row, 'Row values') }))
}

export class TeamRecipients implements RecipientsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async lists(projectId: string): Promise<RecipientList[]> {
    const rows = unwrap(
      await this.#scope.client
        .from('recipient_lists')
        .select()
        .eq('project_id', projectId)
        .eq('team_id', this.#scope.teamId)
        .order('created_at')
        .order('id'),
    )
    return rows.map(toList)
  }

  async getList(id: string): Promise<RecipientList | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('recipient_lists')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toList(row) : null
  }

  /** One request and one transaction, rows included. Fails with `limit` past 50,000 team rows. */
  async createList(input: {
    projectId: string
    name: string
    columns: string[]
    rows?: RecipientValues[]
    fieldMap?: RecipientFieldMap
    source?: RecipientListSource | null
  }): Promise<RecipientList> {
    const source = requireSource(input.source ?? null)
    const row = unwrap(
      await this.#scope.client.rpc('create_recipient_list', {
        id: this.#scope.newId(),
        project_id: input.projectId,
        name: requireName(input.name),
        columns: requireColumns(input.columns),
        field_map: requireFieldMap(input.fieldMap ?? {}),
        ...(source ? { source: { ...source } } : {}),
        rows: rowsJson(input.rows ?? []),
      }),
      'Project',
    )
    return toList(row)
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
    const changes: Partial<Tables<'recipient_lists'>> = { purged_at: null }
    if (patch.name !== undefined) changes.name = requireName(patch.name)
    if (patch.columns !== undefined) changes.columns = requireColumns(patch.columns)
    if (patch.fieldMap !== undefined) changes.field_map = requireFieldMap(patch.fieldMap)
    if (patch.source !== undefined) {
      const source = requireSource(patch.source)
      changes.source = source && { ...source }
    }
    const rows = unwrap(
      await this.#scope.client
        .from('recipient_lists')
        .update(changes)
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .select(),
    )
    if (!rows[0]) throw await this.#scope.missing('recipient_lists', id, 'Recipient list')
    return toList(rows[0])
  }

  async deleteList(id: string): Promise<void> {
    const released = unwrap(await this.#scope.client.rpc('delete_recipient_list', { list_id: id }))
    await this.#scope.files.removeObjects(released as string[])
  }

  async rows(listId: string, page?: Page): Promise<RecipientRow[]> {
    const rows = await readPages(
      (from, to) =>
        this.#scope.client
          .from('recipient_rows')
          .select()
          .eq('list_id', listId)
          .eq('team_id', this.#scope.teamId)
          .order('position')
          .order('id')
          .range(from, to),
      page,
    )
    return rows.map(toRecipientRow)
  }

  /** One request and one transaction. */
  async replaceRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const row = unwrap(
      await this.#scope.client.rpc('replace_recipient_rows', {
        list_id: listId,
        rows: rowsJson(rows),
      }),
      'Recipient list',
    )
    return toList(row)
  }

  async appendRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const row = unwrap(
      await this.#scope.client.rpc('append_recipient_rows', {
        list_id: listId,
        rows: rowsJson(rows),
      }),
      'Recipient list',
    )
    return toList(row)
  }

  async updateRow(rowId: string, values: RecipientValues): Promise<RecipientRow> {
    const row = unwrap(
      await this.#scope.client.rpc('update_recipient_row', {
        row_id: rowId,
        values: { ...requireStringMap(values) },
      }),
      'Recipient row',
    )
    if (!row.id) throw notFound('Recipient row', rowId)
    return toRecipientRow(row)
  }

  async deleteRows(rowIds: string[]): Promise<void> {
    if (!Array.isArray(rowIds)) throw invalid('Row IDs must be a list')
    if (!rowIds.length) return
    unwrap(await this.#scope.client.rpc('delete_recipient_rows', { row_ids: rowIds }))
  }

  async photos(listId: string): Promise<RecipientPhoto[]> {
    const rows = await readPages((from, to) =>
      this.#scope.client
        .from('recipient_photos')
        .select()
        .eq('list_id', listId)
        .eq('team_id', this.#scope.teamId)
        .order('file_key')
        .range(from, to),
    )
    return rows.map(toPhoto)
  }

  /**
   * Uploads the files (deduplicated per team), then adds or replaces the photos in one
   * transaction. Files a replaced photo no longer needs are freed.
   */
  async putPhotos(listId: string, photos: RecipientPhotoInput[]): Promise<RecipientPhoto[]> {
    if (!Array.isArray(photos)) throw invalid('Photos must be a list')
    const inputs = photos.map(requirePhoto)
    if (!(await this.getList(listId))) throw notFound('Recipient list', listId)
    if (!inputs.length) return []
    const latest = new Map<string, PhotoParams>()
    for (const photo of inputs) latest.set(photo.key, photo)

    const stored = new Map<string, StoredFile>()
    try {
      for (const [key, photo] of latest) {
        stored.set(key, await this.#scope.files.put(photo.bytes, photo.mime))
      }
      const result = unwrap(
        await this.#scope.client.rpc('put_recipient_photos', {
          list_id: listId,
          photos: [...latest].map(([key, photo]) => ({
            fileKey: key,
            fileName: photo.fileName,
            mime: photo.mime,
            size: photo.bytes.byteLength,
            width: photo.width,
            height: photo.height,
            sha256: stored.get(key)!.sha256,
          })),
        }),
        'Recipient list',
      ) as { photos: Tables<'recipient_photos'>[]; released: string[] }
      await this.#scope.files.removeObjects(result.released).catch(() => undefined)
      const byKey = new Map(result.photos.map((row) => [row.file_key, toPhoto(row)]))
      return inputs.map((photo) => byKey.get(photo.key)!)
    } catch (error) {
      const created = [...stored.values()].filter((file) => file.created)
      await this.#scope.files.release(created.map((file) => file.sha256)).catch(() => undefined)
      throw error
    }
  }

  async photoBytes(photoId: string): Promise<Uint8Array> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('recipient_photos')
        .select('sha256')
        .eq('id', photoId)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    if (!row) throw notFound('Recipient photo', photoId)
    return this.#scope.files.read(row.sha256, 'Recipient photo')
  }

  async deletePhotos(photoIds: string[]): Promise<void> {
    if (!Array.isArray(photoIds)) throw invalid('Photo IDs must be a list')
    if (!photoIds.length) return
    const released = unwrap(
      await this.#scope.client.rpc('delete_recipient_photos', { photo_ids: photoIds }),
    )
    await this.#scope.files.removeObjects(released as string[])
  }

  async photosByKeys(listId: string, keys: string[]): Promise<(RecipientPhoto | null)[]> {
    if (!Array.isArray(keys) || keys.some((key) => typeof key !== 'string')) {
      throw invalid('Keys must be a list of text')
    }
    const normalised = keys.map(photoFileKey)
    const found = new Map<string, RecipientPhoto>()
    for (const part of chunk([...new Set(normalised)].filter(Boolean), 50)) {
      const rows = unwrap(
        await this.#scope.client
          .from('recipient_photos')
          .select()
          .eq('list_id', listId)
          .eq('team_id', this.#scope.teamId)
          .in('file_key', part),
      )
      for (const row of rows) found.set(row.file_key, toPhoto(row))
    }
    return normalised.map((key) => found.get(key) ?? null)
  }
}
