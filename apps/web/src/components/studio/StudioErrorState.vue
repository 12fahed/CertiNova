<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileWarning, FileQuestion } from '@lucide/vue'
import type { DesignVersionSummary } from '@certinova/storage'
import DiagnosticReport from '@/components/common/DiagnosticReport.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { DEFAULT_PAPER, resolvePaper } from '@/lib/design/paper.ts'
import { errorMessage } from '@/lib/errors.ts'

/** A design that is missing, failed to load, or does not pass the format check. */
const { session, projectId } = useStudio()
const busy = ref(false)
const failure = ref<string | null>(null)
const state = computed(() => session.state.value)

async function run(work: () => Promise<void>): Promise<void> {
  busy.value = true
  failure.value = null
  try {
    await work()
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    busy.value = false
  }
}

const restore = (version: DesignVersionSummary) => run(() => session.restoreVersion(version))
const startOver = () =>
  run(async () => {
    const size = resolvePaper(DEFAULT_PAPER)
    if (size.ok) await session.replaceInvalid(blankDocument(size.size))
  })
</script>

<template>
  <div class="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-10">
    <EmptyState
      v-if="state.status === 'missing'"
      :icon="FileQuestion"
      title="Design not found"
      description="It may have been deleted."
    >
      <Button as-child
        ><RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink></Button
      >
    </EmptyState>

    <EmptyState
      v-else-if="state.status === 'failed'"
      :icon="FileWarning"
      title="The design could not be opened"
      :description="errorMessage(state.error)"
    >
      <Button :disabled="busy" @click="run(session.load)">Try again</Button>
      <Button variant="outline" as-child>
        <RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink>
      </Button>
      <DiagnosticReport />
    </EmptyState>

    <template v-else-if="state.status === 'invalid'">
      <EmptyState
        :icon="FileWarning"
        title="This design is damaged"
        description="Its saved data does not match the design format, so the studio cannot open it. Restore a saved version, or start over on a blank page; a copy of the damaged design is kept as a version."
      >
        <Button variant="outline" :disabled="busy" @click="startOver">Start over</Button>
        <Button variant="outline" as-child>
          <RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink>
        </Button>
        <DiagnosticReport />
      </EmptyState>
      <p class="font-mono text-xs text-muted-foreground">
        {{ state.failure.code }} · {{ state.failure.message }}
      </p>
      <ul v-if="session.versions.value.length > 0" class="flex flex-col gap-2">
        <li
          v-for="version in session.versions.value"
          :key="version.id"
          class="flex items-center justify-between gap-3 rounded-xl border bg-surface p-3 text-sm"
        >
          <span>
            Version {{ version.number }}
            <span v-if="version.label" class="text-muted-foreground">· {{ version.label }}</span>
          </span>
          <Button size="sm" variant="outline" :disabled="busy" @click="restore(version)">
            Restore
          </Button>
        </li>
      </ul>
    </template>
    <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
  </div>
</template>
