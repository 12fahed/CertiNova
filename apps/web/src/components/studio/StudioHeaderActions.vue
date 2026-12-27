<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { History, Redo2, Undo2 } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { useStudioLock } from '@/composables/studio/useDesignLock.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { saveStatusAnnouncement } from '@/lib/studio/save-status.ts'
import RowNavigator from './rows/RowNavigator.vue'
import SaveVersionDialog from './SaveVersionDialog.vue'
import VersionsSheet from './VersionsSheet.vue'

/** Undo and redo, the row navigator, versions, Save version and Done. */
const studio = useStudio()
const { session } = studio
const router = useRouter()
const lock = useStudioLock()
// After a takeover the banner explains what happened; retrying would fail again.
const lost = computed(() => lock?.status.value === 'lost')
const savingVersion = ref(false)
const versionsOpen = ref(false)

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl+'
const ready = computed(() => session.state.value.status === 'ready')

const history = computed(() => [
  {
    label: 'Undo',
    detail: session.undoLabel.value,
    keys: `${mod}Z`,
    icon: Undo2,
    disabled: !studio.editable.value || !session.canUndo.value,
    run: () => session.undo(),
  },
  {
    label: 'Redo',
    detail: session.redoLabel.value,
    keys: isMac ? '⇧⌘Z' : 'Ctrl+Y',
    icon: Redo2,
    disabled: !studio.editable.value || !session.canRedo.value,
    run: () => session.redo(),
  },
])

async function done(): Promise<void> {
  await router.push(`/projects/${studio.projectId}`)
}
</script>

<template>
  <span class="sr-only" role="status">{{ saveStatusAnnouncement(session.saveStatus.value) }}</span>
  <template v-if="session.saveStatus.value === 'error' && !lost">
    <span class="text-sm text-bad">Not saved</span>
    <Button variant="outline" size="sm" @click="session.flush()">Try again</Button>
  </template>

  <div class="hidden gap-0.5 md:flex">
    <Tooltip v-for="action in history" :key="action.label">
      <TooltipTrigger as-child>
        <Button
          variant="ghost"
          size="icon"
          :aria-label="action.detail ? `${action.label} ${action.detail}` : action.label"
          :disabled="action.disabled"
          @click="action.run"
        >
          <component :is="action.icon" aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {{ action.label }}{{ action.detail ? ` ${action.detail}` : '' }} ({{ action.keys }})
      </TooltipContent>
    </Tooltip>
  </div>

  <RowNavigator />

  <Button
    variant="ghost"
    size="icon"
    class="hidden md:inline-flex"
    aria-label="Versions"
    :disabled="!ready"
    @click="versionsOpen = true"
  >
    <History aria-hidden="true" />
  </Button>
  <Button
    variant="outline"
    class="hidden md:inline-flex"
    :disabled="!studio.editable.value"
    @click="savingVersion = true"
  >
    Save version
  </Button>
  <Button @click="done">Done</Button>

  <SaveVersionDialog v-model:open="savingVersion" />
  <VersionsSheet v-model:open="versionsOpen" />
</template>
