import { dumpDatabase, emptyStats, type DumpOptions } from '../backup/dump.ts'
import { encryptBackup } from '../backup/format.ts'
import { backupKey, backupPrefix, expiredBackups } from '../backup/retention.ts'
import type { Logger } from '../log.ts'
import type { ObjectStore } from '../storage/object-store.ts'
import type { Clock } from '../time.ts'

export interface BackupSource {
  /** Path segment in the bucket, e.g. `directory`. */
  readonly name: string
  readonly db: D1Database
}

export interface BackupDeps {
  /** The backups bucket. */
  readonly objects: ObjectStore
  /** The operator's raw X25519 public key. The Worker never has the private key. */
  readonly publicKey: Uint8Array
  readonly sources: readonly BackupSource[]
  readonly clock: Clock
  readonly log: Logger
  readonly dump?: DumpOptions
  readonly chunkSize?: number
}

export interface BackupResult {
  readonly database: string
  readonly key: string
  readonly ok: boolean
  readonly bytes: number
  readonly rows: number
  readonly deleted: number
}

/** The nightly encrypted D1 backup (P12.7). One database failing does not stop the other. */
export class BackupService {
  constructor(private readonly deps: BackupDeps) {}

  async run(): Promise<BackupResult[]> {
    const results: BackupResult[] = []
    for (const source of this.deps.sources) results.push(await this.backup(source))
    return results
  }

  private async backup(source: BackupSource): Promise<BackupResult> {
    const { objects, log } = this.deps
    const now = this.deps.clock()
    const key = backupKey(source.name, now)
    const stats = emptyStats()
    let bytes: number
    try {
      const encrypted = encryptBackup(dumpDatabase(source.db, this.deps.dump, stats), {
        recipientPublicKey: this.deps.publicKey,
        database: source.name,
        created: now,
        ...(this.deps.chunkSize === undefined ? {} : { chunkSize: this.deps.chunkSize }),
      })
      bytes = await objects.upload(key, encrypted, 'application/octet-stream')
    } catch (error) {
      log.error('backup_failed', { database: source.name, name: (error as Error)?.name })
      return { database: source.name, key, ok: false, bytes: 0, rows: stats.rows, deleted: 0 }
    }
    log.info('backup_done', {
      database: source.name,
      key,
      bytes,
      tables: stats.tables,
      rows: stats.rows,
      queries: stats.queries,
    })

    // Retention runs only after a good upload, so a failing night never deletes old copies.
    let deleted = 0
    try {
      const prefix = backupPrefix(source.name)
      for (const old of expiredBackups(await objects.list(prefix), prefix)) {
        if (old === key) continue
        await objects.delete(old)
        deleted++
      }
    } catch (error) {
      log.warn('backup_retention_failed', { database: source.name, name: (error as Error)?.name })
    }
    return { database: source.name, key, ok: true, bytes, rows: stats.rows, deleted }
  }
}
