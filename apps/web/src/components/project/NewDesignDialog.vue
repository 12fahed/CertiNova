<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { DesignDocument } from '@certinova/render'
import LazyThumbnail from '@/components/common/LazyThumbnail.vue'
import { toneFor } from '@/components/common/tone-for.ts'
import PaperSizePicker from '@/components/studio/PaperSizePicker.vue'
import TemplatePicker from '@/components/studio/TemplatePicker.vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useRenderService } from '@/composables/useRenderService.ts'
import { useStarterSource } from '@/composables/useStarterSource.ts'
import { useDesignActions } from '@/database/design-actions.ts'
import { MAX_NAME_LENGTH } from '@/database/settings-keys.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { DEFAULT_PAPER, resolvePaper } from '@/lib/design/paper.ts'
import { hideVerifyQrs } from '@/lib/design/verify-qr.ts'
import { errorMessage } from '@/lib/errors.ts'
import { starterThumbnail } from '@/lib/render/starter-preview.ts'
import { validateDocument } from '@/lib/studio/design-session.ts'
import { studioPath } from '@/lib/studio/design-entry.ts'
import type { StarterOption } from '@/lib/studio/starter-source.ts'
import { storeTemplate } from '@/lib/templates/store-template.ts'
import type { PreparedTemplate, TemplatePageChoice } from '@/lib/templates/template.ts'
import { cn } from '@/lib/utils.ts'

/** Blank page, an uploaded template (P4.1) or a starter design (P4.7). */
const props = defineProps<{ projectId: string }>()
const open = defineModel<boolean>('open', { required: true })

const router = useRouter()
const actions = useDesignActions()
const render = useRenderService()
const starterSource = useStarterSource()
const capabilities = useCapabilities()
const id = useId()

type Source = 'blank' | 'upload' | `starter:${string}`
const DEFAULT_NAME = 'Untitled design'
const name = ref(DEFAULT_NAME)
const source = ref<Source>('blank')
const paper = ref<TemplatePageChoice>(DEFAULT_PAPER)
const template = shallowRef<PreparedTemplate | null>(null)
const templateChoice = ref<TemplatePageChoice>({ kind: 'match' })
const pdfPage = ref(0)
const starters = shallowRef<readonly StarterOption[]>([])
const pending = ref(false)
const failure = ref<string | null>(null)

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    name.value = DEFAULT_NAME
    source.value = 'blank'
    paper.value = DEFAULT_PAPER
    template.value = null
    pdfPage.value = 0
    failure.value = null
    starters.value = await starterSource.list().catch(() => [])
  },
  { immediate: true },
)

const sources: { value: Source; label: string; note: string }[] = [
  { value: 'blank', label: 'Blank', note: 'A white page in the size you pick.' },
  {
    value: 'upload',
    label: 'Upload a template',
    note: 'Your own background: PNG, JPEG, WebP or PDF.',
  },
]

// A starter names the design until the user types their own name.
watch(source, (next, previous) => {
  const previousStarter = starters.value.find((s) => `starter:${s.id}` === previous)
  if (name.value !== DEFAULT_NAME && name.value !== previousStarter?.name) return
  const starter = starters.value.find((s) => `starter:${s.id}` === next)
  name.value = starter?.name ?? DEFAULT_NAME
})

const nameProblem = computed(() => {
  const trimmed = name.value.trim()
  if (!trimmed) return 'Enter a name.'
  if (trimmed.length > MAX_NAME_LENGTH) return `Keep it under ${MAX_NAME_LENGTH} characters.`
  return null
})

const canCreate = computed(
  () => !pending.value && !nameProblem.value && (source.value !== 'upload' || !!template.value),
)

