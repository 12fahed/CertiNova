<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { ClipboardPaste, FilePlus2, FileSpreadsheet, Link2, Upload } from '@lucide/vue'
import type { Field } from '@certinova/render'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import type { ImportMode } from '@/composables/recipients/useRecipientList.ts'
import { useImportSource, type ImportSourceKind } from '@/composables/recipients/useImportSource.ts'
import { MAX_NAME_LENGTH } from '@/database/settings-keys.ts'
import { errorMessage } from '@/lib/errors.ts'
import type { ImportClient } from '@/lib/recipients/import-client.ts'
import { listNameFrom } from '@/lib/recipients/list-model.ts'
import { cn } from '@/lib/utils.ts'
import ImportPreview from './ImportPreview.vue'
import type { ImportChoice } from './types.ts'

/** New list (`mode: 'new'`) or "Import again" into an open list. */
const props = withDefaults(
  defineProps<{
    mode: 'new' | 'again'
    fields: readonly Field[]
    /** The open list's columns, for "Import again". */
    columns?: readonly string[]
    submit: (choice: ImportChoice) => Promise<void>
    /** Tests inject a parser and fetch. */
    client?: (() => ImportClient) | undefined
    fetch?: typeof fetch | undefined
  }>(),
  { columns: () => [], client: undefined, fetch: undefined },
)
const open = defineModel<boolean>('open', { required: true })

const id = useId()
const source = useImportSource({
  ...(props.client && { client: props.client }),
  ...(props.fetch && { fetch: props.fetch }),
})
const kind = ref<ImportSourceKind>('file')
const paste = ref('')
const link = ref('')
const name = ref('')
const nameTouched = ref(false)
const rowMode = ref<ImportMode>('replace')
const dragging = ref(false)
const pending = ref(false)
const failure = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
let pasteTimer: ReturnType<typeof setTimeout> | undefined

const tabs = computed(() =>
  (
    [
      { kind: 'file', label: 'Choose a file', icon: FileSpreadsheet },
      { kind: 'paste', label: 'Paste', icon: ClipboardPaste },
      { kind: 'sheet', label: 'Google Sheet', icon: Link2 },
      { kind: 'empty', label: 'Start empty', icon: FilePlus2 },
    ] as const
  ).filter((tab) => props.mode === 'new' || tab.kind !== 'empty'),
)

watch(kind, () => {
  source.reset()
  failure.value = null
})

const fallbackName = computed(() => {
  const meta = source.result.value?.meta
  switch (kind.value) {
    case 'paste':
      return 'Pasted list'
    case 'sheet':
      return 'Google Sheet'
    case 'empty':
      return 'Recipients'
    default:
      return listNameFrom(meta?.fileName, 'Recipients')
  }
})
watch(fallbackName, (next) => {
  if (!nameTouched.value) name.value = next
})

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    kind.value = 'file'
    paste.value = ''
    link.value = ''
    nameTouched.value = false
    rowMode.value = 'replace'
    failure.value = null
    source.reset()
    name.value = fallbackName.value
  },
  { immediate: true },
)

const manualColumns = computed(() =>
  props.fields.length > 0 ? props.fields.map((field) => field.label) : ['Name'],
)
const newColumns = computed(() => {
  const result = source.result.value
  if (props.mode !== 'again' || !result) return []
  return result.table.columns.filter((column) => !props.columns.includes(column))
})

const nameProblem = computed(() => {
  if (props.mode !== 'new') return null
  const trimmed = name.value.trim()
  if (!trimmed) return 'Enter a name.'
  if (trimmed.length > MAX_NAME_LENGTH) return `Keep it under ${MAX_NAME_LENGTH} characters.`
  return null
})
const ready = computed(
  () =>
    !pending.value &&
    !source.busy.value &&
    !nameProblem.value &&
    (kind.value === 'empty' || (source.result.value?.table.rows.length ?? 0) > 0),
)
const submitLabel = computed(() => {
  if (props.mode === 'new') return 'Create list'
  return rowMode.value === 'replace' ? 'Replace rows' : 'Add rows'
})

async function onFile(files: FileList | null | undefined): Promise<void> {
  const file = files?.[0]
  if (file) await source.readFile(file)
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  void onFile(event.dataTransfer?.files)
}

function onPaste(): void {
  clearTimeout(pasteTimer)
  pasteTimer = setTimeout(() => source.readPaste(paste.value), 200)
}

