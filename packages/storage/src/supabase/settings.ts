import type { KeysRepository, SettingsRepository } from '../data-source.ts'
import { invalid, unsupported } from '../errors.ts'
import { toJson } from '../sqlite/context.ts'
import type { JsonValue, PublicKey, Setting } from '../types.ts'
import type { Json } from './database.types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { toSetting } from './mappers.ts'
import type { TeamScope } from './scope.ts'

function requireKey(key: unknown): string {
  if (typeof key !== 'string' || !/^[\w.-]{1,100}$/.test(key)) throw invalid('Invalid setting key')
  return key
}

/**
 * Team settings, shared by the team. Global settings (no workspace ID) live on the device only:
 * the router sends them to SQLite, and this repository refuses them (`unsupported`).
 */
export class TeamSettings implements SettingsRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async get(key: string, workspaceId: string | null = null): Promise<JsonValue | null> {
    this.#requireTeam(workspaceId)
    const row = unwrapNullable(
      await this.#scope.client
        .from('settings')
        .select('value')
        .eq('team_id', this.#scope.teamId)
        .eq('key', requireKey(key))
        .maybeSingle(),
    )
    return row ? (row.value as JsonValue) : null
  }

  async set(key: string, value: JsonValue, workspaceId: string | null = null): Promise<Setting> {
    this.#requireTeam(workspaceId)
    toJson(value, 'Setting value')
    const row = unwrap(
      await this.#scope.client
        .from('settings')
        .upsert(
          { team_id: this.#scope.teamId, key: requireKey(key), value: value as NonNullable<Json> },
          { onConflict: 'team_id,key' },
        )
        .select()
        .single(),
    )
    return toSetting(row)
  }

  async delete(key: string, workspaceId: string | null = null): Promise<void> {
    this.#requireTeam(workspaceId)
    unwrapNullable(
      await this.#scope.client
        .from('settings')
        .delete()
        .eq('team_id', this.#scope.teamId)
        .eq('key', requireKey(key)),
    )
  }

  async list(workspaceId: string | null = null): Promise<Setting[]> {
    this.#requireTeam(workspaceId)
    const rows = unwrap(
      await this.#scope.client
        .from('settings')
        .select()
        .eq('team_id', this.#scope.teamId)
        .order('key'),
    )
    return rows.map(toSetting)
  }

  #requireTeam(workspaceId: string | null): void {
    if (workspaceId === null) throw unsupported('Global settings live on the device')
    this.#scope.requireWorkspace(workspaceId)
  }
}

const KEYS_LATER = 'Team signing keys come with registered keys (P8)'

/** P8 stub: a team has no keys yet, and none can be added. */
export class TeamKeys implements KeysRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(workspaceId: string): Promise<PublicKey[]> {
    this.#scope.requireWorkspace(workspaceId)
    return []
  }

  async get(): Promise<PublicKey | null> {
    return null
  }

  async create(): Promise<PublicKey> {
    throw unsupported(KEYS_LATER)
  }

  async rename(): Promise<PublicKey> {
    throw unsupported(KEYS_LATER)
  }

  async delete(): Promise<void> {
    throw unsupported(KEYS_LATER)
  }
}
