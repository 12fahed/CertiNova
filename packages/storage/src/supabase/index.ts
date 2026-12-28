// Team workspaces on Supabase (ADR 016). Main thread only: supabase-js keeps the auth session there.

export {
  createTeamClient,
  FILES_BUCKET,
  PAGE_SIZE,
  type TeamClient,
  type TeamClientOptions,
} from './client.ts'
export { createTeamServices, type TeamServices, type TeamServicesOptions } from './services.ts'
export {
  createTeamContent,
  type ImportedVersion,
  type TeamContent,
  type TeamContentOptions,
  type TeamImporter,
} from './content.ts'
export {
  SupabaseAccount,
  blockingTeams,
  type AccountService,
  type AccountTeam,
  type AccountTeamOutcome,
  type BlockingTeam,
} from './account.ts'
export { createTeamAuth, toAuthUser, type AuthUser, type OtpType, type TeamAuth } from './auth.ts'
export {
  MAX_TEAM_NAME_LENGTH,
  SupabaseTeams,
  currentUserId,
  removeTeamObjects,
  teamWorkspace,
  type Team,
  type TeamsService,
} from './teams.ts'
export { SupabaseMembers, type MembersService, type TeamMember } from './members.ts'
export {
  SupabaseInvites,
  type CreatedInvite,
  type InvitePreview,
  type InviteRole,
  type InviteStatus,
  type InvitesService,
  type TeamInvite,
} from './invites.ts'
export { SupabaseLimits, type LimitsService, type TeamLimits, type TeamUsage } from './limits.ts'
export {
  LOCK_RENEW_MS,
  LOCK_TTL_MS,
  LockKeeper,
  SupabaseDesignLocks,
  type DesignLock,
  type DesignLocksService,
  type LockKeeperOptions,
} from './locks.ts'
export {
  CHANGE_TABLES,
  createChangeFeed,
  toTeamChange,
  type ChangeFeed,
  type ChangeFeedOptions,
  type ChangeTable,
  type ConnectionStatus,
  type TeamChange,
} from './changes.ts'
export {
  assetReferences,
  copyProjectToTeam,
  rewriteIds,
  type CopyPhase,
  type CopyProgress,
  type CopyProjectOptions,
  type CopyProjectResult,
} from './copy.ts'
export { CN_CODES, toStorageError } from './errors.ts'
export { MAX_TEAM_FILE_BYTES } from './files.ts'
export { byteaToBytes, bytesToBytea } from './bytea.ts'
export type { Database } from './database.types.ts'
