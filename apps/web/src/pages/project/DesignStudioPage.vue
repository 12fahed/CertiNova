<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import DesignStudio from '@/components/studio/DesignStudio.vue'

const route = useRoute()
const projectId = computed(() => String(route.params['projectId'] ?? ''))
const designId = computed(() => String(route.params['designId'] ?? ''))
</script>

<template>
  <DesignStudio :key="designId" :project-id="projectId" :design-id="designId" />
</template>
