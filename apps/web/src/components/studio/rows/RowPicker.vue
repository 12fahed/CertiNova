<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { Check } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { useRowPreview } from '@/composables/studio/useRowPreview.ts'
import { parseRowNumber } from '@/lib/rows/navigation.ts'
import { unmatchedText } from '@/lib/scan/notices.ts'
import { scanStatusText } from '@/lib/scan/status.ts'

/** The row navigator's popover: which list to preview, jump to a row, find a name. */
const emit = defineEmits<{ done: [] }>()
const preview = useRowPreview()
const jumpInput = ref('')
const jumpError = ref<string | null>(null)
const query = ref('')
const ids = { jump: useId(), search: useId(), jumpError: useId() }

const selected = computed(() =>
  preview.position.value.kind === 'row' ? preview.position.value.listId : null,
)
const results = computed(() => preview.search(query.value))
const status = computed(() => scanStatusText(preview.scan.value))
const rowsReady = computed(() => selected.value !== null && !preview.loading.value)

function jump(): void {
  const index = parseRowNumber(jumpInput.value, preview.count.value)
  if (index === null) {
    jumpError.value = `Enter a row from 1 to ${preview.count.value.toLocaleString('en-US')}`
    return
  }
  jumpError.value = null
  preview.go(index)
  emit('done')
}

function pick(index: number): void {
  preview.go(index)
  emit('done')
}
</script>

<template>
  <div class="flex flex-col gap-3 text-sm" data-testid="row-picker">
    <div class="flex flex-col gap-1">
      <span class="text-xs font-medium text-muted-foreground">Preview with</span>
      <button
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-sand"
        :aria-pressed="selected === null"
        @click="preview.useSample()"
      >
        Sample values
        <Check v-if="selected === null" class="size-4" aria-hidden="true" />
      </button>
      <button
        v-for="list in preview.lists.value"
        :key="list.id"
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-sand"
        :aria-pressed="selected === list.id"
        @click="selected !== list.id && preview.selectList(list.id)"
      >
        <span class="flex min-w-0 flex-col">
          <span class="truncate">{{ list.name }}</span>
          <span class="text-xs text-muted-foreground">
            {{ list.rowCount.toLocaleString('en-US') }} row{{ list.rowCount === 1 ? '' : 's' }}
          </span>
        </span>
        <Check v-if="selected === list.id" class="size-4 shrink-0" aria-hidden="true" />
      </button>
      <p v-if="preview.lists.value.length === 0" class="px-2 text-xs text-muted-foreground">
        No recipient lists in this project yet. Lists you add to the project show here.
      </p>
    </div>

    <template v-if="rowsReady && preview.count.value > 0">
      <form class="flex flex-col gap-1" @submit.prevent="jump">
        <label :for="ids.jump" class="text-xs font-medium text-muted-foreground">Go to row</label>
        <div class="flex gap-2">
          <Input
            :id="ids.jump"
            v-model="jumpInput"
            inputmode="numeric"
            class="h-8"
            :placeholder="`1 to ${preview.count.value}`"
            :aria-invalid="jumpError ? true : undefined"
            :aria-describedby="jumpError ? ids.jumpError : undefined"
          />
          <Button type="submit" variant="outline" size="sm">Go</Button>
        </div>
        <p v-if="jumpError" :id="ids.jumpError" class="text-xs text-bad">{{ jumpError }}</p>
      </form>

      <div class="flex flex-col gap-1">
        <label :for="ids.search" class="text-xs font-medium text-muted-foreground">
          Find a name
        </label>
        <Input
          :id="ids.search"
          v-model="query"
          type="search"
          class="h-8"
          placeholder="Name"
          autocomplete="off"
        />
        <ul v-if="query.trim()" class="flex flex-col" data-testid="row-search-results">
          <li v-for="result in results" :key="result.index">
            <button
              type="button"
              class="flex w-full gap-2 rounded-lg px-2 py-1 text-left hover:bg-sand"
              :aria-label="`Row ${result.index + 1}, ${result.label || 'no name'}`"
              @click="pick(result.index)"
            >
              <span class="w-12 shrink-0 font-mono text-xs leading-5 text-muted-foreground">
                {{ result.index + 1 }}
              </span>
              <span class="truncate">{{ result.label || '—' }}</span>
            </button>
          </li>
          <li v-if="results.length === 0" class="px-2 text-xs text-muted-foreground">
            No row matches
          </li>
        </ul>
      </div>
    </template>

    <ul
      v-if="preview.unmatched.value.length > 0"
      class="flex flex-col gap-0.5 text-xs text-info"
      data-testid="unmatched-fields"
    >
      <li v-for="field in preview.unmatched.value" :key="field.key">{{ unmatchedText(field) }}</li>
    </ul>
    <p v-if="status" class="text-xs text-muted-foreground" data-testid="scan-status">
      {{ status }}
    </p>
    <p v-if="preview.error.value" class="text-xs text-bad" role="alert">
      {{ preview.error.value }}
    </p>
  </div>
</template>
