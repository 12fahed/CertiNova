import type { KeysRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { PublicKey } from '../types.ts'
import { requireName, type Context } from './context.ts'
import { requireWorkspace } from './workspaces.ts'

const MAX_PUBLIC_KEY_BYTES = 1024

interface KeyRow {
  id: string
  workspace_id: string
  label: string
  algorithm: string
  public_key: Uint8Array
  created_at: number
}

function toKey(row: KeyRow): PublicKey {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    label: row.label,
    algorithm: row.algorithm,
    publicKey: row.public_key,
    createdAt: row.created_at,
  }
}

async function requireKey(db: SqlExecutor, id: string): Promise<PublicKey> {
  const row = await db.get<KeyRow>('SELECT * FROM keys WHERE id = ?', [id])
  if (!row) throw notFound('Key', id)
  return toKey(row)
}

export class SqliteKeys implements KeysRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(workspaceId: string): Promise<PublicKey[]> {
    const rows = await this.#db.all<KeyRow>(
      'SELECT * FROM keys WHERE workspace_id = ? ORDER BY created_at, id',
      [workspaceId],
    )
    return rows.map(toKey)
  }

  async get(id: string): Promise<PublicKey | null> {
    const row = await this.#db.get<KeyRow>('SELECT * FROM keys WHERE id = ?', [id])
    return row ? toKey(row) : null
  }

  async create(input: {
    workspaceId: string
    label: string
    publicKey: Uint8Array
    algorithm?: string
  }): Promise<PublicKey> {
    const label = requireName(input.label, 'Label')
    const algorithm = requireName(input.algorithm ?? 'ed25519', 'Algorithm')
    const key = input.publicKey
    if (!(key instanceof Uint8Array) || !key.byteLength || key.byteLength > MAX_PUBLIC_KEY_BYTES) {
      throw invalid('Public key must be a non-empty Uint8Array')
    }
    return this.#db.transaction(async (tx) => {
      await requireWorkspace(tx, input.workspaceId)
      const id = this.#ctx.newId()
      await tx.run(
        'INSERT INTO keys (id, workspace_id, label, algorithm, public_key, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, input.workspaceId, label, algorithm, key, this.#ctx.now()],
      )
      return requireKey(tx, id)
    })
  }

  async rename(id: string, label: string): Promise<PublicKey> {
    const { changes } = await this.#db.run('UPDATE keys SET label = ? WHERE id = ?', [
      requireName(label, 'Label'),
      id,
    ])
    if (!changes) throw notFound('Key', id)
    return requireKey(this.#db, id)
  }

  async delete(id: string): Promise<void> {
    await this.#db.run('DELETE FROM keys WHERE id = ?', [id])
  }
}
