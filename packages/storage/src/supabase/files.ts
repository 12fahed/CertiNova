import { invalid } from '../errors.ts'
import { sha256Hex } from '../hash.ts'
import { FILES_BUCKET, type TeamClient } from './client.ts'
import { toStorageError, unwrap, unwrapNullable } from './errors.ts'
import { chunk } from './paging.ts'

/** Largest file the bucket and `team_files.size` accept. */
export const MAX_TEAM_FILE_BYTES = 50 * 1024 * 1024

export interface StoredFile {
  sha256: string
  size: number
  /** True when this call created the file row: a failed operation should release it. */
  created: boolean
}

/**
 * Team files, one per SHA-256: a `team_files` row (counts towards the storage limit) and the
 * object `<team_id>/<sha256>` in Storage. Same bytes are stored once per team.
 */
export class TeamFiles {
  readonly #client: TeamClient
  readonly #teamId: string

  constructor(client: TeamClient, teamId: string) {
    this.#client = client
    this.#teamId = teamId
  }

  path(sha256: string): string {
    return `${this.#teamId}/${sha256}`
  }

  async put(bytes: Uint8Array, mime: string): Promise<StoredFile> {
    if (!bytes.byteLength) throw invalid('A file must not be empty')
    if (bytes.byteLength > MAX_TEAM_FILE_BYTES) throw invalid('The file is too large')
    const sha256 = await sha256Hex(bytes)
    const existing = unwrapNullable(
      await this.#client
        .from('team_files')
        .select('sha256')
        .eq('team_id', this.#teamId)
        .eq('sha256', sha256)
        .maybeSingle(),
    )
    let created = false
    if (!existing) {
      // The row first: it reserves the bytes and fails with CN002 when the team is full.
      const inserted = unwrap(
        await this.#client
          .from('team_files')
          .upsert(
            { team_id: this.#teamId, sha256, size: bytes.byteLength, mime },
            { onConflict: 'team_id,sha256', ignoreDuplicates: true },
          )
          .select('sha256'),
      )
      created = inserted.length > 0
    } else if (await this.#exists(sha256)) {
      return { sha256, size: bytes.byteLength, created }
    }
    try {
      await this.#upload(sha256, bytes, mime)
    } catch (error) {
      if (created) await this.release([sha256]).catch(() => undefined)
      throw error
    }
    return { sha256, size: bytes.byteLength, created }
  }

  async read(sha256: string, what = 'File'): Promise<Uint8Array> {
    const { data, error } = await this.#client.storage
      .from(FILES_BUCKET)
      .download(this.path(sha256))
    if (error) throw toStorageError(error, what)
    return new Uint8Array(await data.arrayBuffer())
  }

  /** Removes the objects of file rows already deleted. Best effort: leftovers only cost space. */
  async removeObjects(hashes: readonly string[]): Promise<void> {
    for (const part of chunk([...new Set(hashes)], 500)) {
      const { error } = await this.#client.storage
        .from(FILES_BUCKET)
        .remove(part.map((sha) => this.path(sha)))
      if (error) throw toStorageError(error)
    }
  }

  /** Deletes the file rows nothing uses any more, then their objects. */
  async release(hashes: readonly string[]): Promise<string[]> {
    if (!hashes.length) return []
    const released = unwrap(
      await this.#client.rpc('release_files', { team_id: this.#teamId, hashes: [...hashes] }),
    ) as string[]
    await this.removeObjects(released)
    return released
  }

  async #exists(sha256: string): Promise<boolean> {
    const { data, error } = await this.#client.storage.from(FILES_BUCKET).exists(this.path(sha256))
    if (error) return false
    return data
  }

  async #upload(sha256: string, bytes: Uint8Array, mime: string): Promise<void> {
    const { error } = await this.#client.storage
      .from(FILES_BUCKET)
      .upload(this.path(sha256), new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), {
        contentType: mime,
        upsert: false,
      })
    if (!error) return
    // Someone uploaded the same bytes first.
    const mapped = toStorageError(error)
    if (mapped.code === 'conflict' || /already exists|duplicate/i.test(error.message)) return
    throw mapped
  }
}
