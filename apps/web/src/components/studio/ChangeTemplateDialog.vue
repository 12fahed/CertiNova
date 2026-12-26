<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { setBackground } from '@/lib/design/commands.ts'
import { errorMessage } from '@/lib/errors.ts'
import { storeTemplate } from '@/lib/templates/store-template.ts'
import type { PreparedTemplate, TemplatePageChoice } from '@/lib/templates/template.ts'
import TemplatePicker from './TemplatePicker.vue'

/** P4.1 on an open design: a new background, as one undoable step. Elements stay where they are. */
const open = defineModel<boolean>('open', { required: true })
const studio = useStudio()

const page = computed(() => studio.session.document.value?.page ?? null)
const template = shallowRef<PreparedTemplate | null>(null)
const choice = ref<TemplatePageChoice>({ kind: 'match' })
const pdfPage = ref(0)
const pending = ref(false)
const failure = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  template.value = null
  pdfPage.value = 0
  failure.value = null
  if (page.value) choice.value = { kind: 'keep', size: page.value }
})

async function apply(): Promise<void> {
  if (!template.value || pending.value) return
  pending.value = true
  failure.value = null
  try {
    const stored = await storeTemplate(
      studio.render.assets,
      template.value,
      choice.value,
      pdfPage.value,
    )
    if (!stored.ok) {
      failure.value = stored.message
      return
    }
    const done = studio.edit(setBackground(stored.background, stored.size), {
      label: 'change template',
    })
    if (done) open.value = false
    else failure.value = studio.editError.value ?? 'This template cannot be used.'
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[calc(100svh-2rem)] max-w-xl overflow-y-auto">
      <form class="flex flex-col gap-5" novalidate @submit.prevent="apply">
        <DialogHeader>
          <DialogTitle>Change template</DialogTitle>
          <DialogDescription>
            The template is the background behind your text and codes. Elements keep their place;
            undo brings the old template back.
          </DialogDescription>
        </DialogHeader>
        <TemplatePicker
          v-model:template="template"
          v-model:choice="choice"
          v-model:pdf-page="pdfPage"
          :keep-size="page ?? undefined"
        />
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="!template || pending">
            {{ pending ? 'Applying…' : 'Use this template' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
