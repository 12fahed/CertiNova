<script setup lang="ts">
import { ref, useId, watch } from 'vue'

/**
 * A number with an optional unit suffix. Each valid keystroke emits `change`; `commit` on blur or
 * Enter ends the undo step. Values outside `min`–`max` are marked invalid and not emitted.
 */
const props = withDefaults(
  defineProps<{
    label: string
    value: number
    suffix?: string
    min?: number
    max?: number
    decimals?: number
    disabled?: boolean
    integer?: boolean
  }>(),
  { suffix: '', min: -Infinity, max: Infinity, decimals: 2, disabled: false, integer: false },
)
const emit = defineEmits<{ change: [value: number]; commit: [] }>()

const id = useId()
const text = ref('')
const invalid = ref(false)
let editing = false

function show(): void {
  const factor = 10 ** props.decimals
  text.value = String(Math.round(props.value * factor) / factor)
  invalid.value = false
}
watch(
  () => props.value,
  () => !editing && show(),
  { immediate: true },
)

function onInput(): void {
  editing = true
  const value = Number(text.value.replace(',', '.'))
  invalid.value =
    text.value.trim() === '' ||
    !Number.isFinite(value) ||
    value < props.min ||
    value > props.max ||
    (props.integer && !Number.isInteger(value))
  if (!invalid.value) emit('change', value)
}

function onCommit(): void {
  editing = false
  show()
  emit('commit')
}

function step(event: KeyboardEvent, direction: 1 | -1): void {
  event.preventDefault()
  const amount = (event.shiftKey ? 10 : 1) * direction
  const next = Math.min(props.max, Math.max(props.min, props.value + amount))
  emit('change', next)
  text.value = String(next)
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
    <label :for="id">{{ label }}</label>
    <span class="relative flex">
      <input
        :id="id"
        v-model="text"
        inputmode="decimal"
        autocomplete="off"
        class="h-[34px] w-full min-w-0 rounded-[7px] border border-input bg-surface px-2 font-mono text-[13px] text-foreground disabled:opacity-50 aria-invalid:border-bad"
        :class="suffix && 'pr-7'"
        :aria-invalid="invalid ? 'true' : undefined"
        :disabled="disabled"
        @input="onInput"
        @blur="onCommit"
        @keydown.enter.prevent="onCommit"
        @keydown.up="step($event, 1)"
        @keydown.down="step($event, -1)"
      />
      <span
        v-if="suffix"
        class="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground"
        aria-hidden="true"
      >
        {{ suffix }}
      </span>
    </span>
  </div>
</template>
