<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { roundLength, toPt, type LengthUnit } from '@/lib/design/units.ts'

/**
 * A length in the user's unit, stored in pt. Each valid keystroke emits `change`; the parent
 * coalesces them into one undo step and seals it on `commit` (blur or Enter).
 */
const props = withDefaults(
  defineProps<{
    label: string
    pt: number
    unit: LengthUnit
    positive?: boolean
    disabled?: boolean
  }>(),
  { positive: false, disabled: false },
)
const emit = defineEmits<{ change: [pt: number]; commit: [] }>()

const id = useId()
const text = ref('')
const invalid = ref(false)
let editing = false

function show(): void {
  text.value = String(roundLength(props.pt, props.unit))
  invalid.value = false
}
watch(
  () => [props.pt, props.unit],
  () => !editing && show(),
  { immediate: true },
)

function onInput(): void {
  editing = true
  const value = Number(text.value.replace(',', '.'))
  invalid.value =
    text.value.trim() === '' || !Number.isFinite(value) || (props.positive && value <= 0)
  if (!invalid.value) emit('change', toPt(value, props.unit))
}

function onCommit(): void {
  editing = false
  show()
  emit('commit')
}
</script>

<template>
  <label :for="id" class="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
    {{ label }}
    <input
      :id="id"
      v-model="text"
      inputmode="decimal"
      autocomplete="off"
      class="h-[34px] min-w-0 rounded-[7px] border border-input bg-surface px-2 font-mono text-[13px] text-foreground disabled:opacity-50 aria-invalid:border-bad"
      :aria-invalid="invalid ? 'true' : undefined"
      :disabled="disabled"
      @input="onInput"
      @blur="onCommit"
      @keydown.enter.prevent="onCommit"
    />
  </label>
</template>
