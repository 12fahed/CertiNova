<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import { Download, Upload } from '@lucide/vue'
import { BACKUP_EXTENSION, BACKUP_MIME } from '@certinova/storage'
import { Button } from '@/components/ui/button/index.ts'
import { useFileSaver } from '@/composables/useFileSaver.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { isoDay, plural, slugify } from '@/lib/format.ts'
import DataSection from './DataSection.vue'

const session = useSession()
const saveFile = useFileSaver()
const fileInput = useTemplateRef<HTMLInputElement>('file')
const busy = ref<'export' | 'import' | null>(null)
const message = ref<{ tone: 'good' | 'bad'; text: string } | null>(null)

async function exportBackup(): Promise<void> {
  const workspace = session.workspace.value
  if (!workspace || busy.value) return
  busy.value = 'export'
  message.value = null
  try {
    const bytes = await session.db.local.backup.exportWorkspace(workspace.id)
    const filename = `${slugify(workspace.name)}-${isoDay()}${BACKUP_EXTENSION}`
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: BACKUP_MIME })
    const saved = await saveFile(blob, filename)
    message.value = saved ? { tone: 'good', text: `Saved ${saved}.` } : null
  } catch (error) {
    message.value = { tone: 'bad', text: errorMessage(error) }
  } finally {
    busy.value = null
  }
}

async function importBackup(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  busy.value = 'import'
  message.value = null
  try {
    const result = await session.importBackup(file)
    const name = session.workspace.value?.name ?? 'the workspace'
    const projects = plural(result.counts.projects ?? 0, 'project')
    message.value = {
      tone: 'good',
      text: result.remapped
        ? `Imported “${name}” as a copy, because this device already has that workspace. ${projects}. It is open now.`
        : `Imported “${name}” with ${projects}. It is open now.`,
    }
  } catch (error) {
    message.value = { tone: 'bad', text: errorMessage(error) }
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <DataSection title="Backups">
    <p class="text-sm text-muted-foreground">
      Save the open workspace, “{{ session.workspace.value?.name }}”, to one
      {{ BACKUP_EXTENSION }} file, or bring a backup into this device. Backups are not encrypted:
      keep them somewhere safe.
    </p>
    <div class="flex flex-wrap gap-2">
      <Button variant="outline" :disabled="busy !== null" @click="exportBackup">
        <Download aria-hidden="true" />
        {{ busy === 'export' ? 'Exporting…' : 'Export a backup' }}
      </Button>
      <Button variant="outline" :disabled="busy !== null" @click="fileInput?.click()">
        <Upload aria-hidden="true" />
        {{ busy === 'import' ? 'Importing…' : 'Import a backup' }}
      </Button>
      <input
        ref="file"
        type="file"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        :accept="`${BACKUP_EXTENSION},${BACKUP_MIME}`"
        data-testid="backup-file"
        @change="importBackup"
      />
    </div>
    <p
      v-if="message"
      :class="['text-sm', message.tone === 'good' ? 'text-good' : 'text-bad']"
      role="status"
    >
      {{ message.text }}
    </p>
  </DataSection>
</template>
