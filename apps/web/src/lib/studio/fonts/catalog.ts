import {
  BUNDLED_FAMILIES,
  getBundledFamily,
  type BundledFamily,
  type BundledFontFile,
  type FontCategory,
  type FontScript,
} from '@certinova/fonts'
import { parseFontFamily } from '@certinova/render'

/** A font the studio offers: bundled, or uploaded to the workspace. */
export interface FontOption {
  /** As designs store it: `bundled:<id>` or `asset:<sha256>`. */
  readonly family: string
  readonly label: string
  readonly group: FontCategory | 'uploaded'
  readonly scripts: readonly FontScript[]
  /** Weights to offer. Uploaded fonts draw as they are. */
  readonly weights: readonly number[]
  readonly italic: boolean
}

export const GROUP_LABELS: Readonly<Record<FontOption['group'], string>> = {
  serif: 'Serif',
  sans: 'Sans serif',
  display: 'Display',
  script: 'Script',
  uploaded: 'Your fonts',
}
const GROUP_ORDER: readonly FontOption['group'][] = [
  'uploaded',
  'serif',
  'sans',
  'display',
  'script',
]

const WEIGHT_NAMES: Readonly<Record<number, string>> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
}

export function weightLabel(weight: number): string {
  return WEIGHT_NAMES[weight] ?? String(weight)
}

/** Weights the upright files cover: hundreds within a variable range, or each static weight. */
export function familyWeights(family: BundledFamily): number[] {
  const weights = new Set<number>()
  for (const file of family.files.filter((f) => !f.italic)) {
    if (!file.variable) weights.add(file.weight.min)
    else
      for (let w = 100; w <= 900; w += 100)
        if (w >= file.weight.min && w <= file.weight.max) weights.add(w)
  }
  return [...weights].sort((a, b) => a - b)
}

export function bundledOption(family: BundledFamily): FontOption {
  return {
    family: `bundled:${family.id}`,
    label: family.name,
    group: family.category,
    scripts: family.scripts,
    weights: familyWeights(family),
    italic: family.files.some((f) => f.italic),
  }
}

export function bundledOptions(): FontOption[] {
  return BUNDLED_FAMILIES.map(bundledOption)
}

export interface UploadedFont {
  readonly sha256: string
  readonly name: string
}

export function uploadedOption(font: UploadedFont): FontOption {
  return {
    family: `asset:${font.sha256}`,
    label: font.name.replace(/\.(ttf|otf)$/i, ''),
    group: 'uploaded',
    scripts: [],
    weights: [],
    italic: false,
  }
}

export interface FontGroup {
  readonly label: string
  readonly options: readonly FontOption[]
}

export function groupFontOptions(options: readonly FontOption[]): FontGroup[] {
  return GROUP_ORDER.map((group) => ({
    label: GROUP_LABELS[group],
    options: options.filter((o) => o.group === group),
  })).filter((g) => g.options.length > 0)
}

/** "Hindi" for Devanagari coverage; Latin is assumed. */
export function scriptBadges(option: FontOption): string[] {
  return option.scripts.includes('deva') ? ['Hindi'] : []
}

export function findOption(options: readonly FontOption[], family: string): FontOption | null {
  return options.find((o) => o.family === family) ?? null
}

/** A readable name for any family reference, even one the catalogue does not know. */
export function familyLabel(family: string, uploaded: readonly UploadedFont[] = []): string {
  const ref = parseFontFamily(family)
  if (ref.kind === 'bundled') return getBundledFamily(ref.id)?.name ?? ref.id
  const font = uploaded.find((f) => f.sha256 === ref.sha256)
  return font ? uploadedOption(font).label : 'Uploaded font'
}

/** The nearest weight the font offers; uploaded fonts keep the weight they have. */
export function nearestWeight(option: FontOption | null, weight: number): number {
  if (!option || option.weights.length === 0) return weight
  return option.weights.reduce((best, w) =>
    Math.abs(w - weight) < Math.abs(best - weight) ? w : best,
  )
}

/** The upright file closest to Regular, for previews. */
export function previewFile(family: BundledFamily): BundledFontFile {
  const upright = family.files.filter((f) => !f.italic)
  const files = upright.length > 0 ? upright : family.files
  const distance = (f: BundledFontFile) =>
    400 < f.weight.min ? f.weight.min - 400 : 400 > f.weight.max ? 400 - f.weight.max : 0
  return [...files].sort((a, b) => distance(a) - distance(b))[0]!
}
