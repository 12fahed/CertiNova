<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck } from '@lucide/vue'
import type { NamedItem } from '@/composables/useWorkspaceDialogs.ts'
import FormProblem from '@/components/auth/FormProblem.vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { requireAccounts } from '@/composables/accounts/useAccounts.ts'
import { createProjectCopy, progressText } from '@/composables/teams/project-copy.ts'
import { useSession } from '@/database/session.ts'
import { plural } from '@/lib/format.ts'
import { cn } from '@/lib/utils.ts'
import RoleBadge from './RoleBadge.vue'

/** Copies a personal project into a team the user can edit. The original stays as it is. */
const props = defineProps<{ project: NamedItem }>()
const open = defineModel<boolean>('open', { required: true })

const accounts = requireAccounts()
const session = useSession()
const router = useRouter()
const id = useId()

const teams = computed(() =>
  session.workspaces.value.filter((w) => w.kind === 'team' && w.role && w.role !== 'viewer'),
)
const teamId = ref<string | null>(null)
const copy = createProjectCopy({
  async copy(target, onProgress) {
    const loaded = await accounts.start()
    return loaded.copyProject(session.device, props.project.id, target, { onProgress })
  },
})
const state = copy.state
const busy = computed(() => state.value.kind === 'copying')

watch(
  open,
  (isOpen) => {
    if (!isOpen || busy.value) return
    copy.reset()
    teamId.value = teams.value[0]?.id ?? null
  },
  { immediate: true },
)

const doneText = computed(() => {
  const s = state.value
  if (s.kind !== 'done') return ''
  const r = s.result
  const parts = [plural(r.designs, 'design'), plural(r.lists, 'recipient list')]
  if (r.photos) parts.push(plural(r.photos, 'photo'))
  return `Copied ${parts.join(', ')}.`
})

async function openCopy(): Promise<void> {
  const s = state.value
  if (s.kind !== 'done') return
  open.value = false
  await session.selectWorkspace(s.teamId)
  await router.push(`/projects/${s.result.project.id}`)
}

// Closing mid-copy would hide the progress, so the dialog stays until it ends.
function setOpen(next: boolean): void {
  if (!next && busy.value) return
  open.value = next
}
</script>

<template>
  <Dialog :open="open" @update:open="setOpen">
    <DialogContent class="max-w-lg" :aria-describedby="`${id}-description`">
      <DialogHeader>
        <DialogTitle>Copy “{{ project.name }}” to a team</DialogTitle>
        <DialogDescription :id="`${id}-description`">
          The team gets its own copy of the designs, versions, recipient lists and photos. Issued
          batches stay on this device, and this project doesn’t change.
        </DialogDescription>
      </DialogHeader>

      <div v-if="state.kind === 'done'" class="flex flex-col gap-3" role="status">
        <p class="flex items-center gap-2 text-sm text-good">
          <CircleCheck class="size-4" aria-hidden="true" />
          {{ doneText }}
        </p>
        <DialogFooter>
          <Button variant="outline" @click="open = false">Close</Button>
          <Button @click="openCopy">Open the copy</Button>
        </DialogFooter>
      </div>

      <form v-else class="flex flex-col gap-4" @submit.prevent="teamId && copy.start(teamId)">
        <p v-if="teams.length === 0" class="text-sm text-muted-foreground">
          You aren’t an editor in any team yet. Create a team, or ask an owner to invite you as an
          editor.
        </p>
        <fieldset v-else class="flex flex-col gap-2" :disabled="busy">
          <legend class="mb-2 text-sm font-medium">Team</legend>
          <label
            v-for="team in teams"
            :key="team.id"
            :class="
              cn(
                'flex cursor-pointer items-center gap-3 rounded-lg border bg-surface px-3.5 py-2.5 text-sm has-[:checked]:border-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
              )
            "
          >
            <input v-model="teamId" type="radio" name="copy-team" :value="team.id" />
            <span class="min-w-0 flex-1 truncate">{{ team.name }}</span>
            <RoleBadge v-if="team.role" :role="team.role" />
          </label>
        </fieldset>
        <div v-if="state.kind === 'copying'" class="flex flex-col gap-1.5">
          <div
            class="h-1.5 overflow-hidden rounded-full bg-sidebar-active"
            role="progressbar"
            aria-label="Copy progress"
            :aria-valuemin="0"
            :aria-valuemax="state.progress?.total || 1"
            :aria-valuenow="state.progress?.done ?? 0"
          >
            <div
              class="h-full rounded-full bg-brand transition-[width]"
              :style="{
                width: `${state.progress?.total ? (state.progress.done / state.progress.total) * 100 : 5}%`,
              }"
            />
          </div>
          <p class="text-sm text-muted-foreground" role="status">
            {{ progressText(state.progress) }}
          </p>
        </div>
        <FormProblem v-if="state.kind === 'choose'" :message="state.problem" />
        <DialogFooter>
          <Button type="button" variant="outline" :disabled="busy" @click="open = false">
            Cancel
          </Button>
          <Button type="submit" :disabled="busy || !teamId">
            {{ busy ? 'Copying…' : 'Copy to team' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
