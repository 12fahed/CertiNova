<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ImageElement, PhotoElement } from '@certinova/render'
import { Button } from '@/components/ui/button/index.ts'
import { useElementEdit } from '@/composables/studio/useElementEdit.ts'
import { setImage, setPhoto, swapImage } from '@/lib/design/element-edits.ts'
import AssetThumb from '../AssetThumb.vue'
import ImagePickerDialog from '../ImagePickerDialog.vue'
import NumberField from './NumberField.vue'
import SegmentedControl from './SegmentedControl.vue'

/** P4.4 images and photos: the picture or field, how it fits, and photo corners. */
const props = defineProps<{ element: ImageElement | PhotoElement }>()
const { studio, editable, apply, seal } = useElementEdit(() => props.element)
const picking = ref(false)
const fields = computed(() => studio.session.document.value?.fields ?? [])

const imageFit = computed({
  get: () => (props.element.type === 'image' ? props.element.fit : null),
  set: (fit) => fit && apply(setImage(props.element.id, { fit }), 'change image fit'),
})
const photoFit = computed({
  get: () => (props.element.type === 'photo' ? props.element.fit : null),
  set: (fit) => fit && apply(setPhoto(props.element.id, { fit }), 'change photo fit'),
})
const maxRadius = computed(() => Math.min(props.element.width, props.element.height) / 2)
</script>

<template>
  <template v-if="element.type === 'image'">
    <div class="flex items-center gap-3">
      <div class="size-16 shrink-0 overflow-hidden rounded-lg border border-border bg-sand p-1">
        <AssetThumb :sha256="element.asset" :alt="element.name" />
      </div>
      <Button variant="outline" size="sm" :disabled="!editable" @click="picking = true">
        Replace image
      </Button>
    </div>
    <div class="flex flex-col gap-1 text-xs text-muted-foreground">
      Fit
      <SegmentedControl
        v-model="imageFit"
        label="Image fit"
        :disabled="!editable"
        :options="[
          { value: 'contain', label: 'Fit' },
          { value: 'cover', label: 'Fill' },
          { value: 'stretch', label: 'Stretch' },
        ]"
      />
    </div>
    <ImagePickerDialog
      v-model:open="picking"
      title="Replace image"
      @pick="apply(swapImage(element.id, $event.sha256, $event.pixels), 'replace image')"
    />
  </template>
  <template v-else>
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      Photo file names come from
      <select
        class="h-[34px] rounded-[7px] border border-input bg-surface px-2 text-[13px] text-foreground"
        :value="element.field"
        :disabled="!editable"
        @change="
          apply(
            setPhoto(element.id, { field: ($event.target as HTMLSelectElement).value }),
            'change photo field',
          )
        "
      >
        <option v-for="field in fields" :key="field.key" :value="field.key">
          {{ field.label || field.key }}
        </option>
      </select>
    </label>
    <div class="flex flex-col gap-1 text-xs text-muted-foreground">
      Fit
      <SegmentedControl
        v-model="photoFit"
        label="Photo fit"
        :disabled="!editable"
        :options="[
          { value: 'cover', label: 'Fill' },
          { value: 'contain', label: 'Fit' },
        ]"
      />
    </div>
    <div class="flex items-end gap-2">
      <NumberField
        class="flex-1"
        label="Corner radius"
        suffix="pt"
        :value="element.radius"
        :min="0"
        :max="maxRadius"
        :decimals="1"
        :disabled="!editable"
        @change="apply(setPhoto(element.id, { radius: $event }), 'change corner radius', 'radius')"
        @commit="seal()"
      />
      <Button
        variant="outline"
        size="sm"
        class="h-[34px]"
        :disabled="!editable"
        @click="apply(setPhoto(element.id, { radius: maxRadius }), 'make photo round')"
      >
        Circle
      </Button>
    </div>
  </template>
</template>
