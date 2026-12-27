import { StorageError, invalid, notFound } from '../errors.ts'
import { uuidv7 } from '../ids.ts'
import type { TeamClient } from './client.ts'
import type { Database } from './database.types.ts'
import { unwrapNullable } from './errors.ts'
import { TeamFiles } from './files.ts'

type TableName = keyof Database['public']['Tables']

/** What every team repository shares: the client, the team and its files. */
export class TeamScope {
  readonly files: TeamFiles

  constructor(
    readonly client: TeamClient,
    readonly teamId: string,
    readonly newId: () => string = () => uuidv7(),
  ) {
    this.files = new TeamFiles(client, teamId)
  }

  /** The team adapter holds one team: its workspace ID is the team ID. */
  requireWorkspace(workspaceId: string): void {
    if (workspaceId !== this.teamId) throw invalid('This data source holds another team')
  }

  /**
   * After a write that touched no row: RLS hid it (`forbidden`) or it does not exist.
   * `id` is matched on the `id` column.
   */
  async missing(table: TableName, id: string, what: string): Promise<StorageError> {
    const visible = unwrapNullable(
      await this.client
        .from(table)
        .select('team_id')
        .eq('id' as never, id as never)
        .maybeSingle(),
    )
    if (visible) return new StorageError('forbidden', 'Your role does not allow this')
    return notFound(what, id)
  }
}
