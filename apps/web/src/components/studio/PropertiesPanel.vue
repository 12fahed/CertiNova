<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Braces, ImageUp } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { selectedElements } from '@/lib/design/arrange.ts'
import { setBackground } from '@/lib/design/commands.ts'
import { backgroundLabel, elementTypeLabel } from '@/lib/design/describe.ts'
import { WHITE_BACKGROUND } from '@/lib/design/factories.ts'
import { describePageSize } from '@/lib/design/paper.ts'
import { LENGTH_UNITS } from '@/lib/design/units.ts'
import ChangeTemplateDialog from './ChangeTemplateDialog.vue'
import FieldsSheet from './FieldsSheet.vue'
import ArrangeSection from './props/ArrangeSection.vue'
import CommonSection from './props/CommonSection.vue'
import ElementNotices from './props/ElementNotices.vue'
import MediaSection from './props/MediaSection.vue'
import QrSection from './props/QrSection.vue'
import TextSection from './props/TextSection.vue'

/**
 * P4.4: what the selection is and how it looks. One layer shows its own controls; several show
 * arrange tools; none shows the page.
 */
const studio = useStudio()
const { session, selection, unit } = studio
const changingTemplate = ref(false)
const fieldsOpen = ref(false)

const selected = computed(() => {
  const doc = session.document.value
  return doc ? selectedElements(doc, selection.ids.value) : []
})
const element = computed(() => (selected.value.length === 1 ? selected.value[0]! : null))
const page = computed(() => session.document.value?.page ?? null)

onMounted(() => void studio.refreshFonts().catch(() => {}))

function removeTemplate(): void {
  studio.edit(setBackground(WHITE_BACKGROUND), { label: 'remove template' })
}
</script>

<template>
  <aside
    class="flex w-full flex-col gap-[18px] border-hairline bg-surface p-4 md:w-80 md:shrink-0 md:border-l"
    aria-label="Properties"
    data-testid="properties"
  >
    <template v-if="element">
      <div class="flex items-start justify-between gap-2">
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="text-xs text-muted-foreground"
            >Selected · {{ elementTypeLabel(element) }}</span
          >
          <span class="truncate text-[15px] font-semibold">{{ element.name || 'Unnamed' }}</span>
        </div>
        <Button variant="ghost" size="sm" @click="fieldsOpen = true">
          <Braces aria-hidden="true" />
          Fields
        </Button>
      </div>
      <ElementNotices :element="element" />
      <TextSection v-if="element.type === 'text'" :element="element" />
      <QrSection v-else-if="element.type === 'qr'" :element="element" />
      <MediaSection v-else :element="element" />
      <CommonSection :element="element" />
      <ArrangeSection />
    </template>

    <template v-else-if="selected.length > 1">
      <div class="flex flex-col gap-0.5">
        <span class="text-xs text-muted-foreground">Selected</span>
        <span class="text-[15px] font-semibold">{{ selected.length }} layers</span>
      </div>
      <ArrangeSection />
      <div class="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          class="flex-1"
          :disabled="!studio.editable.value"
          @click="studio.actions.setLocked(selection.ids.value, !selected.every((e) => e.locked))"
        >
          {{ selected.every((e) => e.locked) ? 'Unlock all' : 'Lock all' }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="flex-1"
          :disabled="!studio.editable.value"
          @click="studio.actions.setHidden(selection.ids.value, !selected.every((e) => e.hidden))"
        >
          {{ selected.every((e) => e.hidden) ? 'Show all' : 'Hide all' }}
        </Button>
      </div>
    </template>

    <template v-else-if="page">
      <div class="flex flex-col gap-0.5">
        <span class="text-xs text-muted-foreground">Page</span>
        <span class="text-[15px] font-semibold">{{ describePageSize(page) }}</span>
      </div>
      <div class="flex flex-col gap-2 text-sm">
        <span class="text-muted-foreground">{{ backgroundLabel(page.background) }}</span>
        <div class="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="!studio.editable.value"
            @click="changingTemplate = true"
          >
            <ImageUp aria-hidden="true" />
            {{ page.background.kind === 'color' ? 'Add a template' : 'Change template' }}
          </Button>
          <Button
            v-if="page.background.kind !== 'color'"
            variant="ghost"
            size="sm"
            :disabled="!studio.editable.value"
            @click="removeTemplate"
          >
            Remove template
          </Button>
        </div>
      </div>
      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium">Fields</span>
        <p class="text-xs text-muted-foreground">
          {{ session.document.value?.fields.length ?? 0 }} fields:
          {{ session.document.value?.fields.map((f) => f.label || f.key).join(', ') }}
        </p>
        <Button variant="outline" size="sm" class="self-start" @click="fieldsOpen = true">
          <Braces aria-hidden="true" />
          Manage fields
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        Select a layer on the page or in Layers to edit it.
      </p>
    </template>

    <p v-if="studio.editError.value" class="text-sm text-bad" role="alert">
      That change is not allowed: {{ studio.editError.value }}
    </p>

    <label class="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
      Units
      <select
        v-model="unit"
        class="h-8 rounded-lg border border-input bg-surface px-2 text-[13px] text-foreground"
      >
        <option v-for="option in LENGTH_UNITS" :key="option" :value="option">{{ option }}</option>
      </select>
    </label>

    <ChangeTemplateDialog v-model:open="changingTemplate" />
    <FieldsSheet v-model:open="fieldsOpen" />
  </aside>
</template>
