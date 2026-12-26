<script setup lang="ts">
import { computed, useId } from 'vue'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Ellipsis,
  FoldVertical,
} from '@lucide/vue'
import {
  DATE_FORMATS,
  formatDate,
  sampleRow,
  resolveRunsText,
  type DateFormat,
  type Field,
  type Run,
  type TextElement,
  type TextFit,
  type TextLang,
  type TextTransform,
} from '@certinova/render'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import { useElementEdit } from '@/composables/studio/useElementEdit.ts'
import {
  dateFormatOf,
  hasDates,
  setDateFormat,
  setFit,
  setRuns,
  setTextProps,
  setTextStyle,
  wraps,
} from '@/lib/design/element-edits.ts'
import { addField } from '@/lib/design/fields.ts'
import { suggestLang } from '@/lib/design/runs.ts'
import { SAMPLE_SYSTEM } from '@/lib/render/render-service.ts'
import {
  bundledOptions,
  findOption,
  nearestWeight,
  uploadedOption,
  weightLabel,
} from '@/lib/studio/fonts/catalog.ts'
import ColorField from './ColorField.vue'
import FontPicker from './FontPicker.vue'
import NumberField from './NumberField.vue'
import RunEditor from './RunEditor.vue'
import SegmentedControl from './SegmentedControl.vue'

/** P4.4 text: runs with field chips, font, size, colour, fit, alignment and language. */
const props = defineProps<{ element: TextElement }>()
const { studio, editable, apply, seal } = useElementEdit(() => props.element)
const id = useId()
const doc = computed(() => studio.session.document.value)
const fields = computed(() => doc.value?.fields ?? [])
const style = computed(() => props.element.style)

function applyRuns(runs: Run[], field?: Field): boolean {
  const id = props.element.id
  const mutator = field
    ? (d: NonNullable<typeof doc.value>) => setRuns(id, runs)(addField(field)(d))
    : setRuns(id, runs)
  return apply(
    mutator,
    field ? `add field ${field.label}` : 'edit text',
    field ? undefined : 'text',
  )
}

const options = computed(() => [
  ...studio.uploadedFonts.value.map(uploadedOption),
  ...bundledOptions(),
])
const font = computed(() => findOption(options.value, style.value.font.family))

function setFamily(family: string | null): void {
  if (!family) return
  const option = findOption(options.value, family)
  const weight = nearestWeight(option, style.value.font.weight)
  const italic = style.value.font.italic && (option?.italic ?? false)
  apply(setTextStyle(props.element.id, { font: { family, weight, italic } }), 'change font')
}

const fitOptions = [
  { value: 'shrink', label: 'Shrink', title: 'One line, smaller until it fits' },
  { value: 'wrap', label: 'Wrap', title: 'More lines inside the box' },
  { value: 'wrap-shrink', label: 'Both', title: 'Wrap, then shrink' },
] as const
const fit = computed<TextFit | null>({
  get: () => (props.element.fit === 'none' ? null : props.element.fit),
  set: (value) => value && apply(setFit(props.element.id, value), 'change fit'),
})

const align = computed({
  get: () => props.element.align,
  set: (value) => value && apply(setTextProps(props.element.id, { align: value }), 'align text'),
})
const valign = computed({
  get: () => props.element.valign,
  set: (value) => value && apply(setTextProps(props.element.id, { valign: value }), 'align text'),
})

const transforms: { value: TextTransform; label: string }[] = [
  { value: 'none', label: 'As typed' },
  { value: 'upper', label: 'UPPERCASE' },
  { value: 'lower', label: 'lowercase' },
  { value: 'title', label: 'Title Case' },
]
const languages: { value: TextLang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'mr', label: 'Marathi' },
]
const languageName = (lang: TextLang) => languages.find((l) => l.value === lang)!.label

const previewText = computed(() =>
  doc.value ? resolveRunsText(props.element.runs, sampleRow(doc.value), SAMPLE_SYSTEM) : '',
)
const suggestion = computed(() => suggestLang(previewText.value, props.element.lang))

