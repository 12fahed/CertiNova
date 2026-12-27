<script setup lang="ts">
import { useId } from 'vue'

/** The file name pattern, a live example, and a hint for tokens that are not fields. */
defineProps<{
  example: string
  unknown: readonly string[]
  extension: string
  /** A field key to suggest, besides the name. */
  field?: string | null
  disabled?: boolean
}>()
const pattern = defineModel<string>({ required: true })
const id = useId()
const braced = (key: string) => '{' + key + '}'
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="text-[13px] font-medium">File names</label>
    <div
      class="flex h-10 items-center rounded-lg border border-input bg-surface pr-3 focus-within:outline-2 focus-within:outline-ring"
    >
      <input
        :id="id"
        v-model="pattern"
        :disabled="disabled"
        :aria-describedby="`${id}-example ${id}-hint`"
        spellcheck="false"
        autocomplete="off"
        class="h-full min-w-0 flex-1 rounded-lg bg-transparent px-3 font-mono text-sm outline-none"
      />
      <span class="font-mono text-sm text-muted-foreground" aria-hidden="true"
        >.{{ extension }}</span
      >
    </div>
    <p :id="`${id}-example`" class="text-[13px] text-muted-foreground">
      Example: <span class="text-foreground">{{ example }}</span>
    </p>
    <p
      :id="`${id}-hint`"
      class="text-[13px]"
      :class="unknown.length ? 'text-warn' : 'text-muted-foreground'"
    >
      <template v-if="unknown.length">
        {{ unknown.map(braced).join(', ') }}
        {{ unknown.length === 1 ? 'is not a field, so it stays' : 'are not fields, so they stay' }}
        as typed.
      </template>
      <template v-else>
        Use {name}, {row}, {date}, {project}<template v-if="field">
          or a field, like {{ braced(field) }}</template
        >.
      </template>
    </p>
  </div>
</template>
