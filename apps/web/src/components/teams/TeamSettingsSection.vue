<script setup lang="ts">
import { ref } from 'vue'
import { Pencil, Trash2 } from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import NameDialog from '@/components/common/NameDialog.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Button } from '@/components/ui/button/index.ts'

/** Rename (owners and admins) and delete (owners, typing the name). */
defineProps<{
  name: string
  canRename: boolean
  canDelete: boolean
  rename: (name: string) => Promise<unknown>
  remove: () => Promise<void>
}>()
const renaming = ref(false)
const deleting = ref(false)
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="team-settings-heading">
    <SectionHeading variant="serif"><span id="team-settings-heading">Team</span></SectionHeading>
    <div class="flex flex-col gap-4 rounded-xl border bg-surface p-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-medium">Name</span>
          <span class="truncate text-sm text-muted-foreground">{{ name }}</span>
        </div>
        <Button v-if="canRename" variant="outline" size="sm" @click="renaming = true">
          <Pencil aria-hidden="true" />
          Rename
        </Button>
      </div>
      <div v-if="canDelete" class="flex flex-wrap items-center gap-3 border-t border-hairline pt-4">
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-medium">Delete this team</span>
          <span class="text-sm text-muted-foreground">
            Removes every project, design, list, batch and file in it, for everyone.
          </span>
        </div>
        <Button variant="destructive" size="sm" @click="deleting = true">
          <Trash2 aria-hidden="true" />
          Delete team
        </Button>
      </div>
    </div>
    <NameDialog
      v-model:open="renaming"
      title="Rename team"
      label="Team name"
      submit-label="Rename"
      :initial="name"
      :submit="async (next) => void (await rename(next))"
    />
    <ConfirmDialog
      v-model:open="deleting"
      title="Delete this team?"
      :description="`“${name}” and everything in it will be deleted for every member. This cannot be undone.`"
      confirm-label="Delete team"
      :type-to-confirm="name"
      :confirm="remove"
    />
  </section>
</template>
