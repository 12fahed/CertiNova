<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import { injectLeaveGuard } from '@/composables/useLeaveGuard.ts'
import { useNoticeSpace } from '@/composables/useNoticeSpace.ts'
import { useUpdates } from '@/composables/useUpdates.ts'
import { useUsage } from '@/composables/useUsage.ts'
import { formatBytes } from '@/lib/format.ts'

/** A newer version was found. Nothing is downloaded until the person clicks Install. */
const updates = useUpdates()
const usage = useUsage()
const guard = injectLeaveGuard()

const state = computed(() => updates?.state.value ?? { kind: 'idle' as const })
const update = computed(() => ('update' in state.value ? state.value.update : null))
// After the first-run usage notice, which sits in the same place.
const visible = computed(
  () => !!updates?.noticeOpen.value && update.value !== null && !usage?.noticeVisible.value,
)

const percent = computed(() => {
  const s = state.value
  if (s.kind !== 'downloading' || !s.progress.total) return null
  return Math.min(100, Math.round((s.progress.downloaded / s.progress.total) * 100))
})

const downloaded = computed(() => {
  const s = state.value
  if (s.kind !== 'downloading') return ''
  const done = formatBytes(s.progress.downloaded, 'en-US')
  return s.progress.total ? `${done} of ${formatBytes(s.progress.total, 'en-US')}` : done
})

/** Restarting, or installing where the app exits for it, ends a running batch: ask first. */
async function mayLeave(): Promise<boolean> {
  const blocker = guard.current()
  if (!blocker) return true
  if (!(await guard.confirm(blocker))) return false
  await blocker.onLeave?.()
  return true
}

async function install(): Promise<void> {
  if (update.value?.exitsToInstall && !(await mayLeave())) return
  await updates?.install()
}

async function restart(): Promise<void> {
  if (await mayLeave()) await updates?.restart()
}

const notice = useTemplateRef<HTMLElement>('notice')
useNoticeSpace(notice, '--update-notice-space')
</script>

<template>
  <aside
    v-if="visible && update"
    ref="notice"
    aria-labelledby="update-title"
    class="fixed inset-x-3 bottom-3 z-40 flex flex-col gap-3 rounded-xl border bg-surface p-4 text-sm shadow-lg sm:right-4 sm:left-auto sm:w-md"
    data-testid="update-notice"
  >
    <div>
      <h2 id="update-title" class="font-medium">
        {{
          state.kind === 'installed'
            ? `CertiNova ${update.version} is installed`
            : `CertiNova ${update.version} is available`
        }}
      </h2>
      <p class="text-muted-foreground">
        {{
          state.kind === 'installed'
            ? 'Restart CertiNova to use it.'
            : `You have ${update.currentVersion}.`
        }}
      </p>
    </div>

    <!-- Plain text: release notes are never rendered as HTML. -->
    <p
      v-if="update.notes && state.kind !== 'installed'"
      class="max-h-48 overflow-y-auto rounded-lg bg-sand/50 p-3 text-[13px] whitespace-pre-line"
      data-testid="update-notes"
      tabindex="0"
      aria-label="Release notes"
    >
      {{ update.notes }}
    </p>

    <div v-if="state.kind === 'downloading'" class="flex flex-col gap-1.5">
      <div
        role="progressbar"
        aria-label="Downloading the update"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent ?? undefined"
        :aria-valuetext="downloaded"
        class="h-2 overflow-hidden rounded-full bg-sand"
      >
        <div
          class="h-full rounded-full bg-brand transition-[width]"
          :style="{ width: `${percent ?? 0}%` }"
        />
      </div>
      <p class="text-[13px] text-muted-foreground" role="status">Downloading… {{ downloaded }}</p>
    </div>

    <p v-if="state.kind === 'install-failed'" class="text-destructive" role="alert">
      The update could not be installed: {{ state.message }}
    </p>

    <p v-if="update.install === 'release-page'" class="text-[13px] text-muted-foreground">
      Your system's package manager installed this copy. Download the new version from the release
      page.
    </p>

    <div class="flex flex-wrap justify-end gap-2">
      <Button
        v-if="state.kind !== 'downloading'"
        variant="ghost"
        size="sm"
        @click="updates?.dismiss()"
      >
        Later
      </Button>
      <Button v-if="state.kind === 'installed'" size="sm" @click="restart">Restart now</Button>
      <Button
        v-else-if="update.install === 'release-page'"
        size="sm"
        @click="updates?.openReleasePage()"
      >
        Open release page
      </Button>
      <Button v-else size="sm" :disabled="state.kind === 'downloading'" @click="install">
        {{ state.kind === 'install-failed' ? 'Try again' : 'Install' }}
      </Button>
    </div>
  </aside>
</template>
