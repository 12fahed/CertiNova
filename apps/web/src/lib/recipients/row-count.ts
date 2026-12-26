export type Platform = 'web' | 'desktop'

export const WEB_SOFT_ROW_LIMIT = 2_000

export type RowCountNotice =
  { readonly kind: 'none' } | { readonly kind: 'large-list'; readonly message: string }

/** P5.8: a soft warning for big lists on the web. The desktop app handles any size. */
export function rowCountNotice(count: number, platform: Platform): RowCountNotice {
  if (platform === 'desktop' || count <= WEB_SOFT_ROW_LIMIT) return { kind: 'none' }
  return {
    kind: 'large-list',
    message: 'Large lists can be slow in the browser. The desktop app handles any size.',
  }
}
