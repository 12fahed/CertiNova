<script setup lang="ts">
import { onMounted, onScopeDispose, ref } from 'vue'
import type { ReadyDatabase } from '@certinova/storage/web'
import { accountsWithin, useAccounts } from '@/composables/accounts/useAccounts.ts'
import { provideIssuerKey } from '@/composables/issue/useIssuerKey.ts'
import { createTeamSigning, provideTeamSigning } from '@/composables/signing/team-signing.ts'
import { useSigningServices } from '@/composables/signing/useSigningServices.ts'
import { followSignIn } from '@/composables/teams/useAuthWorkspaces.ts'
import { createTeamWorkspace, provideTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useUpdates } from '@/composables/useUpdates.ts'
import { useUsage } from '@/composables/useUsage.ts'
import {
  createWorkspaceDialogs,
  provideWorkspaceDialogs,
} from '@/composables/useWorkspaceDialogs.ts'
import { createWorkspaceContents, provideWorkspaceContents } from '@/database/contents.ts'
import { createSession, provideSession, type SessionDatabase } from '@/database/session.ts'
import { appErrors } from '@/lib/diagnostics/error-log.ts'
import { errorMessage } from '@/lib/errors.ts'
import DatabaseLoading from './DatabaseLoading.vue'

/** Everything below needs an open database: the session, shared contents and dialogs. */
const props = defineProps<{ db: ReadyDatabase | SessionDatabase }>()

// With accounts, team workspaces come from the server and personal ones stay on the device.
const accounts = useAccounts()
const session = createSession(
  props.db,
  accounts
    ? {
        teams: () =>
          accounts.user.value ? (accounts.accounts.value?.services.directory ?? null) : null,
        // Offline at start: open the device's workspaces rather than wait.
        beforeInit: () => accountsWithin(accounts, 5000),
      }
    : {},
)
provideSession(session)
provideWorkspaceContents(createWorkspaceContents(session))
provideWorkspaceDialogs(createWorkspaceDialogs())
const team = createTeamWorkspace(session, accounts)
provideTeamWorkspace(team)
// Verifiable issuing: this device's key in the open team.
const signing = createTeamSigning({
  team,
  capabilities: useCapabilities(),
  services: useSigningServices(),
})
provideTeamSigning(signing)
provideIssuerKey(signing.issuer)
const signIn = accounts ? followSignIn(session, accounts) : null
const usage = useUsage()
const updates = useUpdates()
const stopErrorLog = session.onDataError((error) => appErrors.record(error))
onScopeDispose(() => {
  stopErrorLog()
  team.dispose()
  signing.dispose()
  signIn?.stop()
  usage?.detach()
})

const ready = ref(false)
const failure = ref<string | null>(null)

onMounted(async () => {
  try {
    await session.init()
    signIn?.start()
    ready.value = true
    // Counts only this device: never a team workspace's server.
    void usage?.attach(session.device)
    void updates?.attach(session.device.settings)
  } catch (error) {
    appErrors.record(error)
    failure.value = errorMessage(error)
  }
})
</script>

<template>
  <slot v-if="ready" />
  <DatabaseLoading v-else :failure="failure" />
</template>
