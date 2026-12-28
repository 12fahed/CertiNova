import { createHash } from 'node:crypto'

/** Directive name → sources. An empty list writes the bare directive. */
export type Directives = Readonly<Record<string, readonly string[]>>

export function serializeCsp(directives: Directives): string {
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...new Set(sources)].join(' '))
    .join('; ')
}

export function sha256Source(text: string): string {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`
}

const INLINE = {
  script: /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
  style: /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
} as const

/**
 * CSP hash sources for the inline `<script>` (or `<style>`) elements in HTML, in first-seen
 * order. Scripts with `src` and data blocks (JSON) are skipped.
 */
export function inlineHashes(html: string, kind: keyof typeof INLINE): string[] {
  const hashes = new Set<string>()
  for (const match of html.matchAll(INLINE[kind])) {
    const attributes = match[1] ?? ''
    if (kind === 'script') {
      if (/\ssrc\s*=/i.test(attributes)) continue
      const type = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1]?.toLowerCase()
      if (type && type !== 'module' && !type.includes('javascript')) continue
    }
    hashes.add(sha256Source(match[2] ?? ''))
  }
  return [...hashes]
}

/**
 * `<style>` elements that libraries create at run time with fixed text, found as strings in the
 * built scripts and allowed by hash instead of allowing every inline style:
 * - reka-ui hides the scrollbars of scroll areas, selects, comboboxes and viewports;
 * - VueUse's colour mode (VitePress's dark mode switch) turns transitions off for a moment.
 */
const RUNTIME_STYLES = [
  /([`'"])(\s*\/\* Hide scrollbars cross-browser[^`'"]*)\1/g,
  /([`'"])(\*,\*::before,\*::after\{-webkit-transition:none!important;[^`'"]*)\1/g,
]

export function runtimeStyleHashes(script: string): string[] {
  const hashes = new Set<string>()
  for (const pattern of RUNTIME_STYLES) {
    for (const match of script.matchAll(pattern)) hashes.add(sha256Source(match[2]!))
  }
  return [...hashes]
}
