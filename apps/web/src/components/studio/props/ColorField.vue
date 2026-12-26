<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { isHexColor } from '@certinova/render'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { cn } from '@/lib/utils.ts'

/**
 * A colour: hex input, swatches and recent colours. `check` can refuse colours (QR contrast);
 * refused swatches are disabled and say why.
 */
const props = withDefaults(
  defineProps<{
    label: string
    value: string | null
    allowNone?: boolean
    disabled?: boolean
    check?: ((colour: string | null) => string | null) | undefined
  }>(),
  { allowNone: false, disabled: false, check: undefined },
)
const emit = defineEmits<{ change: [colour: string | null] }>()
const studio = useStudio()
const id = useId()
const open = ref(false)
const hex = ref('')
const problem = ref<string | null>(null)

const SWATCHES = [
  '#141413',
  '#3D3D3A',
  '#5E5D59',
  '#87867F',
  '#FFFFFF',
  '#AE5630',
  '#D97757',
  '#8A5A12',
  '#B8860B',
  '#4F6B3A',
  '#2F5E8C',
  '#1F3A5F',
  '#6B3FA0',
  '#A3362E',
]

watch(
  () => [props.value, open.value],
  () => {
    hex.value = props.value ?? ''
    problem.value = null
  },
  { immediate: true },
)

const recent = computed(() => studio.recentColours.value.filter((c) => !SWATCHES.includes(c)))
const refusal = (colour: string | null) => props.check?.(colour) ?? null

function pick(colour: string | null): void {
  const reason = refusal(colour)
  if (reason) {
    problem.value = reason
    return
  }
  problem.value = null
  emit('change', colour)
  if (colour) studio.rememberColour(colour)
}

function onHex(): void {
  let value = hex.value.trim()
  if (!value.startsWith('#')) value = `#${value}`
  if (/^#[0-9a-f]{3}$/i.test(value)) value = `#${[...value.slice(1)].map((c) => c + c).join('')}`
  if (!isHexColor(value.toUpperCase())) {
    problem.value = 'Use a hex colour such as #141413.'
    return
  }
  pick(value.toUpperCase())
}

const swatchClass =
  'size-6 rounded-md border border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-30'
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <span :id="`${id}-label`" class="text-[13px] font-medium">{{ label }}</span>
    <PopoverRoot v-model:open="open">
      <PopoverTrigger
        :disabled="disabled"
        :aria-labelledby="`${id}-label ${id}-value`"
        class="flex h-[38px] items-center gap-2 rounded-lg border border-input bg-surface px-2.5 text-left font-mono text-[13px] hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      >
        <span
          class="size-[18px] shrink-0 rounded-[4px] border border-border"
          :class="
            value === null &&
            'bg-[linear-gradient(135deg,transparent_45%,var(--bad)_45%,var(--bad)_55%,transparent_55%)]'
          "
          :style="value ? { background: value } : undefined"
          aria-hidden="true"
        />
        <span :id="`${id}-value`">{{ value ?? 'None' }}</span>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          side="bottom"
          align="start"
          :side-offset="4"
          class="z-50 flex w-64 flex-col gap-3 rounded-xl border bg-popover p-3 text-popover-foreground shadow-[0_12px_32px_-16px_rgba(20,20,19,0.35)]"
          :aria-label="label"
        >
          <form class="flex gap-2" @submit.prevent="onHex">
            <label :for="`${id}-hex`" class="sr-only">Hex colour</label>
            <input
              :id="`${id}-hex`"
              v-model="hex"
              class="h-8 min-w-0 flex-1 rounded-md border border-input bg-surface px-2 font-mono text-[13px]"
              placeholder="#141413"
              autocomplete="off"
              maxlength="7"
              @blur="hex && hex !== value && onHex()"
            />
            <input
              type="color"
              class="h-8 w-10 cursor-pointer rounded-md border border-input bg-surface p-0.5"
              :value="value ?? '#ffffff'"
              aria-label="Pick any colour"
              @change="pick(($event.target as HTMLInputElement).value.toUpperCase())"
            />
          </form>
          <div class="flex flex-wrap gap-1.5" role="group" aria-label="Swatches">
            <button
              v-if="allowNone"
              type="button"
              :class="
                cn(
                  swatchClass,
                  'bg-[linear-gradient(135deg,transparent_45%,var(--bad)_45%,var(--bad)_55%,transparent_55%)]',
                  value === null && 'ring-2 ring-brand',
                )
              "
              :disabled="refusal(null) !== null"
              :title="refusal(null) ?? 'None'"
              aria-label="None"
              @click="pick(null)"
            />
            <button
              v-for="swatch in SWATCHES"
              :key="swatch"
              type="button"
              :class="cn(swatchClass, value === swatch && 'ring-2 ring-brand')"
              :style="{ background: swatch }"
              :disabled="refusal(swatch) !== null"
              :title="refusal(swatch) ?? swatch"
              :aria-label="refusal(swatch) ? `${swatch}: ${refusal(swatch)}` : swatch"
              @click="pick(swatch)"
            />
          </div>
          <div v-if="recent.length > 0" class="flex flex-col gap-1.5">
            <span class="text-xs text-muted-foreground">Recent</span>
            <div class="flex flex-wrap gap-1.5" role="group" aria-label="Recent colours">
              <button
                v-for="swatch in recent"
                :key="swatch"
                type="button"
                :class="cn(swatchClass, value === swatch && 'ring-2 ring-brand')"
                :style="{ background: swatch }"
                :disabled="refusal(swatch) !== null"
                :title="refusal(swatch) ?? swatch"
                :aria-label="swatch"
                @click="pick(swatch)"
              />
            </div>
          </div>
          <p v-if="problem" class="text-xs text-bad" role="alert">{{ problem }}</p>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>
