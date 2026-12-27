<script setup lang="ts">
import { computed, watch } from 'vue'
import { KeyRound } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import DeviceSigningPanel from '@/components/signing/DeviceSigningPanel.vue'
import DomainsPanel from '@/components/signing/DomainsPanel.vue'
import IssuerSummary from '@/components/signing/IssuerSummary.vue'
import PublishedDesignsPanel from '@/components/signing/PublishedDesignsPanel.vue'
import TeamKeysTable from '@/components/signing/TeamKeysTable.vue'
import { Button } from '@/components/ui/button/index.ts'
import { createIssuerAdmin } from '@/composables/signing/issuer-admin.ts'
import { useTeamSigning } from '@/composables/signing/team-signing.ts'
import { useSigningServices } from '@/composables/signing/useSigningServices.ts'
import { useTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'
import { defaultDeviceLabel } from '@/lib/signing/device-label.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'

/** `/signing`: this device's key, the team's keys, verified domains and published designs. */
const team = useTeamWorkspace()!
const signing = useTeamSigning()!
const configured = useSigningServices().directory !== null
const admin = createIssuerAdmin(signing)
const access = team.access
const current = computed(() => team.team.value)

const keys = computed(() =>
  signing.keys.value === 'loading' || signing.keys.value === 'error' ? null : signing.keys.value,
)
const activeKeys = computed(
  () => keys.value?.filter((key) => key.status === 'active').length ?? null,
)
const myKeyId = computed(() => signing.local.value?.keyId ?? null)
const designsFailure = computed(() =>
  admin.designsError.value ? directoryMessage(admin.designsError.value) : null,
)

watch(
  () => signing.api.value,
  (api) => {
    if (api && access.value.canSign) void admin.loadDesigns()
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex max-w-4xl flex-col gap-8">
    <header class="flex flex-col gap-1">
      <p v-if="current" class="text-[13px] text-muted-foreground">{{ current.name }}</p>
      <h1 class="text-[34px] leading-tight font-normal">Signing</h1>
    </header>

    <EmptyState
      v-if="!current"
      :icon="KeyRound"
      title="Open a team workspace"
      description="Verifiable certificates are issued by a team. Switch to a team in the sidebar, or create one."
    >
      <Button as-child variant="outline"><RouterLink to="/">Back to projects</RouterLink></Button>
    </EmptyState>

    <p
      v-else-if="!configured"
      class="rounded-xl bg-info-soft px-4 py-3 text-sm text-info"
      data-testid="no-directory"
    >
      Verifiable certificates are not set up in this copy of CertiNova: it has no directory address
      (<code>VITE_DIRECTORY_URL</code>). Plain certificates work as usual.
    </p>

    <template v-else>
      <p v-if="signing.keys.value === 'error'" class="text-sm text-bad" role="alert">
        Can’t reach the CertiNova directory.
        <Button variant="link" class="h-auto p-0" @click="signing.reload()">Try again</Button>
      </p>

      <template v-if="access.canSign">
        <DeviceSigningPanel
          :state="signing.state.value"
          :can-sign="access.canSign"
          :default-label="defaultDeviceLabel()"
          :set-up="signing.setUp"
          :replace="signing.replace"
        />
        <p
          v-if="signing.keys.value === 'loading'"
          class="text-sm text-muted-foreground"
          role="status"
        >
          Loading the team’s keys…
        </p>
        <TeamKeysTable
          v-else-if="keys"
          :keys="keys"
          :my-key-id="myKeyId"
          :can-manage="access.canSign"
          :member-name="team.memberName"
          :retire="signing.retire"
          :compromise="signing.compromise"
        />
        <DomainsPanel
          :domains="signing.domains.value"
          :can-manage="access.canSign"
          :add="admin.addDomain"
          :check="admin.checkDomain"
          :remove="admin.removeDomain"
        />
        <PublishedDesignsPanel
          :designs="admin.designs.value"
          :failure="designsFailure"
          :can-manage="access.canSign"
          :member-name="team.memberName"
          :remove="admin.removeDesign"
        />
      </template>
      <IssuerSummary
        v-else
        :name="current.name"
        :domains="signing.domains.value"
        :active-keys="activeKeys"
      />
    </template>
  </div>
</template>
