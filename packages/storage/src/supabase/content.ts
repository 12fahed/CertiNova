import type { WorkspaceContent } from '../data-source.ts'
import { requireName, toJson } from '../sqlite/context.ts'
import type { Design, DesignDocument, DesignVersionReason } from '../types.ts'
import { TeamAssets } from './assets.ts'
import { TeamBatches } from './batches.ts'
import type { TeamClient } from './client.ts'
import type { Json } from './database.types.ts'
import { TeamDesignVersions, TeamDesigns } from './designs.ts'
import { unwrap } from './errors.ts'
import { TeamFolders, TeamProjects } from './folders.ts'
import { toDesign } from './mappers.ts'
import { TeamRecipients } from './recipients.ts'
import { TeamScope } from './scope.ts'
import { TeamKeys, TeamSettings } from './settings.ts'

export interface ImportedVersion {
  reason: DesignVersionReason
  label: string | null
  document: DesignDocument
}

/** Writes the DataSource interfaces cannot express: a design with its version history. */
export interface TeamImporter {
  /** Versions oldest first. The server numbers them from 1 and keeps the newest 20. */
  importDesign(input: {
    id: string
    projectId: string
    name: string
    document: DesignDocument
    versions: ImportedVersion[]
  }): Promise<Design>
  /** Frees file rows nothing uses any more and removes their objects. */
  releaseFiles(hashes: string[]): Promise<string[]>
}

/** One team's content, as the app's DataSource repositories, plus the importer. */
export interface TeamContent extends WorkspaceContent {
  readonly teamId: string
  readonly importer: TeamImporter
}

export interface TeamContentOptions {
  /** IDs for new rows. Default UUIDv7, as on the device. */
  newId?: () => string
}

export function createTeamContent(
  client: TeamClient,
  teamId: string,
  options: TeamContentOptions = {},
): TeamContent {
  const scope = new TeamScope(client, teamId, options.newId)
  return {
    teamId,
    folders: new TeamFolders(scope),
    projects: new TeamProjects(scope),
    designs: new TeamDesigns(scope),
    designVersions: new TeamDesignVersions(scope),
    assets: new TeamAssets(scope),
    recipients: new TeamRecipients(scope),
    batches: new TeamBatches(scope),
    keys: new TeamKeys(scope),
    settings: new TeamSettings(scope),
    importer: {
      async importDesign(input) {
        toJson(input.document, 'Design document')
        const row = unwrap(
          await client.rpc('import_design', {
            id: input.id,
            project_id: input.projectId,
            name: requireName(input.name),
            document: input.document as Json,
            versions: input.versions.map((version) => ({
              reason: version.reason,
              label: version.label,
              document: version.document,
            })) as Json,
          }),
          'Project',
        )
        return toDesign(row)
      },
      releaseFiles: (hashes) => scope.files.release(hashes),
    },
  }
}
