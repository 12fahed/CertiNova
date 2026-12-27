import type { DesignVersionsRepository, DesignsRepository } from '../data-source.ts'
import { StorageError, notFound } from '../errors.ts'
import { requireName, toJson } from '../sqlite/context.ts'
import type { Design, DesignDocument, DesignVersion, DesignVersionSummary } from '../types.ts'
import type { Json } from './database.types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { toDesign, toVersion, toVersionSummary } from './mappers.ts'
import type { TeamScope } from './scope.ts'

const SUMMARY = 'id, design_id, number, reason, label, created_at'

function document(value: DesignDocument): NonNullable<Json> {
  // Checks that it is JSON, as the device does.
  toJson(value, 'Design document')
  return value as NonNullable<Json>
}

export class TeamDesigns implements DesignsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(projectId: string): Promise<Design[]> {
    const rows = unwrap(
      await this.#scope.client
        .from('designs')
        .select()
        .eq('project_id', projectId)
        .eq('team_id', this.#scope.teamId)
        .order('created_at')
        .order('id'),
    )
    return rows.map(toDesign)
  }

  async get(id: string): Promise<Design | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('designs')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toDesign(row) : null
  }

  async create(input: {
    projectId: string
    name: string
    document: DesignDocument
  }): Promise<Design> {
    const row = unwrap(
      await this.#scope.client
        .from('designs')
        .insert({
          id: this.#scope.newId(),
          team_id: this.#scope.teamId,
          project_id: input.projectId,
          name: requireName(input.name),
          document: document(input.document),
        })
        .select()
        .single(),
      'Project',
    )
    return toDesign(row)
  }

  /** A document change fails with `locked` while another member holds the design lock. */
  async update(id: string, patch: { name?: string; document?: DesignDocument }): Promise<Design> {
    const changes: { name?: string; document?: NonNullable<Json> } = {}
    if (patch.name !== undefined) changes.name = requireName(patch.name)
    if (patch.document !== undefined) changes.document = document(patch.document)
    const query = this.#scope.client.from('designs')
    const rows = unwrap(
      Object.keys(changes).length
        ? await query.update(changes).eq('id', id).eq('team_id', this.#scope.teamId).select()
        : await query.select().eq('id', id).eq('team_id', this.#scope.teamId),
    )
    if (!rows[0]) throw await this.#scope.missing('designs', id, 'Design')
    return toDesign(rows[0])
  }

  async delete(id: string): Promise<void> {
    unwrapNullable(
      await this.#scope.client
        .from('designs')
        .delete()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId),
    )
  }
}

export class TeamDesignVersions implements DesignVersionsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(designId: string): Promise<DesignVersionSummary[]> {
    const rows = unwrap(
      await this.#scope.client
        .from('design_versions')
        .select(SUMMARY)
        .eq('design_id', designId)
        .eq('team_id', this.#scope.teamId)
        .order('number', { ascending: false }),
    )
    const pinned = await this.#pinned(rows.map((row) => row.id))
    return rows.map((row) => toVersionSummary(row, pinned.has(row.id)))
  }

  async get(id: string): Promise<DesignVersion | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('design_versions')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    if (!row) return null
    return toVersion(row, (await this.#pinned([id])).has(id))
  }

  async save(
    designId: string,
    input: { label?: string | null } = {},
  ): Promise<DesignVersionSummary> {
    const label = input.label == null ? undefined : requireName(input.label, 'Label')
    const row = unwrap(
      await this.#scope.client.rpc('save_design_version', {
        design_id: designId,
        ...(label === undefined ? {} : { label }),
      }),
      'Design',
    )
    return toVersionSummary(row, false)
  }

  async restore(versionId: string): Promise<Design> {
    const row = unwrap(
      await this.#scope.client.rpc('restore_design_version', { version_id: versionId }),
      'Design version',
    )
    if (!row.id) throw notFound('Design version', versionId)
    return toDesign(row)
  }

  async rename(versionId: string, label: string | null): Promise<DesignVersionSummary> {
    const value = label === null ? null : requireName(label, 'Label')
    const rows = unwrap(
      await this.#scope.client
        .from('design_versions')
        .update({ label: value })
        .eq('id', versionId)
        .eq('team_id', this.#scope.teamId)
        .select(SUMMARY),
    )
    if (!rows[0]) throw await this.#scope.missing('design_versions', versionId, 'Design version')
    return toVersionSummary(rows[0], (await this.#pinned([versionId])).has(versionId))
  }

  /** Fails with `conflict` (`version_pinned`) when a batch uses the version. */
  async delete(versionId: string): Promise<void> {
    if ((await this.#pinned([versionId])).has(versionId)) {
      throw new StorageError('conflict', 'A batch uses this version, so it cannot be deleted', {
        reason: 'version_pinned',
      })
    }
    unwrapNullable(
      await this.#scope.client
        .from('design_versions')
        .delete()
        .eq('id', versionId)
        .eq('team_id', this.#scope.teamId),
    )
  }

  async #pinned(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set()
    const rows = unwrap(
      await this.#scope.client
        .from('batches')
        .select('design_version_id')
        .eq('team_id', this.#scope.teamId)
        .in('design_version_id', ids),
    )
    return new Set(rows.map((row) => row.design_version_id).filter((id) => id !== null))
  }
}
