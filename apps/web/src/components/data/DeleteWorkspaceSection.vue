<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Trash2 } from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useSession } from '@/database/session.ts'
import DataSection from './DataSection.vue'

const session = useSession()
const router = useRouter()
const open = ref(false)

async function remove(): Promise<void> {
  const id = session.workspaceId.value
  if (!id) return
  await session.deleteWorkspace(id)
  await router.push('/')
}
</script>

<template>
  <DataSection title="Delete this workspace" tone="danger">
    <p class="text-sm text-ink-soft">
      Removes “{{ session.workspace.value?.name }}” and every project, design, recipient list and
      batch in it from this device. Export a backup first if you may need them.
    </p>
    <Button variant="destructive" class="self-start" @click="open = true">
      <Trash2 aria-hidden="true" />
      Delete workspace
    </Button>
    <ConfirmDialog
      v-model:open="open"
      title="Delete this workspace?"
      :description="`“${session.workspace.value?.name}” and everything in it will be removed from this device. This cannot be undone.`"
      confirm-label="Delete workspace"
      :type-to-confirm="session.workspace.value?.name"
      :confirm="remove"
    />
  </DataSection>
</template>
