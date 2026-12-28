import { ApiError, ErrorCode } from '../errors.ts'

export type TeamRole = 'owner' | 'admin' | 'editor' | 'viewer'

export const TEAM_ROLES: readonly TeamRole[] = ['owner', 'admin', 'editor', 'viewer']

export interface Membership {
  readonly role: TeamRole
  readonly teamName: string
}

export interface MembershipQuery {
  /** The caller's own access token, so row-level security decides what they can see. */
  readonly accessToken: string
  readonly userId: string
  readonly teamId: string
}

/** Answers "what is this user's role in this team?". Null when they are not a member. */
export interface TeamAuthority {
  membership(query: MembershipQuery): Promise<Membership | null>
}

export interface SupabaseTeamAuthorityOptions {
  readonly supabaseUrl: string
  readonly anonKey: string
  readonly fetch?: typeof fetch
}

/**
 * Reads the caller's row in `team_members` with the team name through PostgREST, using the
 * caller's token. Never uses a service-role key, so it sees only what the user may see.
 */
export class SupabaseTeamAuthority implements TeamAuthority {
  readonly #options: SupabaseTeamAuthorityOptions

  constructor(options: SupabaseTeamAuthorityOptions) {
    this.#options = options
  }

  async membership({ accessToken, userId, teamId }: MembershipQuery): Promise<Membership | null> {
    const url = new URL(`${this.#options.supabaseUrl}/rest/v1/team_members`)
    url.searchParams.set('select', 'role,teams(name)')
    url.searchParams.set('team_id', `eq.${teamId}`)
    url.searchParams.set('user_id', `eq.${userId}`)
    const fetchImpl = this.#options.fetch ?? fetch
    let response: Response
    try {
      response = await fetchImpl(url, {
        headers: {
          apikey: this.#options.anonKey,
          authorization: `Bearer ${accessToken}`,
          accept: 'application/json',
        },
      })
    } catch {
      throw unavailable()
    }
    if (response.status === 401) {
      throw new ApiError(401, ErrorCode.InvalidToken, 'access token was refused')
    }
    if (!response.ok) throw unavailable()
    const rows: unknown = await response.json().catch(() => null)
    if (!Array.isArray(rows)) throw unavailable()
    const row = rows[0] as { role?: unknown; teams?: { name?: unknown } | null } | undefined
    if (!row) return null
    const role = row.role
    const name = row.teams?.name
    if (!TEAM_ROLES.includes(role as TeamRole) || typeof name !== 'string') throw unavailable()
    return { role: role as TeamRole, teamName: displayName(name) }
  }
}

// Bidi and other invisible format characters, which could make a name read as another.
const FORMAT_CHARS = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g

/** The team name as the directory shows it: no invisible characters, single spaces. */
export function displayName(name: string): string {
  return name.replace(FORMAT_CHARS, '').replace(/\s+/g, ' ').trim()
}

function unavailable(): ApiError {
  return new ApiError(503, ErrorCode.AuthUnavailable, 'cannot read team membership')
}
