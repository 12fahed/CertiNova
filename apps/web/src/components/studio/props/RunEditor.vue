<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, useId, watch } from 'vue'
import { Bold, Braces, CalendarDays, Hash, Italic, Plus } from '@lucide/vue'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import type { Field, Run, RunStyle, SystemValue } from '@certinova/render'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { canAddField, newField } from '@/lib/design/fields.ts'
import {
  insertText,
  normalizeRuns,
  rangeStyle,
  replaceRange,
  styleRange,
  SYSTEM_LABELS,
  type Chip,
  type StylePatch,
} from '@/lib/design/runs.ts'
import {
  readRuns,
  renderRuns,
  selectionOffsets,
  setSelectionOffsets,
  type Offsets,
} from '@/lib/studio/run-dom.ts'
import ColorField from './ColorField.vue'
import FontPicker from './FontPicker.vue'

/**
 * Text with field and system "chips". Type `{` (or use Insert) to add a field; select part of
 * the text to give it its own weight, slant, colour or font. `apply` returns false when the edit
 * was refused, and the editor shows the document again.
 */
const props = withDefaults(
  defineProps<{
    label: string
    runs: readonly Run[]
    fields: readonly Field[]
    apply: (runs: Run[], field?: Field) => boolean
    styles?: boolean
    system?: boolean
    disabled?: boolean
    baseWeight?: number
  }>(),
  { styles: true, system: true, disabled: false, baseWeight: 400 },
)
const emit = defineEmits<{ commit: [] }>()
const studio = useStudio()
const id = useId()
const root = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
const menuQuery = ref('')
const saved = ref<Offsets | null>(null)
const insertAt = ref<Offsets | null>(null)
const newLabel = ref('')
const newProblem = ref<string | null>(null)

const chipView = (run: Chip) => {
  if ('field' in run) {
    const field = props.fields.find((f) => f.key === run.field)
    return { label: field?.label || run.field, missing: !field }
  }
  return { label: SYSTEM_LABELS[run.system] }
}

function css(style: RunStyle | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  if (style?.color) result['color'] = style.color
  if (style?.font?.weight) result['font-weight'] = String(style.font.weight)
  if (style?.font?.italic) result['font-style'] = 'italic'
  if (style?.font?.family) result['text-decoration'] = 'underline dotted'
  return result
}

const key = (runs: readonly Run[]) => JSON.stringify(normalizeRuns(runs))

function show(runs: readonly Run[]): void {
  if (root.value) renderRuns(root.value, runs, { chip: chipView, css })
}
onMounted(() => show(props.runs))
watch(
  () => [props.runs, props.fields] as const,
  ([runs]) => {
    if (!root.value) return
    if (key(readRuns(root.value)) !== key(runs)) {
      const focused = document.activeElement === root.value
      const caret = focused ? selectionOffsets(root.value) : null
      show(runs)
      if (caret) setSelectionOffsets(root.value, caret.start, caret.end)
    }
  },
)

function commitRuns(runs: Run[], field?: Field, caret?: number): void {
  if (!props.apply(runs, field)) {
    show(props.runs)
    return
  }
  if (root.value && key(readRuns(root.value)) !== key(runs)) show(runs)
  if (caret !== undefined && root.value) {
    root.value.focus()
    setSelectionOffsets(root.value, caret)
  }
}

function onInput(): void {
  if (root.value) commitRuns(readRuns(root.value))
}

function current(): { runs: Run[]; at: Offsets } {
  const runs = root.value ? readRuns(root.value) : [...props.runs]
  const at = (root.value && selectionOffsets(root.value)) ?? saved.value ?? { start: 0, end: 0 }
  return { runs, at }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    const { runs, at } = current()
    commitRuns(
      insertText(replaceRange(runs, at.start, at.end, []), at.start, '\n'),
      undefined,
      at.start + 1,
    )
  } else if (event.key === '{') {
    event.preventDefault()
    openMenu()
  }
}

