<script setup lang="ts">
import { computed, useId } from 'vue'
import { ArrowRight, Plus } from '@lucide/vue'
import type { Field } from '@certinova/render'
import type { RecipientFieldMap } from '@certinova/storage'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import type { LabelOf } from '@/lib/recipients/checks.ts'
import { fieldTag } from '@/lib/recipients/field-tag.ts'
import { columnsByField } from '@/lib/recipients/match.ts'

/** P5.4: which design field each column fills. A field takes one column. */
const props = defineProps<{
  columns: readonly string[]
  fields: readonly Field[]
  fieldMap: RecipientFieldMap
  /** Columns matched as "likely" to look at. */
  likely: ReadonlySet<string>
  /** Fields the checked designs need, for the "has no column" list. */
  required: readonly string[]
  labelOf: LabelOf
  designLink: string
  editable?: boolean
}>()
const emit = defineEmits<{
  'set-field': [column: string, field: string | null]
  'add-column': [field: string]
}>()

const id = useId()
const NONE = ''

const missing = computed(() => {
  const byField = columnsByField(props.fieldMap)
  return props.required.filter((field) => !byField.has(field))
})

function onChange(column: string, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  emit('set-field', column, value === NONE ? null : value)
}
</script>

<template>
  <section
    class="flex flex-col gap-3.5 rounded-2xl border bg-surface p-4.5"
    :aria-labelledby="`${id}-title`"
  >
    <div class="flex flex-col gap-1">
      <h2 :id="`${id}-title`" class="font-serif text-[19px] font-medium">Match columns</h2>
      <p class="text-[13px] text-muted-foreground">
        <template v-if="fields.length > 0">Matched by name. Change any that look wrong.</template>
        <template v-else>
          The project has no design yet, so there are no fields to match.
          <RouterLink :to="designLink" class="text-brand-ink underline-offset-4 hover:underline">
            Start a design
          </RouterLink>
        </template>
      </p>
    </div>
    <ul v-if="fields.length > 0" class="flex flex-col gap-2.5">
      <li v-for="column in columns" :key="column" class="flex flex-col gap-1">
        <div class="flex items-center gap-2.5 text-sm">
          <span class="min-w-0 flex-1 truncate font-medium" :title="column">{{ column }}</span>
          <ArrowRight class="size-4 shrink-0 text-icon-muted" aria-hidden="true" />
          <label class="min-w-0 flex-[2]">
            <span class="sr-only">Field for {{ column }}</span>
            <select
              class="h-9 w-full rounded-lg border border-input bg-surface px-2 font-mono text-[13px] disabled:opacity-60"
              :value="fieldMap[column] ?? NONE"
              :disabled="!editable"
              :aria-describedby="likely.has(column) ? `${id}-likely` : undefined"
              @change="onChange(column, $event)"
            >
              <option :value="NONE">Not on design</option>
              <option v-for="field in fields" :key="field.key" :value="field.key">
                {{ field.label }} {{ fieldTag(field.key) }}
              </option>
            </select>
          </label>
        </div>
        <Badge v-if="likely.has(column)" tone="info" class="self-end"
          >Likely match · check it</Badge
        >
      </li>
    </ul>
    <span :id="`${id}-likely`" class="sr-only">Likely match. Check it.</span>
    <ul v-if="missing.length > 0" class="flex flex-col gap-2 border-t border-hairline pt-3">
      <li v-for="field in missing" :key="field" class="flex items-start gap-2 text-sm">
        <span class="flex-1">
          <strong class="font-semibold">{{ labelOf(field) }}</strong> has no column. Add one or map
          a column.
        </span>
        <Button
          v-if="editable"
          variant="outline"
          size="sm"
          :aria-label="`Add a column for ${labelOf(field)}`"
          @click="emit('add-column', field)"
        >
          <Plus aria-hidden="true" />
          Add
        </Button>
      </li>
    </ul>
    <p class="text-[13px] text-muted-foreground">
      Need another field?
      <RouterLink :to="designLink" class="text-brand-ink underline-offset-4 hover:underline">
        Open the design
      </RouterLink>
    </p>
  </section>
</template>
