<script setup lang="ts">
import { computed } from 'vue'
import { useDatabaseContext } from '@/database/database.ts'
import DatabaseBusy from './DatabaseBusy.vue'
import DatabaseLoading from './DatabaseLoading.vue'
import SessionProvider from './SessionProvider.vue'

/** Renders the app only while this tab holds an open database. */
const { state } = useDatabaseContext()
const current = computed(() => state.value)
</script>

<template>
  <SessionProvider v-if="current.status === 'ready'" :db="current.db">
    <slot />
  </SessionProvider>
  <DatabaseBusy
    v-else-if="current.status === 'busy'"
    :cause="current.cause"
    :take-over="current.takeOver"
  />
  <DatabaseLoading v-else-if="current.status === 'opening'" />
</template>
