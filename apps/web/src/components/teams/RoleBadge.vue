<script setup lang="ts">
import type { TeamRole } from '@certinova/storage'
import { Badge } from '@/components/ui/badge/index.ts'
import { roleLabels, roleTones } from '@/lib/teams/roles.ts'

defineProps<{ role: TeamRole }>()
</script>

<template>
  <Badge :tone="roleTones[role]">{{ roleLabels[role] }}</Badge>
</template>
