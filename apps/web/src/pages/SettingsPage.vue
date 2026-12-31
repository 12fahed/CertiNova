<script setup lang="ts">
import { ref, watch } from 'vue'
import { Monitor, Moon, Sun } from '@lucide/vue'
import DiagnosticReport from '@/components/common/DiagnosticReport.vue'
import AccountSection from '@/components/settings/AccountSection.vue'
import UpdatesSection from '@/components/settings/UpdatesSection.vue'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import {
  getColorSchemePreference,
  setColorSchemePreference,
  type ColorSchemePreference,
} from '@/lib/color-scheme.ts'
import { cn } from '@/lib/utils.ts'

const capabilities = useCapabilities()
const scheme = ref<ColorSchemePreference>(getColorSchemePreference())
watch(scheme, setColorSchemePreference)

const schemes = [
  { value: 'system', label: 'Match system', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-8">
    <h1 class="text-[34px] leading-tight font-normal">Settings</h1>

    <AccountSection v-if="capabilities.signIn" />

    <section class="flex flex-col gap-3" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" class="text-xl font-medium">Appearance</h2>
      <fieldset class="flex flex-wrap gap-2">
        <legend class="sr-only">Colour theme</legend>
        <label
          v-for="option in schemes"
          :key="option.value"
          :class="
            cn(
              'flex cursor-pointer items-center gap-2 rounded-lg border bg-surface px-3.5 py-2.5 text-sm has-[:checked]:border-foreground has-[:checked]:font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
            )
          "
        >
          <input
            v-model="scheme"
            type="radio"
            name="scheme"
            :value="option.value"
            class="sr-only"
          />
          <component :is="option.icon" class="size-4" aria-hidden="true" />
          {{ option.label }}
        </label>
      </fieldset>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="app-heading">
      <h2 id="app-heading" class="text-xl font-medium">This app</h2>
      <dl
        class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border bg-surface p-5 text-sm"
      >
        <dt class="text-muted-foreground">Platform</dt>
        <dd>{{ capabilities.platform === 'desktop' ? 'Desktop app' : 'Web app' }}</dd>
        <dt class="text-muted-foreground">Certificates</dt>
        <dd>
          {{
            capabilities.verifiableCertificates
              ? 'Verifiable'
              : capabilities.platform === 'desktop'
                ? 'Plain, without verification. Use the web app for verifiable certificates.'
                : 'Plain, without verification'
          }}
        </dd>
        <dt class="text-muted-foreground">Export</dt>
        <dd>{{ capabilities.exportToFolder ? 'Straight to a folder' : 'Browser downloads' }}</dd>
        <dt class="text-muted-foreground">Fonts</dt>
        <dd>{{ capabilities.systemFonts ? 'Uploaded and installed fonts' : 'Uploaded fonts' }}</dd>
      </dl>
    </section>

    <UpdatesSection v-if="capabilities.updates" />

    <section class="flex flex-col gap-3" aria-labelledby="help-heading">
      <h2 id="help-heading" class="text-xl font-medium">Help</h2>
      <div class="flex flex-wrap items-center gap-3 rounded-xl border bg-surface p-5 text-sm">
        <p class="flex-1 text-ink-soft">
          Something not working? Add a diagnostic report to your bug report. You see all of it
          before it is copied.
        </p>
        <DiagnosticReport />
      </div>
    </section>
  </div>
</template>
