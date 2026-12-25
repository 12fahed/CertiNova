<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { ReadyDatabase } from '@certinova/storage/web'
import {
  createWorkspaceDialogs,
  provideWorkspaceDialogs,
} from '@/composables/useWorkspaceDialogs.ts'
import { createWorkspaceContents, provideWorkspaceContents } from '@/database/contents.ts'
import { createSession, provideSession, type SessionDatabase } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import DatabaseLoading from './DatabaseLoading.vue'

/** Everything below needs an open database: the session, shared contents and dialogs. */
const props = defineProps<{ db: ReadyDatabase | SessionDatabase }>()

const session = createSession(props.db)
provideSession(session)
provideWorkspaceContents(createWorkspaceContents(session))
provideWorkspaceDialogs(createWorkspaceDialogs())

const ready = ref(false)
const failure = ref<string | null>(null)

onMounted(async () => {
  try {
    await session.init()
    ready.value = true
  } catch (error) {
    failure.value = errorMessage(error)
  }
})
</script>

<template>
  <slot v-if="ready" />
  <DatabaseLoading v-else :failure="failure" />
</template>
