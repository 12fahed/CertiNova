<script setup lang="ts">
import { computed } from 'vue'
import { TriangleAlert } from '@lucide/vue'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { plural } from '@/lib/format.ts'
import { rowCountNotice } from '@/lib/recipients/row-count.ts'
import { warningMessage, type ImportResult } from '@/lib/recipients/table.ts'

/** The first rows of an import, what was detected, warnings and the header choice. */
const props = defineProps<{ result: ImportResult; limit?: number }>()
const emit = defineEmits<{ header: [hasHeader: boolean] }>()
const capabilities = useCapabilities()

const DELIMITERS: Record<string, string> = {
  ',': 'comma',
  ';': 'semicolon',
  '\t': 'tab',
  '|': 'pipe',
}

const shown = computed(() => props.result.table.rows.slice(0, props.limit ?? 20))
const detected = computed(() => {
  const { meta } = props.result
  return [
    meta.encoding && `Encoding ${meta.encoding}`,
    meta.delimiter && `separated by ${DELIMITERS[meta.delimiter] ?? meta.delimiter}`,
    meta.sheetName && `sheet “${meta.sheetName}”`,
  ]
    .filter(Boolean)
    .join(' · ')
})
const counts = computed(() => {
  const { columns, rows } = props.result.table
  return `${plural(rows.length, 'row')} · ${plural(columns.length, 'column')}`
})
const large = computed(() =>
  rowCountNotice(props.result.table.rows.length, capabilities.value.platform),
)
const showHeaderToggle = computed(
  () => props.result.meta.headerLooksLikeData || !props.result.meta.hasHeader,
)
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <p class="text-sm">
      <strong class="font-semibold" data-testid="import-counts">{{ counts }}</strong>
      <span v-if="detected" class="text-muted-foreground"> · {{ detected }}</span>
    </p>
    <label v-if="showHeaderToggle" class="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        class="size-4 accent-primary"
        :checked="result.meta.hasHeader"
        @change="emit('header', ($event.target as HTMLInputElement).checked)"
      />
      The first row has column names
    </label>
    <ul
      v-if="result.meta.warnings.length > 0 || large.kind !== 'none'"
      class="flex flex-col gap-1.5"
    >
      <li
        v-for="(warning, i) in result.meta.warnings"
        :key="i"
        class="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn"
      >
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {{ warningMessage(warning) }}
      </li>
      <li
        v-if="large.kind === 'large-list'"
        class="flex items-start gap-2 rounded-lg bg-info-soft px-3 py-2 text-sm text-info"
      >
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {{ large.message }}
      </li>
    </ul>
    <div class="max-h-72 overflow-auto rounded-lg border">
      <table class="w-full text-left text-[13px]">
        <caption class="sr-only">
          First rows of the list
        </caption>
        <thead class="sticky top-0 bg-background text-xs text-muted-foreground">
          <tr>
            <th scope="col" class="px-2.5 py-2 font-semibold">#</th>
            <th
              v-for="column in result.table.columns"
              :key="column"
              scope="col"
              class="px-2.5 py-2 font-semibold whitespace-nowrap"
            >
              {{ column }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in shown" :key="i" class="border-t border-hairline">
            <td class="px-2.5 py-1.5 font-mono text-xs text-muted-foreground">{{ i + 1 }}</td>
            <td
              v-for="(cell, c) in row"
              :key="c"
              class="max-w-60 truncate px-2.5 py-1.5 whitespace-nowrap"
            >
              {{ cell }}
            </td>
          </tr>
        </tbody>
      </table>
      <p
        v-if="result.table.rows.length > shown.length"
        class="px-2.5 py-2 text-xs text-muted-foreground"
      >
        and {{ (result.table.rows.length - shown.length).toLocaleString('en-US') }} more
      </p>
    </div>
  </div>
</template>
