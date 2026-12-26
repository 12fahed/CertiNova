<script setup lang="ts">
import { computed, useId } from 'vue'
import { Eye, EyeOff, Lock, LockOpen } from '@lucide/vue'
import type { Element } from '@certinova/render'
import { Input } from '@/components/ui/input/index.ts'
import { useElementEdit } from '@/composables/studio/useElementEdit.ts'
import { setFlag } from '@/lib/design/arrange.ts'
import { updateElement, type BasePatch } from '@/lib/design/commands.ts'
import { normalizeAngle } from '@/lib/design/geometry.ts'
import { VERIFY_QR_SIGN_IN } from '@/lib/design/verify-qr.ts'
import LengthField from '../LengthField.vue'
import NumberField from './NumberField.vue'

/** Name, box, rotation, opacity, lock and visibility: what every layer has. */
const props = defineProps<{ element: Element }>()
const { studio, editable, apply, seal } = useElementEdit(() => props.element)
const id = useId()

const boxFields = [
  { key: 'x', label: 'X', positive: false },
  { key: 'y', label: 'Y', positive: false },
  { key: 'width', label: 'W', positive: true },
  { key: 'height', label: 'H', positive: true },
] as const

function patch(change: BasePatch, key: string, label: string): void {
  apply(updateElement(props.element.id, change), label, key)
}

const showBlocked = computed(
  () =>
    props.element.hidden &&
    props.element.type === 'qr' &&
    props.element.kind === 'verify' &&
    !studio.verifiable.value,
)

function toggle(flag: 'locked' | 'hidden'): void {
  const value = !props.element[flag]
  const words = flag === 'locked' ? (value ? 'lock' : 'unlock') : value ? 'hide' : 'show'
  // Unlocking works on a locked layer, so it bypasses the locked check.
  studio.edit(setFlag([props.element.id], flag, value), {
    label: `${words} ${props.element.name || 'layer'}`,
  })
}

const toggleClass =
  'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-input bg-surface text-[13px] hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 aria-pressed:bg-oat'
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="`${id}-name`" class="text-[13px] font-medium">Layer name</label>
    <Input
      :id="`${id}-name`"
      :model-value="element.name"
      maxlength="200"
      :disabled="!editable"
      @update:model-value="patch({ name: String($event) }, 'name', 'rename layer')"
      @blur="seal()"
    />
  </div>
  <fieldset class="flex flex-col gap-2">
    <legend class="mb-2 text-[13px] font-medium">Size and position</legend>
    <div class="grid grid-cols-4 gap-2">
      <LengthField
        v-for="field in boxFields"
        :key="field.key"
        :label="field.label"
        :pt="element[field.key]"
        :unit="studio.unit.value"
        :positive="field.positive"
        :disabled="!editable"
        @change="patch({ [field.key]: $event }, field.key, 'change size and position')"
        @commit="seal()"
      />
    </div>
    <div class="grid grid-cols-2 gap-2">
      <NumberField
        label="Rotation"
        suffix="°"
        :value="element.rotation"
        :min="-360"
        :max="360"
        :decimals="1"
        :disabled="!editable"
        @change="patch({ rotation: normalizeAngle($event) }, 'rotation', 'rotate')"
        @commit="seal()"
      />
      <NumberField
        label="Opacity"
        suffix="%"
        :value="element.opacity * 100"
        :min="0"
        :max="100"
        :decimals="0"
        :disabled="!editable"
        @change="patch({ opacity: Math.round($event) / 100 }, 'opacity', 'change opacity')"
        @commit="seal()"
      />
    </div>
  </fieldset>
  <div class="flex gap-2">
    <button
      type="button"
      :class="toggleClass"
      :aria-pressed="element.locked"
      :disabled="!studio.editable.value"
      @click="toggle('locked')"
    >
      <Lock v-if="element.locked" class="size-3.5" aria-hidden="true" />
      <LockOpen v-else class="size-3.5" aria-hidden="true" />
      {{ element.locked ? 'Locked' : 'Lock' }}
    </button>
    <button
      type="button"
      :class="toggleClass"
      :aria-pressed="element.hidden"
      :disabled="!studio.editable.value || showBlocked"
      :title="showBlocked ? VERIFY_QR_SIGN_IN : undefined"
      @click="toggle('hidden')"
    >
      <EyeOff v-if="element.hidden" class="size-3.5" aria-hidden="true" />
      <Eye v-else class="size-3.5" aria-hidden="true" />
      {{ element.hidden ? 'Hidden' : 'Hide' }}
    </button>
  </div>
  <p v-if="showBlocked" class="text-xs text-muted-foreground">{{ VERIFY_QR_SIGN_IN }}.</p>
  <p v-else-if="element.locked" class="text-xs text-muted-foreground">
    Locked layers can't be picked or moved on the page. Unlock to edit.
  </p>
</template>
