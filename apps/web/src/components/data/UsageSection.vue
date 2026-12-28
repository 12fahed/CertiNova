<script setup lang="ts">
import DataSection from './DataSection.vue'

// Keep in step with apps/site/docs/privacy/usage.md and the Worker's /v1/events schema.
const usageFields = [
  ['Event ID', 'A random ID for each event, so a resent event is counted once.'],
  ['Kind', '“Generate” when you export certificates, “app opened” at most once a day.'],
  ['Count', 'How many certificates the export made. Generate only.'],
  ['Format', 'PDF files, one combined PDF or PNG images. Generate only.'],
  ['Platform', 'Web or desktop.'],
  ['OS family', 'Windows, macOS, Linux, Android, iOS, ChromeOS or other. Never the version.'],
  ['App version', 'Which releases are in use, so we know where to focus fixes.'],
  [
    'Install ID',
    'A random ID made the first time CertiNova opens here. It is not linked to you, your account or your team, and backups leave it out.',
  ],
  ['Time', 'When it happened.'],
] as const
</script>

<template>
  <DataSection id="what-we-count" title="What we count" class="scroll-mt-6">
    <p class="text-sm text-muted-foreground">
      CertiNova counts certificates generated and app opens, anonymously. Each event holds only the
      fields below: never names, emails, recipient data, project titles, designs or account IDs.
    </p>
    <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]" data-testid="usage-fields">
      <template v-for="[field, why] in usageFields" :key="field">
        <dt class="font-medium">{{ field }}</dt>
        <dd class="text-muted-foreground">{{ why }}</dd>
      </template>
    </dl>
    <p class="text-sm text-muted-foreground">
      The server does not store IP addresses. It keeps each event for 12 months and daily totals for
      good. Counting is always on; if a firewall blocks it, CertiNova works the same.
    </p>
  </DataSection>
</template>
