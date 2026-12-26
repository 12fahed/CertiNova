import type { Element, LayoutReport, TextLang } from '@certinova/render'
import { hasDevanagari } from '@/lib/design/runs.ts'

/** One line in the properties panel's notice box. */
export interface Notice {
  readonly id: string
  readonly tone: 'warn' | 'info'
  readonly text: string
  /** Optional link, e.g. stage C's "Show rows". */
  readonly action?: { readonly label: string; run(): void }
}

const LANGUAGES: Readonly<Record<TextLang, string>> = { en: 'English', hi: 'Hindi', mr: 'Marathi' }

function fmt(pt: number): string {
  return `${Math.round(pt * 10) / 10} pt`
}

export interface NoticeContext {
  /** Readable font name for a family reference. */
  fontName(family: string): string
}

/** Warnings for one element from the latest layout of the preview values. */
export function elementNotices(
  report: LayoutReport | null,
  element: Element,
  context: NoticeContext,
): Notice[] {
  if (!report) return []
  const notices: Notice[] = []
  const id = element.id

  for (const overflow of report.overflows.filter((o) => o.elementId === id)) {
    if (element.type !== 'text') continue
    const text =
      element.fit === 'shrink' || element.fit === 'wrap-shrink'
        ? `Doesn't fit at ${fmt(element.minSize)} minimum`
        : element.fit === 'wrap'
          ? `The lines are taller than the box at ${fmt(overflow.size)}`
          : `Doesn't fit in its box at ${fmt(overflow.size)}`
    notices.push({ id: `overflow:${id}`, tone: 'warn', text })
  }

  const language = LANGUAGES[element.type === 'text' && element.lang === 'mr' ? 'mr' : 'hi']
  for (const [i, fallback] of report.fallbacks.filter((f) => f.elementId === id).entries()) {
    const deva = hasDevanagari(fallback.characters)
    const sample = [...fallback.characters].slice(0, 6).join(' ')
    let text: string
    if (!fallback.font) text = `Some letters (${sample}) are in no font and show as boxes`
    else if (deva) {
      text = `${language} letters use ${context.fontName(fallback.font)} — this font has no ${language}`
    } else
      text = `Some letters (${sample}) use ${context.fontName(fallback.font)} — this font lacks them`
    notices.push({ id: `fallback:${id}:${i}`, tone: fallback.font ? 'info' : 'warn', text })
  }

  for (const [i, sub] of report.substitutions.filter((s) => s.elementId === id).entries()) {
    const used = context.fontName(sub.used)
    const requested = context.fontName(sub.requested.family)
    const text = {
      'italic-unavailable': `${requested} has no italic — drawn upright`,
      'unknown-family': `Font not found — using ${used}`,
      'asset-missing': `The uploaded font is missing — using ${used}`,
      'asset-invalid': `The uploaded font can't be read — using ${used}`,
    }[sub.reason]
    notices.push({ id: `substitution:${id}:${i}`, tone: 'warn', text })
  }

  for (const missing of report.missingAssets.filter((m) => m.elementId === id)) {
    notices.push({
      id: `asset:${id}:${missing.asset}`,
      tone: 'warn',
      text: 'The image file is missing',
    })
  }

  for (const missing of report.missingPhotos.filter((m) => m.elementId === id)) {
    const text = missing.value
      ? `No photo matches “${missing.value}”`
      : 'The preview row has no photo file name'
    notices.push({ id: `photo:${id}`, tone: 'info', text })
  }
  return notices
}

/** Issues per element, for badges in the Layers list. Info-only fallbacks are not counted. */
export function issueCounts(report: LayoutReport | null): Map<string, number> {
  const counts = new Map<string, number>()
  if (!report) return counts
  const add = (id: string | null) => id && counts.set(id, (counts.get(id) ?? 0) + 1)
  for (const o of report.overflows) add(o.elementId)
  for (const f of report.fallbacks) if (!f.font) add(f.elementId)
  for (const s of report.substitutions) add(s.elementId)
  for (const m of report.missingAssets) add(m.elementId)
  return counts
}
