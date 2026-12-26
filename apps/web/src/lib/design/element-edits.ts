import {
  contrastRatio,
  MIN_QR_CONTRAST,
  relativeLuminance,
  type DateFormat,
  type Element,
  type FontRef,
  type ImageElement,
  type PhotoElement,
  type QrElement,
  type Run,
  type TextElement,
  type TextFit,
  type TextStyle,
} from '@certinova/render'
import { replaceElement, type DocumentMutator } from './commands.ts'
import { roundPt } from './units.ts'

function onText(id: string, change: (element: TextElement) => TextElement): DocumentMutator {
  return replaceElement(id, (e) => (e.type === 'text' ? change(e) : e))
}

export type TextStylePatch = Partial<Omit<TextStyle, 'font'>> & { font?: Partial<FontRef> }

/** Element-wide text style. `minSize` follows a smaller `size`, as the format requires. */
export function setTextStyle(id: string, patch: TextStylePatch): DocumentMutator {
  return onText(id, (e) => {
    const style: TextStyle = { ...e.style, ...patch, font: { ...e.style.font, ...patch.font } }
    if (patch.size !== undefined) style.size = roundPt(patch.size)
    return { ...e, style, minSize: Math.min(e.minSize, style.size) }
  })
}

export type TextPatch = Partial<Pick<TextElement, 'align' | 'valign' | 'lang' | 'minSize'>> & {
  maxLines?: number | null
}

export function setTextProps(id: string, patch: TextPatch): DocumentMutator {
  return onText(id, (e) => {
    const { maxLines, ...rest } = patch
    const next: TextElement = { ...e, ...rest }
    if (rest.minSize !== undefined) next.minSize = roundPt(Math.min(rest.minSize, e.style.size))
    if (maxLines === null) delete next.maxLines
    else if (maxLines !== undefined) next.maxLines = maxLines
    return next
  })
}

export function wraps(fit: TextFit): boolean {
  return fit === 'wrap' || fit === 'wrap-shrink'
}

/** "When text is too long". `maxLines` only exists for the wrap modes. */
export function setFit(id: string, fit: TextFit): DocumentMutator {
  return onText(id, (e) => {
    const next: TextElement = { ...e, fit }
    if (!wraps(fit)) delete next.maxLines
    return next
  })
}

/** New runs for a text layer or a plain QR code. */
export function setRuns(id: string, runs: readonly Run[]): DocumentMutator {
  return replaceElement(id, (e) => {
    if (e.type === 'text') return { ...e, runs: [...runs] }
    if (e.type === 'qr' && e.kind === 'plain') return { ...e, runs: [...runs] }
    return e
  })
}

/** Date format of every date run in the element; null for the default. */
export function setDateFormat(id: string, format: DateFormat | null): DocumentMutator {
  return onText(id, (e) => ({
    ...e,
    runs: e.runs.map((run) => {
      if (!('system' in run) || run.system === 'short-id') return run
      const { format: _old, ...rest } = run
      return format ? { ...rest, format } : rest
    }),
  }))
}

/** The format used by the element's date runs, if they agree. */
export function dateFormatOf(element: TextElement): DateFormat | null | 'mixed' {
  const formats = new Set(
    element.runs.flatMap((run) =>
      'system' in run && run.system !== 'short-id' ? [run.format ?? null] : [],
    ),
  )
  if (formats.size === 0) return null
  return formats.size === 1 ? [...formats][0]! : 'mixed'
}

export function hasDates(element: Element): boolean {
  return (
    element.type === 'text' && element.runs.some((r) => 'system' in r && r.system !== 'short-id')
  )
}

/** Why a QR colour pair is refused, or null. Readers need dark modules on a lighter ground. */
export function qrColourProblem(dark: string, light: string | null): string | null {
  const ground = light ?? '#FFFFFF'
  const ratio = contrastRatio(dark, ground)
  if (relativeLuminance(dark) >= relativeLuminance(ground)) {
    return 'The dark colour must be darker than the background, or scanners can’t read the code.'
  }
  if (ratio < MIN_QR_CONTRAST) {
    return `Contrast is ${ratio.toFixed(1)}:1. QR codes need at least ${MIN_QR_CONTRAST}:1 to scan.`
  }
  return null
}

export function setQrColours(id: string, dark: string, light: string | null): DocumentMutator {
  return replaceElement(id, (e) =>
    e.type === 'qr' ? ({ ...e, dark, light } satisfies QrElement) : e,
  )
}

export function setImage(
  id: string,
  patch: Partial<Pick<ImageElement, 'asset' | 'fit'>>,
): DocumentMutator {
  return replaceElement(id, (e) => (e.type === 'image' ? { ...e, ...patch } : e))
}

/** Photo radius is capped at half the shorter side: a circle. */
export function setPhoto(
  id: string,
  patch: Partial<Pick<PhotoElement, 'field' | 'fit' | 'radius'>>,
): DocumentMutator {
  return replaceElement(id, (e) => {
    if (e.type !== 'photo') return e
    const next = { ...e, ...patch }
    next.radius = roundPt(Math.max(0, Math.min(next.radius, Math.min(e.width, e.height) / 2)))
    return next
  })
}

/** An image's new picture keeps the box width and takes the picture's shape. */
export function swapImage(
  id: string,
  asset: string,
  pixels: { width: number; height: number },
): DocumentMutator {
  return replaceElement(id, (e) => {
    if (e.type !== 'image') return e
    const height = roundPt((e.width * pixels.height) / Math.max(1, pixels.width))
    return { ...e, asset, y: roundPt(e.y + (e.height - height) / 2), height }
  })
}
