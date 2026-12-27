import type { AssetsRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import { ASSET_KINDS, MAX_ASSET_BYTES, requireMime } from '../sqlite/assets.ts'
import { requireName } from '../sqlite/context.ts'
import type { Asset, AssetKind } from '../types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { toAsset } from './mappers.ts'
import type { TeamScope } from './scope.ts'

export class TeamAssets implements AssetsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(workspaceId: string, filter: { kind?: AssetKind } = {}): Promise<Asset[]> {
    this.#scope.requireWorkspace(workspaceId)
    let query = this.#scope.client.from('assets').select().eq('team_id', this.#scope.teamId)
    if (filter.kind) query = query.eq('kind', filter.kind)
    return unwrap(await query.order('created_at').order('id')).map(toAsset)
  }

  async get(id: string): Promise<Asset | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('assets')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toAsset(row) : null
  }

  /** Same bytes are stored once per team (by SHA-256). Fails with `limit` when storage is full. */
  async create(input: {
    workspaceId: string
    kind: AssetKind
    name: string
    mime: string
    bytes: Uint8Array
  }): Promise<Asset> {
    this.#scope.requireWorkspace(input.workspaceId)
    if (!ASSET_KINDS.includes(input.kind)) throw invalid('Unknown asset kind')
    if (!(input.bytes instanceof Uint8Array)) throw invalid('Asset bytes must be a Uint8Array')
    if (input.bytes.byteLength > MAX_ASSET_BYTES) throw invalid('Asset is too large')
    const name = requireName(input.name)
    const mime = requireMime(input.mime)
    const file = await this.#scope.files.put(input.bytes, mime)
    try {
      const row = unwrap(
        await this.#scope.client
          .from('assets')
          .insert({
            id: this.#scope.newId(),
            team_id: this.#scope.teamId,
            kind: input.kind,
            name,
            mime,
            size: file.size,
            sha256: file.sha256,
          })
          .select()
          .single(),
      )
      return toAsset(row)
    } catch (error) {
      if (file.created) await this.#scope.files.release([file.sha256]).catch(() => undefined)
      throw error
    }
  }

  async bytes(id: string): Promise<Uint8Array> {
    const asset = await this.get(id)
    if (!asset) throw notFound('Asset', id)
    return this.#scope.files.read(asset.sha256, 'Asset')
  }

  async rename(id: string, name: string): Promise<Asset> {
    const rows = unwrap(
      await this.#scope.client
        .from('assets')
        .update({ name: requireName(name) })
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .select(),
    )
    if (!rows[0]) throw await this.#scope.missing('assets', id, 'Asset')
    return toAsset(rows[0])
  }

  async delete(id: string): Promise<void> {
    const released = unwrap(await this.#scope.client.rpc('delete_asset', { asset_id: id }))
    await this.#scope.files.removeObjects(released as string[])
  }
}
