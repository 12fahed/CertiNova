<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, Trash2 } from '@lucide/vue'
import type { Field } from '@certinova/render'
import { Button } from '@/components/ui/button/index.ts'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import {
  addField,
  canDeleteField,
  deleteField,
  fieldUsage,
  setNameField,
  updateField,
} from '@/lib/design/fields.ts'
import NewFieldDialog from './NewFieldDialog.vue'

/**
 * The design's fields: label and sample per field, which one is the recipient's name, and
 * delete for fields no layer uses. Keys never change, since lists and runs refer to them.
 */
const open = defineModel<boolean>('open', { required: true })
const studio = useStudio()
const adding = ref(false)
const fields = computed(() => studio.session.document.value?.fields ?? [])
const editable = computed(() => studio.editable.value)

const usage = (key: string) => {
  const doc = studio.session.document.value
  return doc ? fieldUsage(doc, key) : []
}
const deleteCheck = (key: string) => {
  const doc = studio.session.document.value
  return doc ? canDeleteField(doc, key) : { ok: false as const, reason: '' }
}

function edit(
  field: Field,
  patch: { label?: string; sample?: string },
  what: 'label' | 'sample',
): void {
  studio.edit(updateField(field.key, patch), {
    label: what === 'label' ? 'rename field' : 'change sample value',
    coalesceKey: `field-${what}:${field.key}`,
  })
}

const nameKey = computed(() => fields.value.find((f) => f.role === 'name')?.key ?? '')
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" class="w-[min(26rem,94vw)] gap-4 overflow-y-auto bg-surface p-5">
      <SheetTitle class="pr-10 font-serif text-xl font-medium">Fields</SheetTitle>
      <p class="text-sm text-muted-foreground">
        Placeholders filled from your recipient list. The sample value shows in the studio until you
        load recipients.
      </p>
      <label class="flex flex-col gap-1 text-[13px] font-medium">
        Recipient name
        <select
          class="h-9 rounded-lg border border-input bg-surface px-2 text-sm font-normal"
          :value="nameKey"
          :disabled="!editable"
          @change="
            studio.edit(setNameField(($event.target as HTMLSelectElement).value || null), {
              label: 'set name field',
            })
          "
        >
          <option value="">No name field</option>
          <option v-for="field in fields" :key="field.key" :value="field.key">
            {{ field.label || field.key }}
          </option>
        </select>
        <span class="text-xs font-normal text-muted-foreground">
          Goes into the verification record as the name.
        </span>
      </label>
      <ul class="flex flex-col gap-3" data-testid="fields">
        <li
          v-for="field in fields"
          :key="field.key"
          class="flex flex-col gap-2 rounded-xl border p-3"
        >
          <div class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
              {{ field.key }}
              <span
                v-if="field.role === 'name'"
                class="ml-1 rounded-full bg-brand-soft px-1.5 py-0.5 font-sans text-[10px] text-brand-ink"
                >name</span
              >
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="`Delete field ${field.label || field.key}`"
              :title="
                deleteCheck(field.key).ok
                  ? 'Delete field'
                  : (deleteCheck(field.key) as { reason: string }).reason
              "
              :disabled="!editable || !deleteCheck(field.key).ok"
              @click="studio.edit(deleteField(field.key), { label: `delete field ${field.label}` })"
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            Label
            <input
              class="h-9 rounded-lg border border-input bg-surface px-2.5 text-sm text-foreground"
              :value="field.label"
              maxlength="200"
              :disabled="!editable"
              @input="edit(field, { label: ($event.target as HTMLInputElement).value }, 'label')"
              @blur="studio.session.seal()"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            Sample value
            <input
              class="h-9 rounded-lg border border-input bg-surface px-2.5 text-sm text-foreground"
              :value="field.sample ?? ''"
              maxlength="2000"
              :disabled="!editable"
              @input="edit(field, { sample: ($event.target as HTMLInputElement).value }, 'sample')"
              @blur="studio.session.seal()"
            />
          </label>
          <p class="text-xs text-muted-foreground">
            <template v-if="usage(field.key).length > 0">
              Used by
              {{
                usage(field.key)
                  .map((u) => u.name)
                  .join(', ')
              }}
            </template>
            <template v-else>Not used by any layer</template>
          </p>
        </li>
      </ul>
      <Button variant="outline" :disabled="!editable" @click="adding = true">
        <Plus aria-hidden="true" />
        Add field
      </Button>
      <NewFieldDialog
        v-model:open="adding"
        @create="studio.edit(addField($event), { label: `add field ${$event.label}` })"
      />
    </SheetContent>
  </Sheet>
</template>