function onPaste(event: ClipboardEvent): void {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!text) return
  const { runs, at } = current()
  commitRuns(
    insertText(replaceRange(runs, at.start, at.end, []), at.start, text),
    undefined,
    at.start + text.length,
  )
}

const onSelectionChange = (): void => {
  if (!root.value) return
  const offsets = selectionOffsets(root.value)
  if (offsets) saved.value = offsets
}
document.addEventListener('selectionchange', onSelectionChange)
onScopeDispose(() => document.removeEventListener('selectionchange', onSelectionChange))

// Field menu.
function openMenu(): void {
  insertAt.value = current().at
  menuQuery.value = ''
  newLabel.value = ''
  newProblem.value = null
  menuOpen.value = true
}

const systemChoices: { value: SystemValue; icon: typeof Hash }[] = [
  { value: 'short-id', icon: Hash },
  { value: 'issue-date', icon: CalendarDays },
  { value: 'expiry-date', icon: CalendarDays },
]
const matching = computed(() => {
  const q = menuQuery.value.trim().toLowerCase()
  return props.fields.filter((f) => !q || f.label.toLowerCase().includes(q) || f.key.includes(q))
})

async function insertChip(chip: Chip, field?: Field): Promise<void> {
  menuOpen.value = false
  const runs = root.value ? readRuns(root.value) : [...props.runs]
  const at = insertAt.value ?? { start: runs.length, end: runs.length }
  await nextTick()
  commitRuns(replaceRange(runs, at.start, at.end, [chip]), field, at.start + 1)
}

function createField(): void {
  const doc = studio.session.document.value
  if (!doc) return
  const check = canAddField(doc, newLabel.value)
  if (!check.ok) {
    newProblem.value = check.reason
    return
  }
  const field = newField(doc, newLabel.value, newLabel.value.trim())
  void insertChip({ field: field.key }, field)
}

// Part styles.
const hasRange = computed(() => !!saved.value && saved.value.end > saved.value.start)
const partStyle = computed(() =>
  saved.value ? rangeStyle(props.runs, saved.value.start, saved.value.end) : {},
)
const bold = computed(() => (partStyle.value.weight ?? 0) >= 600)
const italic = computed(() => partStyle.value.italic === true)

function stylePart(patch: StylePatch): void {
  const range = saved.value
  if (!range || range.end <= range.start) return
  commitRuns(styleRange(props.runs, range.start, range.end, patch))
  if (root.value) setSelectionOffsets(root.value, range.start, range.end)
}

