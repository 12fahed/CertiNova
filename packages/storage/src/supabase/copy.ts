import type { WorkspaceContent } from '../data-source.ts'
import { StorageError, notFound } from '../errors.ts'
import { uuidv7 } from '../ids.ts'
import type {
  Asset,
  DesignDocument,
  JsonValue,
  Project,
  RecipientList,
  RecipientPhoto,
  RecipientRow,
} from '../types.ts'
import type { ImportedVersion } from './content.ts'
import { toStorageError, unwrap } from './errors.ts'
import { chunk } from './paging.ts'
import type { TeamServices } from './services.ts'

export type CopyPhase = 'reading' | 'assets' | 'lists' | 'photos' | 'designs' | 'done'

export interface CopyProgress {
  phase: CopyPhase
  /** Steps finished out of `total`: assets, lists, photos and designs. */
  done: number
  total: number
}

export interface CopyProjectOptions {
  /** Default: the source project's name. */
  name?: string
  /** A folder in the team. Default: the top level. */
  folderId?: string | null
  onProgress?: (progress: CopyProgress) => void
  /** Photos per upload request. */
  photoChunk?: number
}

export interface CopyProjectResult {
  project: Project
  designs: number
  lists: number
  rows: number
  photos: number
  assets: number
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
const SHA256 = /[0-9a-f]{64}/g

/** Replaces every mapped ID inside a JSON value: whole strings, parts of strings and keys. */
export function rewriteIds(value: JsonValue, ids: ReadonlyMap<string, string>): JsonValue {
  const swap = (text: string) => text.replace(UUID, (id) => ids.get(id) ?? id)
  if (typeof value === 'string') return swap(value)
  if (Array.isArray(value)) return value.map((item) => rewriteIds(item, ids))
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [swap(key), rewriteIds(item, ids)]),
    )
  }
  return value
}

/** SHA-256 hashes a design references: `asset` fields and `asset:<sha256>` font families. */
export function assetReferences(value: JsonValue, into = new Set<string>()): Set<string> {
  if (typeof value === 'string') for (const match of value.match(SHA256) ?? []) into.add(match)
  else if (Array.isArray(value)) for (const item of value) assetReferences(item, into)
  else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) assetReferences(item, into)
  }
  return into
}

interface SourceDesign {
  id: string
  name: string
  document: DesignDocument
  versions: ImportedVersion[]
}

interface SourceList {
  list: RecipientList
  rows: RecipientRow[]
  photos: RecipientPhoto[]
}

async function readSource(source: WorkspaceContent, project: Project) {
  const designs: SourceDesign[] = []
  for (const design of await source.designs.list(project.id)) {
    const versions: ImportedVersion[] = []
    for (const summary of [...(await source.designVersions.list(design.id))].reverse()) {
      const version = await source.designVersions.get(summary.id)
      if (version) {
        versions.push({ reason: version.reason, label: version.label, document: version.document })
      }
    }
    designs.push({ id: design.id, name: design.name, document: design.document, versions })
  }
  const lists: SourceList[] = []
  for (const list of await source.recipients.lists(project.id)) {
    lists.push({
      list,
      rows: await source.recipients.rows(list.id),
      photos: await source.recipients.photos(list.id),
    })
  }
  const refs = new Set<string>()
  for (const design of designs) {
    assetReferences(design.document, refs)
    for (const version of design.versions) assetReferences(version.document, refs)
  }
  const assets = (await source.assets.list(project.workspaceId)).filter((asset) =>
    refs.has(asset.sha256),
  )
  return { designs, lists, assets }
}

/**
 * Copies a personal project into a team (P7.7): the project, its designs with their saved
 * versions (renumbered by the server), its recipient lists with rows, field maps and photos, and
 * the assets the designs reference, with their files. Batches are not copied. One-way: the source
 * is not changed.
 *
 * Checks the team's limits first. On failure, removes what it created (best effort) and throws
 * the `StorageError`.
 */
