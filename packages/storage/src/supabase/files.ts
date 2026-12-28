import { StorageError, invalid } from '../errors.ts'
import { sha256Hex } from '../hash.ts'
import { FILES_BUCKET, type TeamClient } from './client.ts'
import { toStorageError, unwrap, unwrapNullable } from './errors.ts'
import { chunk } from './paging.ts'

/** Most leftovers `orphan_files()` returns per call. */
const ORPHAN_PAGE = 1000
const MAX_ORPHAN_PAGES = 10

const isStorageLimit = (error: unknown): boolean =>
  error instanceof StorageError && error.reason === 'storage_limit'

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
      // Objects left behind count too, so a full team removes those and tries once more.
      created = await this.#declare(sha256, bytes.byteLength, mime).catch(async (error) => {
        if (!isStorageLimit(error) || (await this.removeOrphans().catch(() => 0)) === 0) {
          throw error
        }
        return this.#declare(sha256, bytes.byteLength, mime)
      })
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

  /**
   * Removes objects that have no file row: left when removing them failed or was skipped. They
   * count towards the storage limit until they go. Returns how many were removed.
   */
  async removeOrphans(): Promise<number> {
    let removed = 0
    // Bounded: objects the policy keeps would come back on every page.
    for (let page = 0; page < MAX_ORPHAN_PAGES; page++) {
      const orphans = unwrap(
        await this.#client.rpc('orphan_files', { team_id: this.#teamId }),
      ) as string[]
      await this.removeObjects(orphans)
      removed += orphans.length
      if (orphans.length < ORPHAN_PAGE) break
    }
    return removed
  }

  async #declare(sha256: string, size: number, mime: string): Promise<boolean> {
    const inserted = unwrap(
      await this.#client
        .from('team_files')
        .upsert(
          { team_id: this.#teamId, sha256, size, mime },
          { onConflict: 'team_id,sha256', ignoreDuplicates: true },
        )
        .select('sha256'),
    )
    return inserted.length > 0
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