const toolClass =
  'flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-ink-soft hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40 aria-pressed:bg-oat aria-pressed:text-foreground'
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <span :id="`${id}-label`" class="text-[13px] font-medium">{{ label }}</span>
    <PopoverRoot v-model:open="menuOpen">
      <PopoverAnchor as-child>
        <div
          :id="`${id}-editor`"
          ref="root"
          role="textbox"
          aria-multiline="true"
          :aria-labelledby="`${id}-label`"
          :aria-describedby="`${id}-hint`"
          :contenteditable="disabled ? 'false' : 'true'"
          spellcheck="true"
          data-testid="run-editor"
          class="max-h-40 min-h-[38px] overflow-y-auto rounded-lg border border-input bg-surface px-2.5 py-2 text-sm leading-6 break-words whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-disabled:opacity-50"
          :aria-disabled="disabled ? 'true' : undefined"
          @input="onInput"
          @keydown="onKeyDown"
          @paste="onPaste"
          @blur="emit('commit')"
        />
      </PopoverAnchor>
      <PopoverPortal>
        <PopoverContent
          side="bottom"
          align="start"
          :side-offset="4"
          class="z-50 flex max-h-80 w-64 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-[0_12px_32px_-16px_rgba(20,20,19,0.35)]"
          aria-label="Insert a field"
          @close-auto-focus.prevent="root?.focus()"
        >
          <div class="border-b border-hairline p-2">
            <input
              v-model="menuQuery"
              class="h-8 w-full rounded-md border border-input bg-surface px-2 text-[13px]"
              placeholder="Find a field"
              aria-label="Find a field"
              @keydown.enter.prevent="matching[0] && insertChip({ field: matching[0].key })"
            />
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto p-1" role="menu">
            <button
              v-for="field in matching"
              :key="field.key"
              type="button"
              role="menuitem"
              class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-sand focus-visible:bg-sand focus-visible:outline-none"
              @click="insertChip({ field: field.key })"
            >
              <Braces class="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate">{{ field.label || field.key }}</span>
              <span class="truncate font-mono text-[11px] text-muted-foreground">{{
                field.sample
              }}</span>
            </button>
            <template v-if="system">
              <div
                class="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-muted-foreground uppercase"
              >
                Filled in at issue
              </div>
              <button
                v-for="choice in systemChoices"
                :key="choice.value"
                type="button"
                role="menuitem"
                class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-sand focus-visible:bg-sand focus-visible:outline-none"
                @click="insertChip({ system: choice.value })"
              >
                <component
                  :is="choice.icon"
                  class="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                {{ SYSTEM_LABELS[choice.value] }}
              </button>
            </template>
          </div>
          <form
            class="flex flex-col gap-1 border-t border-hairline p-2"
            @submit.prevent="createField"
          >
            <div class="flex gap-1.5">
              <input
                v-model="newLabel"
                class="h-8 min-w-0 flex-1 rounded-md border border-input bg-surface px-2 text-[13px]"
                placeholder="New field name"
                aria-label="New field name"
                maxlength="200"
              />
              <button
                type="submit"
                class="flex h-8 items-center gap-1 rounded-md bg-primary px-2 text-[12px] font-medium text-primary-foreground"
              >
                <Plus class="size-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
            <p v-if="newProblem" class="text-xs text-bad" role="alert">{{ newProblem }}</p>
          </form>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <div class="flex flex-wrap items-center gap-0.5">
      <button
        type="button"
        :class="toolClass"
        :disabled="disabled"
        @mousedown.prevent
        @click="openMenu"
      >
        <Braces class="size-3.5" aria-hidden="true" />
        Insert field
      </button>
      <template v-if="styles">
        <span class="mx-1 h-4 w-px bg-hairline" aria-hidden="true" />
        <button
          type="button"
          :class="toolClass"
          :disabled="disabled || !hasRange"
          :aria-pressed="hasRange && bold"
          aria-label="Bold selected text"
          title="Bold selected text"
          @mousedown.prevent
          @click="stylePart({ weight: bold ? null : Math.max(700, baseWeight) })"
        >
          <Bold class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          :class="toolClass"
          :disabled="disabled || !hasRange"
          :aria-pressed="hasRange && italic"
          aria-label="Italic selected text"
          title="Italic selected text"
          @mousedown.prevent
          @click="stylePart({ italic: italic ? null : true })"
        >
          <Italic class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          :class="toolClass"
          :disabled="disabled || !hasRange"
          @mousedown.prevent
          @click="stylePart({ color: null, family: null, weight: null, italic: null })"
        >
          Clear style
        </button>
      </template>
    </div>
    <div v-if="styles && hasRange" class="grid grid-cols-2 gap-2" data-testid="part-style">
      <ColorField
        label="Part colour"
        :value="partStyle.color ?? null"
        allow-none
        :disabled="disabled"
        @change="stylePart({ color: $event })"
      />
      <FontPicker
        label="Part font"
        :value="partStyle.family ?? null"
        allow-default
        :disabled="disabled"
        @select="stylePart({ family: $event })"
      />
    </div>
    <p :id="`${id}-hint`" class="text-xs text-muted-foreground">
      Type <kbd class="font-mono">{</kbd> to insert a field.
      <template v-if="styles">Select words to style them on their own.</template>
    </p>
  </div>
</template>
