<script setup lang="ts">
import { useId } from 'vue'
import { ImagePlus, Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { formatBytes, plural } from '@/lib/format.ts'

/** Photos for designs with a photo element (P5.7). */
defineProps<{
  count: number
  bytes: number
  /** The column matched to the photo field, or null. */
  column: string | null
  /** Label of the photo field, for the hint. */
  fieldLabel: string
  editable?: boolean
}>()
const emit = defineEmits<{ add: []; remove: [] }>()
const id = useId()
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-2xl border bg-surface p-4.5 text-sm"
    :aria-labelledby="`${id}-title`"
  >
    <h2 :id="`${id}-title`" class="font-serif text-[19px] font-medium">Photos</h2>
    <p v-if="count > 0" data-testid="photo-count">
      {{ plural(count, 'photo') }} · {{ formatBytes(bytes) }}
    </p>
    <p v-else class="text-muted-foreground">No photos yet.</p>
    <p v-if="column === null" class="rounded-lg bg-warn-soft px-3 py-2 text-warn">
      Match a column to {{ fieldLabel }} so photos can find their rows.
    </p>
    <p v-else class="text-[13px] text-muted-foreground">
      Rows find their photo by the file name in “{{ column }}”.
    </p>
    <div v-if="editable" class="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" @click="emit('add')">
        <ImagePlus aria-hidden="true" />
        Add photos
      </Button>
      <Button v-if="count > 0" variant="ghost" size="sm" @click="emit('remove')">
        <Trash2 aria-hidden="true" />
        Remove photos
      </Button>
    </div>
  </section>
</template>