async function buildDocument(): Promise<DesignDocument | string> {
  if (source.value === 'blank') {
    if (paper.value.kind !== 'paper' && paper.value.kind !== 'custom') return 'Pick a page size.'
    const size = resolvePaper(paper.value)
    return size.ok ? blankDocument(size.size) : size.message
  }
  if (source.value === 'upload') {
    if (!template.value) return 'Choose a template file.'
    const stored = await storeTemplate(
      render.assets,
      template.value,
      templateChoice.value,
      pdfPage.value,
    )
    return stored.ok ? blankDocument(stored.size, stored.background) : stored.message
  }
  const starterId = source.value.slice('starter:'.length)
  const starter = starters.value.find((s) => s.id === starterId)
  if (!starter) return 'That starter is no longer available.'
  const stored = []
  for (const asset of await starter.assets()) stored.push(await render.assets.put(asset))
  let document = starter.createDocument(stored.map((asset) => asset.sha256))
  if (!capabilities.value.verifiableCertificates) document = hideVerifyQrs(document)
  const parsed = validateDocument(document)
  return parsed.ok ? parsed.value : 'This starter design could not be opened.'
}

async function create(): Promise<void> {
  if (!canCreate.value) return
  pending.value = true
  failure.value = null
  try {
    const document = await buildDocument()
    if (typeof document === 'string') {
      failure.value = document
      return
    }
    const design = await actions.create({
      projectId: props.projectId,
      name: name.value.trim(),
      document,
    })
    open.value = false
    await router.push(studioPath(props.projectId, design.id))
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[calc(100svh-2rem)] max-w-2xl overflow-y-auto">
      <form class="flex flex-col gap-5" novalidate @submit.prevent="create">
        <DialogHeader>
          <DialogTitle>New design</DialogTitle>
          <DialogDescription
            >Start from a blank page, your own template or a starter.</DialogDescription
          >
        </DialogHeader>

        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-name`" class="text-sm font-medium">Design name</label>
          <Input
            :id="`${id}-name`"
            v-model="name"
            autocomplete="off"
            :maxlength="MAX_NAME_LENGTH + 1"
            :aria-invalid="nameProblem ? 'true' : undefined"
          />
          <p v-if="nameProblem" class="text-sm text-bad" role="alert">{{ nameProblem }}</p>
        </div>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">Start from</legend>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(min(190px,100%),1fr))] gap-2">
            <label
              v-for="option in sources"
              :key="option.value"
              :class="
                cn(
                  'flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                  source === option.value
                    ? 'border-foreground bg-sand'
                    : 'hover:border-border-strong',
                )
              "
            >
              <span class="flex items-center gap-2 font-medium">
                <input
                  v-model="source"
                  type="radio"
                  class="accent-foreground"
                  :name="`${id}-source`"
                  :value="option.value"
                />
                {{ option.label }}
              </span>
              <span class="pl-6 text-xs text-muted-foreground">{{ option.note }}</span>
            </label>
          </div>
        </fieldset>

        <fieldset v-if="starters.length > 0" class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">Or a starter design</legend>
          <p v-if="!capabilities.verifiableCertificates" class="text-xs text-muted-foreground">
            Starters come with a verification QR. It stays hidden until you can issue verifiable
            certificates.
          </p>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(min(180px,100%),1fr))] gap-2">
            <label
              v-for="starter in starters"
              :key="starter.id"
              :class="
                cn(
                  'flex cursor-pointer flex-col overflow-hidden rounded-xl border text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                  source === `starter:${starter.id}`
                    ? 'border-foreground bg-sand'
                    : 'hover:border-border-strong',
                )
              "
            >
              <LazyThumbnail
                :load-key="starter.id"
                :load="() => starterThumbnail(starter)"
                :kind="starter.name"
                :tone="toneFor(starter.id)"
              />
              <span class="flex items-start gap-2 p-3">
                <input
                  v-model="source"
                  type="radio"
                  class="mt-1 accent-foreground"
                  :name="`${id}-source`"
                  :value="`starter:${starter.id}`"
                />
                <span class="flex flex-col gap-0.5">
                  <span class="font-medium">{{ starter.name }}</span>
                  <span v-if="starter.detail" class="text-xs text-muted-foreground">
                    {{ starter.detail }}
                  </span>
                  <span class="text-xs text-muted-foreground">{{ starter.description }}</span>
                </span>
              </span>
            </label>
          </div>
        </fieldset>

        <PaperSizePicker v-if="source === 'blank'" v-model="paper" />
        <TemplatePicker
          v-else-if="source === 'upload'"
          v-model:template="template"
          v-model:choice="templateChoice"
          v-model:pdf-page="pdfPage"
        />

        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="!canCreate">
            {{ pending ? 'Creating…' : 'Create design' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
