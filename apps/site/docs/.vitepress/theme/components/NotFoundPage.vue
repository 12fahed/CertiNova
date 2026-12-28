<script setup lang="ts">
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()
</script>

<template>
  <main id="main" class="not-found">
    <p class="code">404</p>
    <h1>This page isn’t here</h1>
    <p class="lead">
      The link may be old, or the page may have moved. If you came to check a certificate, open the
      verify page instead.
    </p>
    <div class="actions">
      <a class="cn-button cn-button--primary" href="/">Go to the home page</a>
      <a class="cn-button cn-button--outline" href="/guide/getting-started">Read the docs</a>
      <a class="cn-button cn-button--outline" :href="theme.urls.verify">Verify a certificate</a>
    </div>
  </main>
</template>

<style scoped>
.not-found {
  max-width: 640px;
  margin: 0 auto;
  padding: 96px 24px 120px;
  text-align: center;
}

.code {
  color: var(--brand-ink);
  font-family: var(--cn-font-mono);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.1em;
}

h1 {
  margin-top: 12px;
  font-family: var(--cn-font-serif);
  font-size: 40px;
  font-weight: 400;
  line-height: 1.15;
}

.lead {
  margin-top: 16px;
  color: var(--muted-text);
  font-size: 17px;
  line-height: 1.55;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 32px;
}
</style>
