<script setup lang="ts">
import { desktop } from '../../data/desktop.ts'
</script>

<template>
  <Badge v-if="!desktop.released" type="info" text="When it’s released" />
</template>
