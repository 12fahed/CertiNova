<script setup lang="ts">
import { computed } from 'vue'
import type { Field, QrElement, Run } from '@certinova/render'
import { useElementEdit } from '@/composables/studio/useElementEdit.ts'
import { qrColourProblem, setQrColours, setRuns } from '@/lib/design/element-edits.ts'
import { addField } from '@/lib/design/fields.ts'
import ColorField from './ColorField.vue'
import RunEditor from './RunEditor.vue'

/** P4.4 QR: content for plain codes, and colours that keep the code readable. */
const props = defineProps<{ element: QrElement }>()
const { studio, editable, apply, seal } = useElementEdit(() => props.element)
const fields = computed(() => studio.session.document.value?.fields ?? [])

function applyRuns(runs: Run[], field?: Field): boolean {
  const id = props.element.id
  return apply(
    field ? (doc) => setRuns(id, runs)(addField(field)(doc)) : setRuns(id, runs),
    field ? `add field ${field.label}` : 'edit QR content',
    field ? undefined : 'qr',
  )
}

const darkProblem = (dark: string | null) =>
  dark ? qrColourProblem(dark, props.element.light) : 'Pick a colour'
const lightProblem = (light: string | null) => qrColourProblem(props.element.dark, light)
</script>

<template>
  <p
    v-if="element.kind === 'verify'"
    class="rounded-lg bg-sand px-3 py-2 text-xs leading-relaxed text-ink-soft"
  >
    Each certificate gets its own code that links to its signed record. The studio shows a sample
    code.
  </p>
  <template v-else>
    <RunEditor
      :key="element.id"
      label="Content"
      :runs="element.runs ?? []"
      :fields="fields"
      :apply="applyRuns"
      :styles="false"
      :disabled="!editable"
      @commit="seal()"
    />
    <p class="-mt-2 text-xs text-muted-foreground">
      A link or any text. Fields make a different code per certificate.
    </p>
  </template>
  <div class="grid grid-cols-2 gap-2.5">
    <ColorField
      label="Dark"
      :value="element.dark"
      :check="darkProblem"
      :disabled="!editable"
      @change="$event && apply(setQrColours(element.id, $event, element.light), 'change QR colour')"
    />
    <ColorField
      label="Background"
      :value="element.light"
      allow-none
      :check="lightProblem"
      :disabled="!editable"
      @change="apply(setQrColours(element.id, element.dark, $event), 'change QR background')"
    />
  </div>
  <p class="text-xs text-muted-foreground">
    Colours that scanners can't read are not offered: the dark colour needs at least 3:1 contrast
    with the background{{
      element.light === null ? ' (the page shows through, read as white)' : ''
    }}.
  </p>
</template>
