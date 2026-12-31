<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, useId, watch } from 'vue'
import { Check, ChevronDown, Upload } from '@lucide/vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { useOptionalCapabilities } from '@/composables/useCapabilities.ts'
import { useSystemFonts, type InstalledFont } from '@/composables/useSystemFonts.ts'
import { errorMessage } from '@/lib/errors.ts'
import {
  bundledOptions,
  groupFontOptions,
  scriptBadges,
  uploadedOption,
  type FontOption,
} from '@/lib/studio/fonts/catalog.ts'
import {
  FONT_ACCEPT,
  prepareFontBytes,
  prepareFontFile,
  type PreparedFont,
} from '@/lib/studio/fonts/font-file.ts'
import { loadPreviewFont, previewFamily } from '@/lib/studio/fonts/font-preview.ts'
import { cn } from '@/lib/utils.ts'

/**
 * Font family picker: bundled families by category and the workspace's uploaded fonts, each
 * named in its own typeface (loaded through FontFace as it scrolls into view). The desktop app
 * also lists the fonts installed on the computer; picking one copies it into the workspace like
 * an upload.
 */
const props = withDefaults(
  defineProps<{
    label?: string
    value: string | null
    disabled?: boolean
    allowDefault?: boolean
  }>(),
  { label: 'Font', disabled: false, allowDefault: false },
)
const emit = defineEmits<{ select: [family: string | null] }>()
const studio = useStudio()
const id = useId()
const open = ref(false)
const query = ref('')
const failure = ref<string | null>(null)
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const ready = ref(new Set<string>())
const capabilities = useOptionalCapabilities()
const systemFonts = capabilities?.value.systemFonts ? useSystemFonts() : null
const installed = ref<readonly InstalledFont[] | null>(null)
const installedMatches = computed(() => {
  const q = query.value.trim().toLowerCase()
  const fonts = installed.value ?? []
  return q ? fonts.filter((font) => font.label.toLowerCase().includes(q)) : fonts
})

const bundled = bundledOptions()
const options = computed<FontOption[]>(() => [
  ...studio.uploadedFonts.value.map(uploadedOption),
  ...bundled,
])
const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  return groupFontOptions(
    q ? options.value.filter((o) => o.label.toLowerCase().includes(q)) : options.value,
  )
})
const current = computed(() => options.value.find((o) => o.family === props.value) ?? null)
const currentLabel = computed(() =>
  props.value === null
    ? 'Same as the text'
    : (current.value?.label ?? studio.fontName(props.value)),
)

function assetBytes(family: string) {
  return async () => (await studio.render.assets.read(family.slice('asset:'.length)))?.bytes
}

function load(family: string): void {
  if (ready.value.has(family)) return
  void loadPreviewFont(family, assetBytes(family)).then((ok) => {
    if (ok) ready.value = new Set([...ready.value, family])
  })
}

const fontStyle = (family: string) =>
  ready.value.has(family)
    ? { fontFamily: `'${previewFamily(family)}', var(--font-sans)` }
    : undefined

let observer: IntersectionObserver | null = null
watch(open, async (isOpen) => {
  observer?.disconnect()
  if (!isOpen) return
  failure.value = null
  query.value = ''
  if (systemFonts && installed.value === null) {
    systemFonts.list().then(
      (fonts) => (installed.value = fonts),
      (error: unknown) => (failure.value = errorMessage(error)),
    )
  }
  await nextTick()
  const items = list.value?.querySelectorAll<HTMLElement>('[data-family]') ?? []
  if (typeof IntersectionObserver === 'undefined') {
    items.forEach((item) => load(item.dataset['family']!))
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) load((entry.target as HTMLElement).dataset['family']!)
    },
    { root: list.value, rootMargin: '80px' },
  )
  items.forEach((item) => observer!.observe(item))
})
watch(groups, async () => {
  if (!open.value || !observer) return
  await nextTick()
  list.value
    ?.querySelectorAll<HTMLElement>('[data-family]')
    .forEach((item) => observer!.observe(item))
})
onScopeDispose(() => observer?.disconnect())
watch(
  () => props.value,
  (family) => family && load(family),
  { immediate: true },
)

function choose(family: string | null): void {
  emit('select', family)
  open.value = false
}

