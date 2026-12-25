<script setup lang="ts">
import DataSection from './DataSection.vue'

const usageFields = [
  ['Event ID and time', 'To drop duplicates.'],
  ['Kind and count', 'How many certificates were made, or that the app was opened.'],
  ['Format', 'Which export formats people use.'],
  ['Platform, OS family and app version', 'Where to focus fixes and support.'],
  ['Install ID', 'A random ID made on first run, to count installs, not people.'],
] as const
</script>

<template>
  <DataSection title="What we count">
    <p class="text-sm text-muted-foreground">
      The app sends an anonymous count when you export certificates and once a day when you open it.
      It never holds names, emails, project titles or designs.
    </p>
    <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      <template v-for="[field, why] in usageFields" :key="field">
        <dt class="font-medium">{{ field }}</dt>
        <dd class="text-muted-foreground">{{ why }}</dd>
      </template>
    </dl>
  </DataSection>
</template>
