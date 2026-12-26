<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button/index.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { listEntryTarget } from '@/lib/recipients/list-entry.ts'

/** `/projects/:id/recipients`: forwards to a list, or to the project page to start one. */
const route = useRoute()
const router = useRouter()
const session = useSession()
const failure = ref<string | null>(null)
const projectId = String(route.params['projectId'] ?? '')

onMounted(async () => {
  try {
    const lists = await session.db.data.recipients.lists(projectId)
    const requested = typeof route.query['list'] === 'string' ? route.query['list'] : null
    await router.replace(listEntryTarget(projectId, lists, requested))
  } catch (error) {
    failure.value = errorMessage(error)
  }
})
</script>

<template>
  <div class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
    <template v-if="failure">
      <p class="text-sm text-bad" role="alert">{{ failure }}</p>
      <Button as-child variant="outline">
        <RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink>
      </Button>
    </template>
    <p v-else class="text-sm text-muted-foreground" role="status">Opening the recipients…</p>
  </div>
</template>