const dateFormat = computed(() => dateFormatOf(props.element))
const today = new Date()
const MAX_LINES = [1, 2, 3, 4, 5, 6, 8, 10]

const selectClass =
  'h-[34px] w-full rounded-[7px] border border-input bg-surface px-2 text-[13px] text-foreground disabled:opacity-50'
</script>

<template>
  <RunEditor
    :key="element.id"
    label="Text"
    :runs="element.runs"
    :fields="fields"
    :apply="applyRuns"
    :disabled="!editable"
    :base-weight="style.font.weight"
    @commit="seal()"
  />
  <p
    v-if="suggestion"
    class="flex flex-wrap items-center gap-2 rounded-lg bg-info-soft px-3 py-2 text-xs text-info"
  >
    This looks like {{ languageName(suggestion) }}.
    <button
      type="button"
      class="font-semibold underline underline-offset-2"
      :disabled="!editable"
      @click="apply(setTextProps(element.id, { lang: suggestion! }), 'change language')"
    >
      Set language to {{ languageName(suggestion) }}
    </button>
  </p>

  <div class="grid grid-cols-2 gap-2.5">
    <div class="col-span-2">
      <FontPicker :value="style.font.family" :disabled="!editable" @select="setFamily" />
    </div>
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      Weight
      <select
        :class="selectClass"
        :value="style.font.weight"
        :disabled="!editable || (font?.weights.length ?? 0) <= 1"
        @change="
          apply(
            setTextStyle(element.id, {
              font: { weight: Number(($event.target as HTMLSelectElement).value) },
            }),
            'change weight',
          )
        "
      >
        <option v-if="!font || font.weights.length === 0" :value="style.font.weight">
          From the font
        </option>
        <option v-for="w in font?.weights ?? []" :key="w" :value="w">{{ weightLabel(w) }}</option>
      </select>
    </label>
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      Italic
      <select
        :class="selectClass"
        :value="style.font.italic ? 'italic' : 'upright'"
        :disabled="!editable || !font?.italic"
        :title="font?.italic ? undefined : 'This font has no italic'"
        @change="
          apply(
            setTextStyle(element.id, {
              font: { italic: ($event.target as HTMLSelectElement).value === 'italic' },
            }),
            'change italic',
          )
        "
      >
        <option value="upright">Upright</option>
        <option value="italic" :disabled="!font?.italic">
          {{ font?.italic ? 'Italic' : 'Italic (not available)' }}
        </option>
      </select>
    </label>
    <NumberField
      label="Size"
      suffix="pt"
      :value="style.size"
      :min="1"
      :max="1000"
      :decimals="1"
      :disabled="!editable"
      @change="apply(setTextStyle(element.id, { size: $event }), 'change size', 'size')"
      @commit="seal()"
    />
    <ColorField
      label="Colour"
      :value="style.color"
      :disabled="!editable"
      @change="$event && apply(setTextStyle(element.id, { color: $event }), 'change colour')"
    />
    <NumberField
      label="Line height"
      suffix="×"
      :value="style.lineHeight"
      :min="0.5"
      :max="5"
      :disabled="!editable"
      @change="
        apply(setTextStyle(element.id, { lineHeight: $event }), 'change line height', 'lineHeight')
      "
      @commit="seal()"
    />
    <NumberField
      label="Letter spacing"
      suffix="pt"
      :value="style.letterSpacing"
      :min="-50"
      :max="200"
      :decimals="1"
      :disabled="!editable"
      @change="
        apply(
          setTextStyle(element.id, { letterSpacing: $event }),
          'change letter spacing',
          'letterSpacing',
        )
      "
      @commit="seal()"
    />
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      Letter case
      <select
        :class="selectClass"
        :value="style.transform"
        :disabled="!editable"
        @change="
          apply(
            setTextStyle(element.id, {
              transform: ($event.target as HTMLSelectElement).value as TextTransform,
            }),
            'change letter case',
          )
        "
      >
        <option v-for="t in transforms" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
    </label>
    <label class="flex flex-col gap-1 text-xs text-muted-foreground">
      Language
      <select
        :class="selectClass"
        :value="element.lang"
        :disabled="!editable"
        @change="
          apply(
            setTextProps(element.id, {
              lang: ($event.target as HTMLSelectElement).value as TextLang,
            }),
            'change language',
          )
        "
      >
        <option v-for="l in languages" :key="l.value" :value="l.value">{{ l.label }}</option>
      </select>
    </label>
  </div>

  <div class="grid grid-cols-2 gap-2.5">
    <div class="flex flex-col gap-1 text-xs text-muted-foreground">
      Align
      <SegmentedControl
        v-model="align"
        label="Horizontal alignment"
        icons-only
        :disabled="!editable"
        :options="[
          { value: 'left', label: 'Left', icon: AlignLeft },
          { value: 'center', label: 'Centre', icon: AlignCenter },
          { value: 'right', label: 'Right', icon: AlignRight },
        ]"
      />
    </div>
    <div class="flex flex-col gap-1 text-xs text-muted-foreground">
      Vertical
      <SegmentedControl
        v-model="valign"
        label="Vertical alignment"
        icons-only
        :disabled="!editable"
        :options="[
          { value: 'top', label: 'Top', icon: ArrowUpToLine },
          { value: 'middle', label: 'Middle', icon: FoldVertical },
          { value: 'bottom', label: 'Bottom', icon: ArrowDownToLine },
        ]"
      />
    </div>
  </div>

  <div class="flex flex-col gap-2">
    <span :id="`${id}-fit`" class="text-[13px] font-medium">When text is too long</span>
    <div class="flex items-center gap-1.5">
      <SegmentedControl
        v-model="fit"
        class="flex-1"
        label="When text is too long"
        :disabled="!editable"
        :options="fitOptions"
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          class="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-sand disabled:opacity-50"
          :disabled="!editable"
          aria-label="More fit options"
        >
          <Ellipsis class="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-60">
          <DropdownMenuItem @select="apply(setFit(element.id, 'none'), 'change fit')">
            <span class="flex flex-col">
              <span>None</span>
              <span class="text-xs text-muted-foreground">Keep the size; text may spill out</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <p v-if="element.fit === 'none'" class="text-xs text-muted-foreground">
      None: the text keeps its size and may spill out of the box.
    </p>
    <div class="grid grid-cols-2 gap-2.5">
      <NumberField
        v-if="element.fit === 'shrink' || element.fit === 'wrap-shrink'"
        label="Smallest size"
        suffix="pt"
        :value="element.minSize"
        :min="1"
        :max="style.size"
        :decimals="1"
        :disabled="!editable"
        @change="
          apply(setTextProps(element.id, { minSize: $event }), 'change smallest size', 'minSize')
        "
        @commit="seal()"
      />
      <label v-if="wraps(element.fit)" class="flex flex-col gap-1 text-xs text-muted-foreground">
        Most lines
        <select
          :class="selectClass"
          :value="element.maxLines ?? ''"
          :disabled="!editable"
          @change="
            apply(
              setTextProps(element.id, {
                maxLines: ($event.target as HTMLSelectElement).value
                  ? Number(($event.target as HTMLSelectElement).value)
                  : null,
              }),
              'change most lines',
            )
          "
        >
          <option value="">No limit</option>
          <option v-for="n in MAX_LINES" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
    </div>
  </div>

  <label v-if="hasDates(element)" class="flex flex-col gap-1 text-xs text-muted-foreground">
    Date format
    <select
      :class="selectClass"
      :value="dateFormat === 'mixed' ? 'mixed' : (dateFormat ?? '')"
      :disabled="!editable"
      @change="
        apply(
          setDateFormat(
            element.id,
            (($event.target as HTMLSelectElement).value || null) as DateFormat | null,
          ),
          'change date format',
        )
      "
    >
      <option v-if="dateFormat === 'mixed'" value="mixed" disabled>Mixed</option>
      <option value="">Default ({{ formatDate(today, 'd MMMM yyyy') }})</option>
      <option v-for="f in DATE_FORMATS" :key="f" :value="f">{{ formatDate(today, f) }}</option>
    </select>
  </label>
</template>