async function onSubmit(): Promise<void> {
  if (!ready.value) return
  pending.value = true
  failure.value = null
  try {
    const result = source.result.value
    await props.submit(
      kind.value === 'empty' || !result
        ? { kind: 'empty', name: name.value.trim() }
        : { kind: 'table', result, name: name.value.trim(), mode: rowMode.value },
    )
    open.value = false
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] max-w-3xl overflow-y-auto" :aria-describedby="`${id}-desc`">
      <form class="flex min-w-0 flex-col gap-4" novalidate @submit.prevent="onSubmit">
        <DialogHeader>
          <DialogTitle>{{ mode === 'new' ? 'New recipient list' : 'Import again' }}</DialogTitle>
          <DialogDescription :id="`${id}-desc`">
            Rows are read on this device and never uploaded.
          </DialogDescription>
        </DialogHeader>

        <div
          role="group"
          aria-label="Where the rows come from"
          class="flex flex-wrap gap-1 self-start rounded-[10px] bg-sand p-1"
        >
          <button
            v-for="tab in tabs"
            :key="tab.kind"
            type="button"
            :aria-pressed="kind === tab.kind"
            :class="
              cn(
                'inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[13px] font-medium text-muted-foreground',
                kind === tab.kind && 'bg-surface text-foreground shadow-sm',
              )
            "
            @click="kind = tab.kind"
          >
            <component :is="tab.icon" class="size-4" aria-hidden="true" />
            {{ tab.label }}
          </button>
        </div>

        <div
          v-if="kind === 'file'"
          :class="
            cn(
              'flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border-strong px-6 py-7 text-center',
              dragging && 'border-ring bg-brand-soft',
            )
          "
          data-testid="drop-zone"
          @dragover.prevent="dragging = true"
          @dragleave="dragging = false"
          @drop.prevent="onDrop"
        >
          <Upload class="size-6 text-ink-soft" :stroke-width="1.5" aria-hidden="true" />
          <p class="text-sm">Drop a CSV or Excel (.xlsx) file here, or</p>
          <Button type="button" variant="outline" @click="fileInput?.click()">Choose a file</Button>
          <input
            ref="fileInput"
            type="file"
            class="sr-only"
            accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label="Spreadsheet file"
            tabindex="-1"
            @change="onFile(($event.target as HTMLInputElement).files)"
          />
        </div>

        <div v-else-if="kind === 'paste'" class="flex flex-col gap-1.5">
          <label :for="`${id}-paste`" class="text-sm font-medium">
            Paste rows from a spreadsheet, or names one per line
          </label>
          <textarea
            :id="`${id}-paste`"
            v-model="paste"
            rows="7"
            class="w-full rounded-lg border border-input bg-surface p-3 font-mono text-[13px]"
            placeholder="Neha Joshi&#10;Arav Gupta"
            @input="onPaste"
          />
        </div>

        <div v-else-if="kind === 'sheet'" class="flex flex-col gap-1.5">
          <label :for="`${id}-link`" class="text-sm font-medium"
            >Link to a public Google Sheet</label
          >
          <div class="flex gap-2">
            <Input
              :id="`${id}-link`"
              v-model="link"
              type="url"
              autocomplete="off"
              placeholder="https://docs.google.com/spreadsheets/d/…"
              @keydown.enter.prevent="source.readSheetLink(link)"
            />
            <Button
              type="button"
              variant="outline"
              :disabled="!link.trim() || source.busy.value"
              @click="source.readSheetLink(link)"
            >
              Read sheet
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">
            The sheet is read straight from Google by this browser. Share it as “Anyone with the
            link”.
          </p>
        </div>

        <div v-else class="flex flex-col gap-1 rounded-xl bg-sand p-4 text-sm">
          <p>An empty list with a column for each field of the project's designs:</p>
          <p class="font-medium">{{ manualColumns.join(', ') }}</p>
        </div>

        <label
          v-if="source.sheets.value.length > 1"
          class="flex flex-wrap items-center gap-2 text-sm"
        >
          <span class="font-medium">Sheet</span>
          <select
            class="h-9 rounded-lg border border-input bg-surface px-2"
            :value="source.sheet.value ?? ''"
            @change="source.chooseSheet(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="sheet in source.sheets.value" :key="sheet.name" :value="sheet.name">
              {{ sheet.name }} ({{ sheet.rows.toLocaleString('en-US') }} rows)
            </option>
          </select>
        </label>

        <p v-if="source.busy.value" class="text-sm text-muted-foreground" role="status">Reading…</p>
        <p
          v-else-if="source.error.value"
          class="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad"
          role="alert"
        >
          {{ source.error.value }}
        </p>
        <ImportPreview
          v-if="source.result.value && kind !== 'empty'"
          :result="source.result.value"
          @header="source.setHeader"
        />

        <fieldset
          v-if="mode === 'again' && source.result.value"
          class="flex flex-col gap-1.5 text-sm"
        >
          <legend class="mb-1 font-medium">Rows already in the list</legend>
          <label class="flex items-center gap-2">
            <input v-model="rowMode" type="radio" value="replace" :name="`${id}-mode`" />
            Replace them with these rows
          </label>
          <label class="flex items-center gap-2">
            <input v-model="rowMode" type="radio" value="append" :name="`${id}-mode`" />
            Keep them and add these rows to the end
          </label>
          <p v-if="newColumns.length > 0" class="text-muted-foreground">
            New columns: {{ newColumns.join(', ') }}
          </p>
        </fieldset>

        <div v-if="mode === 'new'" class="flex flex-col gap-1.5">
          <label :for="`${id}-name`" class="text-sm font-medium">List name</label>
          <Input
            :id="`${id}-name`"
            v-model="name"
            autocomplete="off"
            :maxlength="MAX_NAME_LENGTH + 1"
            :aria-invalid="nameTouched && nameProblem ? 'true' : undefined"
            @input="nameTouched = true"
          />
          <p v-if="nameTouched && nameProblem" class="text-sm text-bad" role="alert">
            {{ nameProblem }}
          </p>
        </div>

        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="!ready">{{ submitLabel }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