/** Checks and stores a font file in the workspace, then picks it. */
async function addFont(prepare: () => Promise<PreparedFont>): Promise<void> {
  uploading.value = true
  failure.value = null
  try {
    const prepared = await prepare()
    if (!prepared.ok) {
      failure.value = prepared.message
      return
    }
    const asset = await studio.render.assets.put({
      kind: 'font',
      name: prepared.name,
      mime: prepared.mime,
      bytes: prepared.bytes,
    })
    await studio.refreshFonts()
    choose(`asset:${asset.sha256}`)
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    uploading.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}

async function upload(file: File | undefined): Promise<void> {
  if (file) await addFont(() => prepareFontFile(file))
}

async function useInstalled(font: InstalledFont): Promise<void> {
  if (!systemFonts || uploading.value) return
  await addFont(async () => prepareFontBytes(font.label, await systemFonts.read(font)))
}

const itemClass =
  'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-sand focus-visible:bg-sand focus-visible:outline-none'
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <span :id="`${id}-label`" class="text-[13px] font-medium">{{ label }}</span>
    <PopoverRoot v-model:open="open">
      <PopoverTrigger
        :disabled="disabled"
        :aria-labelledby="`${id}-label ${id}-value`"
        data-testid="font-picker"
        class="flex h-[38px] items-center gap-2 rounded-lg border border-input bg-surface px-2.5 text-left text-sm hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      >
        <span
          :id="`${id}-value`"
          class="min-w-0 flex-1 truncate text-[15px]"
          :style="value ? fontStyle(value) : undefined"
        >
          {{ currentLabel }}
        </span>
        <ChevronDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          side="bottom"
          align="start"
          :side-offset="4"
          class="z-50 flex max-h-[min(480px,70vh)] w-72 flex-col rounded-xl border bg-popover text-popover-foreground shadow-[0_12px_32px_-16px_rgba(20,20,19,0.35)]"
          :aria-label="label"
        >
          <div class="border-b border-hairline p-2">
            <input
              v-model="query"
              type="search"
              class="h-8 w-full rounded-md border border-input bg-surface px-2 text-[13px]"
              placeholder="Search fonts"
              aria-label="Search fonts"
            />
          </div>
          <div
            ref="list"
            class="min-h-0 flex-1 overflow-y-auto p-1"
            role="listbox"
            :aria-label="label"
          >
            <button
              v-if="allowDefault"
              type="button"
              role="option"
              :aria-selected="value === null"
              :class="itemClass"
              @click="choose(null)"
            >
              <span class="flex-1 text-[13px]">Same as the text</span>
              <Check v-if="value === null" class="size-4" aria-hidden="true" />
            </button>
            <div v-for="group in groups" :key="group.label" role="group" :aria-label="group.label">
              <div
                class="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.05em] text-muted-foreground uppercase"
              >
                {{ group.label }}
              </div>
              <button
                v-for="option in group.options"
                :key="option.family"
                type="button"
                role="option"
                :aria-selected="value === option.family"
                :data-family="option.family"
                :class="cn(itemClass, value === option.family && 'bg-brand-soft')"
                @click="choose(option.family)"
              >
                <span
                  class="min-w-0 flex-1 truncate text-[17px] leading-6"
                  :style="fontStyle(option.family)"
                >
                  {{ option.label }}
                  <span v-if="option.scripts.includes('deva')" class="text-[15px]"> · हिन्दी</span>
                </span>
                <span
                  v-for="badge in scriptBadges(option)"
                  :key="badge"
                  class="shrink-0 rounded-full bg-info-soft px-1.5 py-0.5 text-[10px] font-medium text-info"
                >
                  {{ badge }}
                </span>
                <Check v-if="value === option.family" class="size-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
            <div
              v-if="systemFonts && installedMatches.length > 0"
              role="group"
              aria-label="Installed on this computer"
            >
              <div
                class="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.05em] text-muted-foreground uppercase"
              >
                Installed on this computer
              </div>
              <p class="px-2.5 pb-1 text-xs text-muted-foreground">
                Picking one copies it into this workspace, like an upload. Use fonts whose licence
                allows embedding in PDFs.
              </p>
              <button
                v-for="font in installedMatches"
                :key="`installed-${font.id}`"
                type="button"
                role="option"
                :aria-selected="false"
                :disabled="uploading"
                :class="itemClass"
                data-testid="installed-font"
                @click="useInstalled(font)"
              >
                <span class="min-w-0 flex-1 truncate text-[15px] leading-6">{{ font.label }}</span>
              </button>
            </div>
            <p
              v-if="groups.length === 0 && installedMatches.length === 0"
              class="p-3 text-sm text-muted-foreground"
            >
              No fonts match.
            </p>
          </div>
          <div class="flex flex-col gap-1.5 border-t border-hairline p-2">
            <button
              type="button"
              :class="itemClass"
              :disabled="uploading"
              @click="fileInput?.click()"
            >
              <Upload class="size-4" aria-hidden="true" />
              <span class="text-[13px]">{{
                uploading ? 'Uploading…' : 'Upload font (TTF or OTF)'
              }}</span>
            </button>
            <p v-if="failure" class="px-2.5 text-xs text-bad" role="alert">{{ failure }}</p>
          </div>
          <input
            ref="fileInput"
            type="file"
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            :accept="FONT_ACCEPT"
            data-testid="font-file"
            @change="upload(($event.target as HTMLInputElement).files?.[0])"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>
