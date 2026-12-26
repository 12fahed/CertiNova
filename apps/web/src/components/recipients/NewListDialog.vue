<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useRecipientActions } from '@/database/recipient-actions.ts'
import { useSession } from '@/database/session.ts'
import { listPath } from '@/lib/recipients/list-entry.ts'
import { projectDesigns, projectFields, type ProjectDesign } from '@/lib/recipients/list-model.ts'
import ImportDialog from './ImportDialog.vue'
import type { ImportChoice } from './types.ts'

/** P5.1–P5.3: a new list from a file, pasted rows, a Google Sheet, or empty. */
const props = defineProps<{ projectId: string }>()
const open = defineModel<boolean>('open', { required: true })

const session = useSession()
const actions = useRecipientActions()
const router = useRouter()
const designs = shallowRef<readonly ProjectDesign[]>([])
const fields = computed(() => projectFields(designs.value.map((design) => design.document)))

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    designs.value = projectDesigns(await session.db.data.designs.list(props.projectId))
  },
  { immediate: true },
)

async function submit(choice: ImportChoice): Promise<void> {
  const list =
    choice.kind === 'empty'
      ? await actions.createEmpty({
          projectId: props.projectId,
          name: choice.name,
          fields: fields.value,
        })
      : await actions.createFromImport({
          projectId: props.projectId,
          name: choice.name,
          result: choice.result,
          fields: fields.value,
        })
  await router.push(listPath(props.projectId, list.id))
}
</script>

<template>
  <ImportDialog v-model:open="open" mode="new" :fields="fields" :submit="submit" />
</template>
