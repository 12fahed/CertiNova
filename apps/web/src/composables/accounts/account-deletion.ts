import { computed, ref, shallowRef } from 'vue'
import { blockingTeams, type AccountService, type AccountTeam } from '@certinova/storage/supabase'
import type { DeviceKeyStore } from '@/lib/signing/device-key-store.ts'

export interface AccountDeletionDeps {
  /** The signed-in account's service (loads the Supabase chunk on first use). */
  account: () => Promise<AccountService>
  userId: () => string | null
  /** This device's signing keys: the account's are useless once it is gone. */
  keyStore: Pick<DeviceKeyStore, 'delete'>
  /** After the account is deleted: forget the session here and open a personal workspace. */
  onDeleted: () => Promise<void>
}

/** Settings › Delete account: what happens to each team, and the deletion itself. */
export function createAccountDeletion(deps: AccountDeletionDeps) {
  const teams = shallowRef<readonly AccountTeam[]>([])
  const loading = ref(true)
  const error = shallowRef<unknown>(null)

  const byOutcome = (outcome: AccountTeam['outcome']) =>
    computed(() => teams.value.filter((team) => team.outcome === outcome))
  const blocking = byOutcome('blocks')
  const deleted = byOutcome('delete')
  const left = byOutcome('leave')

  async function load(): Promise<void> {
    loading.value = true
    try {
      teams.value = await (await deps.account()).deletionCheck()
      error.value = null
    } catch (failure) {
      error.value = failure
    } finally {
      loading.value = false
    }
  }

  async function remove(): Promise<void> {
    const userId = deps.userId()
    const known = teams.value
    try {
      await (await deps.account()).deleteAccount()
    } catch (failure) {
      // Someone changed a role meanwhile: show the teams that block it now.
      if (blockingTeams(failure)) await load()
      throw failure
    }
    if (userId) {
      await Promise.all(
        known.map((team) => deps.keyStore.delete(userId, team.id).catch(() => undefined)),
      )
    }
    await deps.onDeleted()
  }

  return { teams, loading, error, blocking, deleted, left, load, remove }
}

export type AccountDeletion = ReturnType<typeof createAccountDeletion>
