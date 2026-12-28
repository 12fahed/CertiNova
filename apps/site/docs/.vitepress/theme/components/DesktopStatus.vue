<script setup lang="ts">
import { useData } from 'vitepress'
import { desktop } from '../../data/desktop.ts'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()
const releases = `${theme.value.urls.github}/releases`
</script>

<template>
  <div class="status" :class="{ released: desktop.released }">
    <template v-if="desktop.released">
      <p class="title">Download CertiNova for {{ desktop.platforms.join(' or ') }}</p>
      <p>Every release, with its notes and checksums, is on GitHub.</p>
      <a class="cn-button cn-button--primary" :href="`${releases}/latest`">
        Download the latest release
      </a>
    </template>
    <template v-else>
      <p class="title">Coming after the web launch</p>
      <p>
        The desktop app isn’t out yet. Watch the GitHub Releases page to hear when it is. Until
        then, the web app makes the same plain certificates in your browser.
      </p>
      <div class="actions">
        <a class="cn-button cn-button--primary" :href="releases">Watch GitHub Releases</a>
        <a class="cn-button cn-button--outline" :href="theme.urls.app">Open the web app</a>
      </div>
    </template>
  </div>
</template>

<style scoped>
.status {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 24px 0 32px;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--sand);
}

.status p {
  margin: 0;
  line-height: 1.55;
}

.title {
  font-family: var(--cn-font-serif);
  font-size: 22px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.status .cn-button {
  align-self: flex-start;
}
</style>
