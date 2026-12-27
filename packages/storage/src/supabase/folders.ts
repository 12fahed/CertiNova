import type { FoldersRepository, ProjectsRepository } from '../data-source.ts'
import { notFound } from '../errors.ts'
import { requireName } from '../sqlite/context.ts'
import type { Folder, Project } from '../types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { toFolder, toProject } from './mappers.ts'
import type { TeamScope } from './scope.ts'

function byName(a: Folder, b: Folder): number {
  const x = a.name.toLowerCase()
  const y = b.name.toLowerCase()
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1
}

export class TeamFolders implements FoldersRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(workspaceId: string): Promise<Folder[]> {
    this.#scope.requireWorkspace(workspaceId)
    const rows = unwrap(
      await this.#scope.client.from('folders').select().eq('team_id', this.#scope.teamId),
    )
    // As on the device: by name, case-insensitive (ASCII), then ID.
    return rows.map(toFolder).sort(byName)
  }

  async get(id: string): Promise<Folder | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('folders')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toFolder(row) : null
  }

  async create(input: {
    workspaceId: string
    name: string
    parentId?: string | null
  }): Promise<Folder> {
    this.#scope.requireWorkspace(input.workspaceId)
    const row = unwrap(
      await this.#scope.client
        .from('folders')
        .insert({
          id: this.#scope.newId(),
          team_id: this.#scope.teamId,
          parent_id: input.parentId ?? null,
          name: requireName(input.name),
        })
        .select()
        .single(),
      'Folder',
    )
    return toFolder(row)
  }

  async update(id: string, patch: { name?: string; parentId?: string | null }): Promise<Folder> {
    const changes: { name?: string; parent_id?: string | null } = {}
    if (patch.name !== undefined) changes.name = requireName(patch.name)
    if (patch.parentId !== undefined) changes.parent_id = patch.parentId
    const query = this.#scope.client.from('folders')
    const rows = unwrap(
      Object.keys(changes).length
        ? await query.update(changes).eq('id', id).eq('team_id', this.#scope.teamId).select()
        : await query.select().eq('id', id).eq('team_id', this.#scope.teamId),
      'Folder',
    )
    if (!rows[0]) throw await this.#scope.missing('folders', id, 'Folder')
    return toFolder(rows[0])
  }

  /** Deletes the folder, its subfolders and their projects, and frees files nothing else uses. */
  async delete(id: string): Promise<void> {
    const released = unwrap(await this.#scope.client.rpc('delete_folder', { folder_id: id }))
    await this.#scope.files.removeObjects(released as string[])
  }
}

export class TeamProjects implements ProjectsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(workspaceId: string, filter: { folderId?: string | null } = {}): Promise<Project[]> {
    this.#scope.requireWorkspace(workspaceId)
    let query = this.#scope.client.from('projects').select().eq('team_id', this.#scope.teamId)
    if (filter.folderId === null) query = query.is('folder_id', null)
    else if (filter.folderId !== undefined) query = query.eq('folder_id', filter.folderId)
    const rows = unwrap(
      await query.order('updated_at', { ascending: false }).order('id', { ascending: false }),
    )
    return rows.map(toProject)
  }

  async get(id: string): Promise<Project | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('projects')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toProject(row) : null
  }

  async create(input: {
    workspaceId: string
    name: string
    folderId?: string | null
  }): Promise<Project> {
    this.#scope.requireWorkspace(input.workspaceId)
    const row = unwrap(
      await this.#scope.client
        .from('projects')
        .insert({
          id: this.#scope.newId(),
          team_id: this.#scope.teamId,
          folder_id: input.folderId ?? null,
          name: requireName(input.name),
        })
        .select()
        .single(),
      'Project',
    )
    return toProject(row)
  }

  async update(id: string, patch: { name?: string; folderId?: string | null }): Promise<Project> {
    const changes: { name?: string; folder_id?: string | null } = {}
    if (patch.name !== undefined) changes.name = requireName(patch.name)
    if (patch.folderId !== undefined) changes.folder_id = patch.folderId
    const query = this.#scope.client.from('projects')
    const rows = unwrap(
      Object.keys(changes).length
        ? await query.update(changes).eq('id', id).eq('team_id', this.#scope.teamId).select()
        : await query.select().eq('id', id).eq('team_id', this.#scope.teamId),
      'Project',
    )
    if (!rows[0]) throw await this.#scope.missing('projects', id, 'Project')
    return toProject(rows[0])
  }

  /** Fails with `conflict` (`project_has_batches`) while the project has batches. */
  async delete(id: string): Promise<void> {
    const released = unwrap(await this.#scope.client.rpc('delete_project', { project_id: id }))
    await this.#scope.files.removeObjects(released as string[])
  }
}

export async function requireProject(scope: TeamScope, id: string): Promise<Project> {
  const row = unwrapNullable(
    await scope.client
      .from('projects')
      .select()
      .eq('id', id)
      .eq('team_id', scope.teamId)
      .maybeSingle(),
  )
  if (!row) throw notFound('Project', id)
  return toProject(row)
}
