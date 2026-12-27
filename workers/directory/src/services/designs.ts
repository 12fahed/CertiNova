import type { PublishedDesign } from '@certinova/directory-client'
import { computeDesignHash } from '@certinova/record'
import { ApiError, ErrorCode, conflict, notFound } from '../errors.ts'
import { isHex, toHex } from '../encoding.ts'
import { LIMITS } from '../limits.ts'
import { StorageError } from '../storage/object-store.ts'
import type { DesignRow } from '../stores/types.ts'
import { toIso } from '../time.ts'
import type { ServiceDeps, TeamCaller } from './context.ts'

export const SNAPSHOT_CONTENT_TYPE = 'application/octet-stream'

const designView = (row: DesignRow): PublishedDesign => ({
  hash: row.hash,
  size: row.size,
  createdAt: toIso(row.createdAt),
  createdBy: row.createdBy,
})

/** Objects are content-addressed, so teams that publish the same bytes share one object. */
const objectKey = (hash: string): string => `v1/${hash}`

export class DesignService {
  constructor(private readonly deps: ServiceDeps) {}

  /** Stores opaque snapshot bytes. Publishing the same bytes again returns the same entry. */
  async publish(
    caller: TeamCaller,
    bytes: Uint8Array,
  ): Promise<{ view: PublishedDesign; created: boolean }> {
    if (bytes.length === 0) throw new ApiError(400, ErrorCode.InvalidBody, 'snapshot is empty')
    if (bytes.length > LIMITS.designBytes) throw tooLarge()
    const hash = toHex(computeDesignHash(bytes))
    const { designs } = this.deps.stores

    const existing = await designs.get(caller.teamId, hash)
    if (existing) return { view: designView(existing), created: false }
    if ((await designs.countByTeam(caller.teamId)) >= LIMITS.designsPerTeam) throw full()

    const row: DesignRow = {
      teamId: caller.teamId,
      hash,
      objectKey: objectKey(hash),
      size: bytes.length,
      createdAt: this.deps.clock(),
      createdBy: caller.userId,
    }
    await this.storage(() => this.deps.objects.put(row.objectKey, bytes, SNAPSHOT_CONTENT_TYPE))
    const outcome = await designs.insert(row, LIMITS.designsPerTeam)
    if (outcome === 'limit') {
      await this.dropIfUnused(hash, row.objectKey)
      throw full()
    }
    if (outcome === 'exists') {
      return { view: designView((await designs.get(caller.teamId, hash)) ?? row), created: false }
    }
    this.deps.log.info('design_published', { size: row.size })
    return { view: designView(row), created: true }
  }

  async list(caller: TeamCaller): Promise<PublishedDesign[]> {
    return (await this.deps.stores.designs.listByTeam(caller.teamId)).map(designView)
  }

  async remove(caller: TeamCaller, hash: string): Promise<void> {
    const row = isHex(hash, 16) ? await this.deps.stores.designs.get(caller.teamId, hash) : null
    if (!row || !(await this.deps.stores.designs.delete(caller.teamId, hash))) {
      throw notFound(ErrorCode.DesignNotFound, 'no such design in this team')
    }
    await this.dropIfUnused(hash, row.objectKey)
  }

  /** Public read by hash. Null when no team publishes it. */
  async read(hash: string): Promise<Uint8Array | null> {
    if (!isHex(hash, 16)) return null
    const key = await this.deps.stores.designs.publishedObject(hash)
    if (!key) return null
    return this.storage(() => this.deps.objects.get(key))
  }

  private async dropIfUnused(hash: string, key: string): Promise<void> {
    if ((await this.deps.stores.designs.publishedObject(hash)) !== null) return
    await this.storage(() => this.deps.objects.delete(key))
  }

  private async storage<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run()
    } catch (error) {
      if (!(error instanceof StorageError)) throw error
      this.deps.log.error('storage_failed', { reason: error.message })
      throw new ApiError(502, ErrorCode.StorageUnavailable, 'design storage is unavailable')
    }
  }
}

export function tooLarge(): ApiError {
  return new ApiError(
    413,
    ErrorCode.DesignTooLarge,
    `a snapshot can be at most ${LIMITS.designBytes} bytes`,
  )
}

function full(): ApiError {
  return conflict(
    ErrorCode.DesignLimit,
    `a team can publish ${LIMITS.designsPerTeam} designs; delete one first`,
  )
}
