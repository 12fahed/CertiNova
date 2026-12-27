<script setup lang="ts">
import { computed, onMounted, onScopeDispose } from 'vue'
import { provideStudioLock, useDesignLock } from '@/composables/studio/useDesignLock.ts'
import { createRowPreview, provideRowPreview } from '@/composables/studio/useRowPreview.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import {
  useRowShortcuts,
  useStudioAutosave,
  useStudioShortcuts,
} from '@/composables/studio/useStudioLifecycle.ts'
import { createStudio, provideStudio } from '@/composables/studio/useStudio.ts'
import { useFocusHeading } from '@/composables/useFocusHeading.ts'
import { DESKTOP_QUERY, useMediaQuery } from '@/composables/useMediaQuery.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useRenderService } from '@/composables/useRenderService.ts'
import { useDesignActions } from '@/database/design-actions.ts'
import { useSession } from '@/database/session.ts'
import { createRowSource } from '@/lib/rows/row-source.ts'
import { createScanClient } from '@/lib/scan/client.ts'
import { pageScanPort, workerScanPort } from '@/lib/scan/ports.ts'
import { createDesignStore } from '@/lib/studio/design-store.ts'
import { saveStatusLine } from '@/lib/studio/save-status.ts'
import AddPanel from './AddPanel.vue'
import DesignLockBanner from './DesignLockBanner.vue'
import LayersPanel from './LayersPanel.vue'
import PropertiesPanel from './PropertiesPanel.vue'
import StudioCanvas from './StudioCanvas.vue'
import StudioErrorState from './StudioErrorState.vue'
import StudioHeaderActions from './StudioHeaderActions.vue'

/** One open design. Keyed by design ID, so switching designs starts a fresh session. */
const props = defineProps<{ projectId: string; designId: string }>()

const session = useSession()
const desktop = useMediaQuery(DESKTOP_QUERY)
const capabilities = useCapabilities()
// Team designs: one editor at a time (P7.5). Personal designs have no lock.
const access = useWorkspaceAccess()
const lock = useDesignLock(props.designId)
provideStudioLock(lock)
const studio = createStudio({
  projectId: props.projectId,
  designId: props.designId,
  store: createDesignStore(session.db.data, session.invalidate),
  render: useRenderService(),
  editable: computed(() => desktop.value && lock.canEdit.value && access.value.canEdit),
  verifiable: computed(() => capabilities.value.verifiableCertificates),
  settings: {
    get: (key) => session.db.data.settings.get(key),
    set: (key, value) => session.db.data.settings.set(key, value),
  },
})
provideStudio(studio)
lock.bind(studio.session)
const rows = createRowPreview(studio, {
  designId: props.designId,
  source: createRowSource(session.db.data.recipients),
  scanner: createScanClient(workerScanPort, pageScanPort),
})
provideRowPreview(rows)
useStudioAutosave(studio)
useStudioShortcuts(studio)
useRowShortcuts(rows)
onMounted(() => {
  void studio.session.load()
  void lock.start()
})

const designActions = useDesignActions()
async function saveCopy(): Promise<string> {
  const doc = studio.session.document.value
  const name = `${studio.session.design.value?.name ?? 'Design'} (my edits)`
  if (!doc) throw new Error('Nothing to keep')
  await designActions.create({ projectId: props.projectId, name, document: doc })
  return name
}
onScopeDispose(() => {
  rows.dispose()
  studio.dispose()
})

const state = computed(() => studio.session.state.value.status)
useFocusHeading(() => {
  const design = studio.session.design.value
  if (!design) return null
  return {
    title: design.name,
    ...(state.value === 'ready' && {
      detail: saveStatusLine(studio.session.saveStatus.value, studio.session.latestVersion.value),
    }),
  }
})
</script>

<template>
  <Teleport to="#focus-actions" defer>
    <StudioHeaderActions v-if="state === 'ready'" />
  </Teleport>

  <DesignLockBanner v-if="state === 'ready'" :lock="lock" :save-copy="saveCopy" />
  <p v-if="state === 'loading'" class="p-8 text-sm text-muted-foreground" role="status">
    Opening the design…
  </p>
  <StudioErrorState v-else-if="state !== 'ready'" />
  <div v-else-if="desktop" class="flex h-0 min-h-[480px] flex-1" data-testid="studio">
    <aside
      class="flex w-[248px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-hairline bg-surface p-4 [contain:size]"
      aria-label="Add and layers"
    >
      <AddPanel />
      <LayersPanel />
    </aside>
    <StudioCanvas />
    <!-- Size containment: long panels scroll instead of stretching the studio. -->
    <PropertiesPanel class="overflow-y-auto [contain:size]" />
  </div>
  <!-- P4.8: phone widths preview the certificate only. -->
  <div v-else class="flex min-h-[70svh] flex-1 flex-col" data-testid="studio-preview">
    <StudioCanvas :interactive="false" />
  </div>
</template>