export async function copyProjectToTeam(
  source: WorkspaceContent,
  projectId: string,
  target: TeamServices,
  teamId: string,
  options: CopyProjectOptions = {},
): Promise<CopyProjectResult> {
  const report = (phase: CopyPhase, done: number, total: number) =>
    options.onProgress?.({ phase, done, total })
  report('reading', 0, 0)

  const project = await source.projects.get(projectId)
  if (!project) throw notFound('Project', projectId)
  const team = (await target.teams.list()).find((item) => item.id === teamId)
  if (!team) throw notFound('Team', teamId)
  if (team.role === 'viewer') {
    throw new StorageError('forbidden', 'Viewers cannot add projects', { reason: 'forbidden' })
  }

  const data = await readSource(source, project)
  const content = target.content(teamId)
  const teamAssets = await content.assets.list(teamId)
  const reuse = new Map(teamAssets.map((asset) => [`${asset.kind}:${asset.sha256}`, asset]))
  const assetsToCopy = data.assets.filter((asset) => !reuse.has(`${asset.kind}:${asset.sha256}`))
  await checkLimits(target, teamId, data, assetsToCopy)

  const photoCount = data.lists.reduce((sum, item) => sum + item.photos.length, 0)
  const total = assetsToCopy.length + data.lists.length + photoCount + data.designs.length
  let done = 0
  const step = (phase: CopyPhase) => report(phase, ++done, total)

  const ids = new Map<string, string>()
  const createdAssets: Asset[] = []
  let created: Project | null = null
  try {
    created = await content.projects.create({
      workspaceId: teamId,
      name: options.name ?? project.name,
      folderId: options.folderId ?? null,
    })
    ids.set(project.id, created.id)

    for (const asset of data.assets) {
      const existing = reuse.get(`${asset.kind}:${asset.sha256}`)
      if (existing) {
        ids.set(asset.id, existing.id)
        continue
      }
      const copy = await content.assets.create({
        workspaceId: teamId,
        kind: asset.kind,
        name: asset.name,
        mime: asset.mime,
        bytes: await source.assets.bytes(asset.id),
      })
      createdAssets.push(copy)
      reuse.set(`${asset.kind}:${asset.sha256}`, copy)
      ids.set(asset.id, copy.id)
      step('assets')
    }

    for (const { list, rows, photos } of data.lists) {
      const copy = await content.recipients.createList({
        projectId: created.id,
        name: list.name,
        columns: list.columns,
        rows: rows.map((row) => row.values),
        fieldMap: list.fieldMap,
        source: list.source,
      })
      ids.set(list.id, copy.id)
      step('lists')
      for (const part of chunk(photos, options.photoChunk ?? 20)) {
        const inputs = []
        for (const photo of part) {
          inputs.push({
            fileName: photo.fileName,
            mime: photo.mime,
            width: photo.width,
            height: photo.height,
            bytes: await source.recipients.photoBytes(photo.id),
          })
        }
        const stored = await content.recipients.putPhotos(copy.id, inputs)
        part.forEach((photo, index) => {
          ids.set(photo.id, stored[index]!.id)
          step('photos')
        })
      }
    }

    for (const design of data.designs) ids.set(design.id, uuidv7())
    for (const design of data.designs) {
      await content.importer.importDesign({
        id: ids.get(design.id)!,
        projectId: created.id,
        name: design.name,
        document: rewriteIds(design.document, ids),
        versions: design.versions.map((version) => ({
          ...version,
          document: rewriteIds(version.document, ids),
        })),
      })
      step('designs')
    }
  } catch (cause) {
    await cleanUp(target, teamId, created, createdAssets)
    throw toStorageError(cause)
  }

  report('done', total, total)
  return {
    project: (await content.projects.get(created.id)) ?? created,
    designs: data.designs.length,
    lists: data.lists.length,
    rows: data.lists.reduce((sum, item) => sum + item.rows.length, 0),
    photos: photoCount,
    assets: createdAssets.length,
  }
}

async function checkLimits(
  target: TeamServices,
  teamId: string,
  data: Awaited<ReturnType<typeof readSource>>,
  assets: Asset[],
): Promise<void> {
  const [limits, usage] = await Promise.all([target.limits.limits(), target.limits.usage(teamId)])
  const rows = data.lists.reduce((sum, item) => sum + item.rows.length, 0)
  if (usage.recipientRows + rows > limits.recipientRows) {
    throw new StorageError(
      'limit',
      `The team has room for ${limits.recipientRows - usage.recipientRows} more recipient rows`,
      {
        reason: 'recipient_row_limit',
      },
    )
  }
  const files = new Map<string, number>()
  for (const asset of assets) files.set(asset.sha256, asset.size)
  for (const item of data.lists)
    for (const photo of item.photos) files.set(photo.sha256, photo.size)
  const stored = new Set<string>()
  for (const part of chunk([...files.keys()], 50)) {
    const rows = unwrap(
      await target.client
        .from('team_files')
        .select('sha256')
        .eq('team_id', teamId)
        .in('sha256', part),
    )
    for (const row of rows) stored.add(row.sha256)
  }
  let bytes = 0
  for (const [sha, size] of files) if (!stored.has(sha)) bytes += size
  if (usage.storageBytes + bytes > limits.storageBytes) {
    throw new StorageError('limit', 'The team does not have enough storage left for this project', {
      reason: 'storage_limit',
    })
  }
}

async function cleanUp(
  target: TeamServices,
  teamId: string,
  project: Project | null,
  assets: Asset[],
): Promise<void> {
  const content = target.content(teamId)
  if (project) await content.projects.delete(project.id).catch(() => undefined)
  for (const asset of assets) await content.assets.delete(asset.id).catch(() => undefined)
}
