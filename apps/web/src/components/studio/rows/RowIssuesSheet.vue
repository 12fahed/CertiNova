<script setup lang="ts">
import { computed } from 'vue'
import { DialogDescription } from 'reka-ui'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet/index.ts'
import { useRowPreview } from '@/composables/studio/useRowPreview.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { issueKey, issueText } from '@/lib/scan/notices.ts'

/** "Show rows": the rows behind scan notices. Picking one previews it and selects the element. */
const studio = useStudio()
const preview = useRowPreview()

const open = computed({
  get: () => preview.sheet.value !== null,
  set: (value) => {
    if (!value) preview.sheet.value = null
  },
})

const groups = computed(() => {
  const doc = studio.session.document.value
  if (!doc) return []
  return (preview.sheet.value ?? []).map((issue) => {
    const element = doc.elements.find((e) => e.id === issue.elementId)
    // Name text shows the name itself: no separate value column then.
    const showValue = issue.hits.some((hit) => hit.value !== hit.name)
    const showSize = issue.kind !== 'photo'
    const columns = ['3.5rem', 'minmax(0,1fr)']
    if (showValue) columns.push('minmax(0,1.2fr)')
    if (showSize) columns.push('3.5rem')
    return {
      issue,
      key: issueKey(issue),
      element: element?.name || 'Layer',
      text: issueText(issue, doc, studio.fontName),
      showValue,
      showSize,
      grid: { gridTemplateColumns: columns.join(' ') },
    }
  })
})
const single = computed(() => (groups.value.length === 1 ? groups.value[0]! : null))
const title = computed(() =>
  single.value ? single.value.element : `Issues in ${preview.list.value?.name ?? 'the list'}`,
)

const fmt = (size: number | null) => (size === null ? '—' : `${Math.round(size * 10) / 10}`)
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" class="w-[min(30rem,94vw)] gap-4 bg-surface p-5">
      <SheetTitle class="pr-10 font-serif text-xl font-medium">{{ title }}</SheetTitle>
      <DialogDescription class="-mt-2 text-sm text-muted-foreground">
        Pick a row to preview it on the page.
      </DialogDescription>
      <div class="flex min-h-0 flex-col gap-5 overflow-y-auto" data-testid="row-issues">
        <section v-for="group in groups" :key="group.key" class="flex flex-col gap-2">
          <h3 class="text-sm font-semibold">
            <template v-if="!single">{{ group.element }} · </template>{{ group.text }}
          </h3>
          <div
            class="grid gap-2 px-2 text-xs text-muted-foreground"
            :style="group.grid"
            aria-hidden="true"
          >
            <span>Row</span><span>Name</span>
            <span v-if="group.showValue">{{ group.issue.kind === 'photo' ? 'File' : 'Text' }}</span>
            <span v-if="group.showSize" class="text-right">pt</span>
          </div>
          <ul class="flex flex-col">
            <li v-for="hit in group.issue.hits" :key="hit.row">
              <button
                type="button"
                class="grid w-full gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-sand"
                :style="group.grid"
                :aria-label="`Row ${hit.row + 1}, ${hit.name || 'no name'}: ${hit.value || 'empty'}${hit.size === null ? '' : `, ${fmt(hit.size)} pt`}`"
                @click="preview.openHit(group.issue, hit)"
              >
                <span class="font-mono text-xs leading-5 text-muted-foreground">
                  {{ hit.row + 1 }}
                </span>
                <span class="truncate">{{ hit.name || '—' }}</span>
                <span v-if="group.showValue" class="truncate text-muted-foreground">
                  {{ hit.value || '—' }}
                </span>
                <span v-if="group.showSize" class="text-right font-mono text-xs leading-5">
                  {{ fmt(hit.size) }}
                </span>
              </button>
            </li>
          </ul>
          <p
            v-if="group.issue.count > group.issue.hits.length"
            class="text-xs text-muted-foreground"
          >
            Showing the first {{ group.issue.hits.length.toLocaleString('en-US') }} of
            {{ group.issue.count.toLocaleString('en-US') }} rows.
          </p>
        </section>
      </div>
    </SheetContent>
  </Sheet>
</template>
