<script setup lang="ts">
import { useData } from 'vitepress'
import { data as releases } from '../../data/changelog.data.ts'
import type { ThemeConfig } from '../types.ts'

const { theme } = useData<ThemeConfig>()

const platformLabel = (platforms: readonly string[]) =>
  platforms.map((p) => (p === 'web' ? 'Web' : 'Desktop')).join(' and ')
</script>

<template>
  <div class="changelog">
    <p v-if="releases.length === 0" class="empty">
      No releases yet. The first web release is on its way. Watch
      <a :href="`${theme.urls.github}/releases`">GitHub Releases</a> or subscribe to the
      <a href="/changelog.xml" target="_self">feed</a> to hear when it’s out.
    </p>
    <section
      v-for="release in releases"
      :id="release.anchor"
      :key="release.version"
      class="release"
      :aria-labelledby="`${release.anchor}-title`"
    >
      <h2 :id="`${release.anchor}-title`">
        <a
          class="header-anchor"
          :href="`#${release.anchor}`"
          :aria-label="`Link to ${release.version}`"
          >&#8203;</a
        >
        {{ release.version }}
        <Badge v-if="release.draft" type="warning" text="Draft, not released" />
      </h2>
      <p class="meta">
        <time :datetime="release.date">{{ release.dateLabel }}</time>
        · {{ platformLabel(release.platforms) }}
      </p>
      <ul v-if="release.highlights.length" class="highlights">
        <li v-for="item in release.highlights" :key="item">{{ item }}</li>
      </ul>
      <!-- eslint-disable-next-line vue/no-v-html -- release notes are our own Markdown, rendered at build -->
      <div class="body" v-html="release.html" />
    </section>
  </div>
</template>

<style scoped>
.release {
  padding-bottom: 8px;
  border-bottom: 1px solid var(--hairline);
}

.meta {
  margin-top: 4px;
  color: var(--muted-text);
}

.highlights {
  padding: 12px 16px 12px 36px;
  border-radius: 10px;
  background: var(--sand);
}

.empty {
  padding: 20px;
  border-radius: 12px;
  background: var(--sand);
}

/* The link colour is under 4.5:1 on sand. */
.empty a {
  color: var(--brand-ink);
}
</style>
