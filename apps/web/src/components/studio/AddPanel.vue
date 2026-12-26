<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Braces,
  CalendarDays,
  Camera,
  Hash,
  IdCard,
  Image,
  PenLine,
  Plus,
  QrCode,
  ShieldCheck,
  Type,
} from '@lucide/vue'
import type { Field } from '@certinova/render'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import {
  addElementEdit,
  addFieldEdit,
  addImageEdit,
  addPhotoEdit,
  type AddEdit,
  type AddKind,
  type ImageRole,
} from '@/lib/design/add-elements.ts'
import type { Point } from '@/lib/design/geometry.ts'
import ImagePickerDialog from './ImagePickerDialog.vue'
import NewFieldDialog from './NewFieldDialog.vue'

/** P4.3 Add: each tool adds an element centred in the current view and selects it. */
const studio = useStudio()
const capabilities = useCapabilities()
const fields = computed(() => studio.session.document.value?.fields ?? [])

const imageRole = ref<ImageRole>('image')
const picking = ref(false)
const newFieldFor = ref<'field' | 'photo' | null>(null)
const creatingField = computed({
  get: () => newFieldFor.value !== null,
  set: (open) => {
    if (!open) newFieldFor.value = null
  },
})

/** The middle of what the canvas shows, so new layers appear in view. */
function viewCentre(): Point | undefined {
  const { width, height } = studio.viewport.size.value
  if (width <= 0 || height <= 0) return undefined
  return studio.viewport.screenToPt({ x: width / 2, y: height / 2 })
}

function commit(edit: AddEdit): void {
  if (studio.edit(edit.mutator, { label: edit.label })) studio.selection.set([edit.elementId])
}

function add(kind: AddKind): void {
  const doc = studio.session.document.value
  if (doc) commit(addElementEdit(doc, kind, viewCentre()))
}

function addField(field: Field, isNew: boolean): void {
  const doc = studio.session.document.value
  if (doc) commit(addFieldEdit(doc, field, isNew, viewCentre()))
}

function addPhoto(field: Field, isNew: boolean): void {
  const doc = studio.session.document.value
  if (doc) commit(addPhotoEdit(doc, field, isNew, viewCentre()))
}

function onNewField(field: Field): void {
  if (newFieldFor.value === 'photo') addPhoto(field, true)
  else addField(field, true)
}

function pickImage(role: ImageRole): void {
  imageRole.value = role
  picking.value = true
}

function onPicked(image: { sha256: string; pixels: { width: number; height: number } }): void {
  const doc = studio.session.document.value
  if (doc) commit(addImageEdit(doc, imageRole.value, image.sha256, image.pixels, viewCentre()))
}

const toolClass =
  'flex h-16 flex-col items-center justify-center gap-1.5 rounded-[10px] border border-border bg-background text-xs font-medium text-ink-soft hover:border-border-strong hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50'
const disabled = computed(() => !studio.editable.value)
</script>

<template>
  <section class="flex flex-col gap-2.5" aria-labelledby="studio-add-heading">
    <h2
      id="studio-add-heading"
      class="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase"
    >
      Add
    </h2>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" :class="toolClass" :disabled="disabled" @click="add('text')">
        <Type class="size-[18px] text-foreground" aria-hidden="true" />
        Text
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger :class="toolClass" :disabled="disabled">
          <Braces class="size-[18px] text-foreground" aria-hidden="true" />
          Field
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-60">
          <DropdownMenuLabel v-if="fields.length > 0">Show a field</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="field in fields"
            :key="field.key"
            @select="addField(field, false)"
          >
            <Braces aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ field.label || field.key }}</span>
            <span class="font-mono text-[11px] text-muted-foreground">{{ field.key }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator v-if="fields.length > 0" />
          <DropdownMenuItem @select="newFieldFor = 'field'">
            <Plus aria-hidden="true" />
            New field…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger :class="toolClass" :disabled="disabled">
          <QrCode class="size-[18px] text-foreground" aria-hidden="true" />
          QR code
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-64">
          <DropdownMenuItem
            :disabled="!capabilities.verifiableCertificates"
            @select="add('qr-verify')"
          >
            <ShieldCheck aria-hidden="true" />
            <span class="flex flex-col">
              <span>Verification QR</span>
              <span
                v-if="!capabilities.verifiableCertificates"
                class="text-xs text-muted-foreground"
              >
                {{
                  capabilities.signIn
                    ? 'Sign in to add a verification QR'
                    : 'Not available in this app'
                }}
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem :disabled="!capabilities.plainQr" @select="add('qr-plain')">
            <QrCode aria-hidden="true" />
            <span class="flex flex-col">
              <span>Plain QR code</span>
              <span class="text-xs text-muted-foreground">Your own text or link</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <button type="button" :class="toolClass" :disabled="disabled" @click="pickImage('image')">
        <Image class="size-[18px] text-foreground" aria-hidden="true" />
        Image
      </button>
      <button type="button" :class="toolClass" :disabled="disabled" @click="pickImage('signature')">
        <PenLine class="size-[18px] text-foreground" aria-hidden="true" />
        Signature
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger :class="toolClass" :disabled="disabled">
          <Camera class="size-[18px] text-foreground" aria-hidden="true" />
          Photo
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-64">
          <DropdownMenuLabel>Photo file names come from</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="field in fields"
            :key="field.key"
            @select="addPhoto(field, false)"
          >
            <Braces aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ field.label || field.key }}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator v-if="fields.length > 0" />
          <DropdownMenuItem @select="newFieldFor = 'photo'">
            <Plus aria-hidden="true" />
            New photo field…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger :class="toolClass" :disabled="disabled">
          <Hash class="size-[18px] text-foreground" aria-hidden="true" />
          ID and date
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-56">
          <DropdownMenuItem @select="add('short-id')">
            <IdCard aria-hidden="true" />
            Short ID
          </DropdownMenuItem>
          <DropdownMenuItem @select="add('issue-date')">
            <CalendarDays aria-hidden="true" />
            Issue date
          </DropdownMenuItem>
          <DropdownMenuItem @select="add('expiry-date')">
            <CalendarDays aria-hidden="true" />
            Expiry date
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="add('id-date')">
            <Hash aria-hidden="true" />
            ID and issue date
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>

    <ImagePickerDialog
      v-model:open="picking"
      :title="imageRole === 'signature' ? 'Add a signature' : 'Add an image'"
      :description="
        imageRole === 'signature'
          ? 'A scan or photo of a signature, ideally a PNG with a transparent background.'
          : undefined
      "
      @pick="onPicked"
    />
    <NewFieldDialog
      v-model:open="creatingField"
      :title="newFieldFor === 'photo' ? 'New photo field' : 'New field'"
      :default-label="newFieldFor === 'photo' ? 'Photo' : ''"
      :default-sample="newFieldFor === 'photo' ? 'photo.jpg' : ''"
      :sample-hint="
        newFieldFor === 'photo'
          ? 'Each row holds a photo file name; you add the photos with the recipients.'
          : undefined
      "
      @create="onNewField"
    />
  </section>
</template>
