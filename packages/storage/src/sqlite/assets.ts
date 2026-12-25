import type { AssetsRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import { sha256Hex } from '../hash.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Asset, AssetKind } from '../types.ts'
import { requireName, type Context } from './context.ts'
import { collectUnusedBlobs, requireWorkspace } from './workspaces.ts'

export const MAX_ASSET_BYTES = 50 * 1024 * 1024
export const ASSET_KINDS: readonly AssetKind[] = ['template', 'image', 'font']

interface AssetRow {
  id: string
  workspace_id: string
  kind: AssetKind
  name: string
  mime: string
  size: number
  sha256: string
  created_at: number
  updated_at: number
}

function toAsset(row: AssetRow): Asset {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    kind: row.kind,
    name: row.name,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function requireAsset(db: SqlExecutor, id: string): Promise<Asset> {
  const row = await db.get<AssetRow>('SELECT * FROM assets WHERE id = ?', [id])
  if (!row) throw notFound('Asset', id)
  return toAsset(row)
}

export function requireMime(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w.+-]+\/[\w.+-]+$/.test(value) || value.length > 100) {
    throw invalid('Asset type is not a valid MIME type')
  }
  return value.toLowerCase()
}

export class SqliteAssets implements AssetsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(workspaceId: string, filter: { kind?: AssetKind } = {}): Promise<Asset[]> {
    const rows = filter.kind
      ? await this.#db.all<AssetRow>(
          'SELECT * FROM assets WHERE workspace_id = ? AND kind = ? ORDER BY created_at, id',
          [workspaceId, filter.kind],
        )
      : await this.#db.all<AssetRow>(
          'SELECT * FROM assets WHERE workspace_id = ? ORDER BY created_at, id',
          [workspaceId],
        )
    return rows.map(toAsset)
  }

  async get(id: string): Promise<Asset | null> {
    const row = await this.#db.get<AssetRow>('SELECT * FROM assets WHERE id = ?', [id])
    return row ? toAsset(row) : null
  }

  async create(input: {
    workspaceId: string
    kind: AssetKind
    name: string
    mime: string
    bytes: Uint8Array
  }): Promise<Asset> {
    if (!ASSET_KINDS.includes(input.kind)) throw invalid('Unknown asset kind')
    if (!(input.bytes instanceof Uint8Array)) throw invalid('Asset bytes must be a Uint8Array')
    if (input.bytes.byteLength > MAX_ASSET_BYTES) throw invalid('Asset is too large')
    const name = requireName(input.name)
    const mime = requireMime(input.mime)
    const sha256 = await sha256Hex(input.bytes)
    return this.#db.transaction(async (tx) => {
      await requireWorkspace(tx, input.workspaceId)
      await tx.run('INSERT OR IGNORE INTO asset_blobs (sha256, size, data) VALUES (?, ?, ?)', [
        sha256,
        input.bytes.byteLength,
        input.bytes,
      ])
      const now = this.#ctx.now()
      const id = this.#ctx.newId()
      await tx.run(
        'INSERT INTO assets (id, workspace_id, kind, name, mime, size, sha256, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, input.workspaceId, input.kind, name, mime, input.bytes.byteLength, sha256, now, now],
      )
      return requireAsset(tx, id)
    })
  }

  async bytes(id: string): Promise<Uint8Array> {
    const row = await this.#db.get<{ data: Uint8Array }>(
      'SELECT asset_blobs.data FROM assets JOIN asset_blobs USING (sha256) WHERE assets.id = ?',
      [id],
    )
    if (!row) throw notFound('Asset', id)
    return row.data
  }

  async rename(id: string, name: string): Promise<Asset> {
    const { changes } = await this.#db.run(
      'UPDATE assets SET name = ?, updated_at = ? WHERE id = ?',
      [requireName(name), this.#ctx.now(), id],
    )
    if (!changes) throw notFound('Asset', id)
    return requireAsset(this.#db, id)
  }

  async delete(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx.run('DELETE FROM assets WHERE id = ?', [id])
      await collectUnusedBlobs(tx)
    })
  }
}
