<script setup lang="ts">
import { useId } from 'vue'
import { Input } from '@/components/ui/input/index.ts'

/** A labelled input with its hint and error wired up for screen readers. */
withDefaults(
  defineProps<{
    label: string
    type?: string
    autocomplete?: string | undefined
    inputmode?: 'text' | 'email' | 'numeric' | undefined
    error?: string | null | undefined
    hint?: string | undefined
    disabled?: boolean
    maxlength?: number | undefined
  }>(),
  {
    type: 'text',
    autocomplete: undefined,
    inputmode: undefined,
    error: null,
    hint: undefined,
    disabled: false,
    maxlength: undefined,
  },
)
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: [] }>()
const id = useId()
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium">{{ label }}</label>
    <Input
      :id="id"
      v-model="model"
      :type="type"
      :autocomplete="autocomplete"
      :inputmode="inputmode"
      :disabled="disabled"
      :maxlength="maxlength"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="
        [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') ||
        undefined
      "
      @blur="emit('blur')"
    />
    <p v-if="hint" :id="`${id}-hint`" class="text-xs text-muted-foreground">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="text-sm text-bad">{{ error }}</p>
  </div>
</template>
