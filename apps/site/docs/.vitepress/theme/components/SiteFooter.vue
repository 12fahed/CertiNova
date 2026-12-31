<script setup lang="ts">
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()
</script>

<template>
  <footer class="site-footer">
    <div class="inner">
      <p>CertiNova is open source under AGPL-3.0.</p>
      <nav aria-label="Footer">
        <a href="/guide/getting-started">Docs</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/accessibility">Accessibility</a>
        <a href="/changelog">Changelog</a>
        <a :href="theme.urls.github">GitHub</a>
      </nav>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  border-top: 1px solid var(--hairline);
  background: var(--background);
}

.inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  max-width: var(--cn-content-width);
  margin: 0 auto;
  padding: 28px 24px;
  color: var(--muted-text);
  font-size: 14px;
}

nav {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}

a {
  color: var(--muted-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

a:hover {
  color: var(--foreground);
}
</style>
