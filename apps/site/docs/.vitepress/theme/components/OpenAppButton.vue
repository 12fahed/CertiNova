<script setup lang="ts">
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()
</script>

<template>
  <a class="cn-button cn-button--primary open-app" :href="theme.urls.app">Open the app</a>
</template>

<style scoped>
.open-app {
  height: 36px;
  margin-left: 12px;
  padding: 0 14px;
  font-size: 14px;
}

@media (max-width: 479px) {
  .open-app {
    height: 32px;
    margin-left: 4px;
    padding: 0 10px;
    font-size: 13px;
  }
}

@media (max-width: 359px) {
  .open-app {
    display: none;
  }
}
</style>
