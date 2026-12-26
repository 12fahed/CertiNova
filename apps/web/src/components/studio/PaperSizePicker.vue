<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Input } from '@/components/ui/input/index.ts'
import {
  describePageSize,
  PAGE_SIDE_MM,
  PAPER_PRESETS,
  paperLabel,
  resolvePaper,
  type PageSize,
} from '@/lib/design/paper.ts'
import type { TemplatePageChoice } from '@/lib/templates/template.ts'
import { cn } from '@/lib/utils.ts'

/** Page size options: paper presets, custom mm, and optionally "match image" or "keep". */
const props = withDefaults(
  defineProps<{
    /** Shown under "Match image" when given. */
    matchNote?: string | undefined
    /** Offers "Keep the current size" when given. */
    keepSize?: PageSize | undefined
    legend?: string
  }>(),
  { matchNote: undefined, keepSize: undefined, legend: 'Page size' },
)
const choice = defineModel<TemplatePageChoice>({ required: true })

const id = useId()
const widthMm = ref(297)
const heightMm = ref(210)

type Key = string
const keyOf = (value: TemplatePageChoice): Key =>
  value.kind === 'paper' ? `${value.paper}-${value.orientation}` : value.kind

const options = computed(() => [
  ...(props.keepSize
    ? [{ key: 'keep', label: 'Keep the current size', note: describePageSize(props.keepSize) }]
    : []),
  ...(props.matchNote ? [{ key: 'match', label: 'Match the image', note: props.matchNote }] : []),
  ...PAPER_PRESETS.map((preset) => ({
    key: `${preset.paper}-${preset.orientation}`,
    label: paperLabel(preset.paper, preset.orientation),
    note: '',
  })),
  { key: 'custom', label: 'Custom size', note: '' },
])

const selected = computed(() => keyOf(choice.value))

function pick(key: Key): void {
  if (key === 'keep' && props.keepSize) choice.value = { kind: 'keep', size: props.keepSize }
  else if (key === 'match') choice.value = { kind: 'match' }
  else if (key === 'custom')
    choice.value = { kind: 'custom', widthMm: widthMm.value, heightMm: heightMm.value }
  else {
    const preset = PAPER_PRESETS.find((p) => `${p.paper}-${p.orientation}` === key)
    if (preset) choice.value = { kind: 'paper', ...preset }
  }
}

watch([widthMm, heightMm], () => {
  if (choice.value.kind === 'custom') pick('custom')
})

const customProblem = computed(() => {
  if (choice.value.kind !== 'custom') return null
  const result = resolvePaper(choice.value)
  return result.ok ? null : result.message
})
</script>

<template>
  <fieldset class="flex flex-col gap-2">
    <legend class="mb-2 text-sm font-medium">{{ legend }}</legend>
    <div class="grid grid-cols-[repeat(auto-fill,minmax(min(160px,100%),1fr))] gap-2">
      <label
        v-for="option in options"
        :key="option.key"
        :class="
          cn(
            'flex cursor-pointer flex-col gap-0.5 rounded-lg border px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
            selected === option.key ? 'border-foreground bg-sand' : 'hover:border-border-strong',
            option.note && 'col-span-full',
          )
        "
      >
        <span class="flex items-center gap-2">
          <input
            type="radio"
            class="accent-foreground"
            :name="id"
            :value="option.key"
            :checked="selected === option.key"
            @change="pick(option.key)"
          />
          <span class="font-medium">{{ option.label }}</span>
        </span>
        <span v-if="option.note" class="pl-6 text-xs text-muted-foreground">{{ option.note }}</span>
      </label>
    </div>
    <div v-if="choice.kind === 'custom'" class="flex flex-wrap items-end gap-3 pt-1">
      <label class="flex flex-col gap-1 text-sm">
        Width (mm)
        <Input
          v-model.number="widthMm"
          type="number"
          class="w-28"
          :min="PAGE_SIDE_MM.min"
          :max="PAGE_SIDE_MM.max"
          step="1"
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Height (mm)
        <Input
          v-model.number="heightMm"
          type="number"
          class="w-28"
          :min="PAGE_SIDE_MM.min"
          :max="PAGE_SIDE_MM.max"
          step="1"
        />
      </label>
      <p v-if="customProblem" class="text-sm text-bad" role="alert">{{ customProblem }}</p>
    </div>
  </fieldset>
</template>
