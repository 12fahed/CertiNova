import type { HeadConfig } from 'vitepress'

/** The public path of a page with `cleanUrls`: `guide/teams.md` → `/guide/teams`. */
export function pagePath(relativePath: string): string {
  const path = relativePath.replace(/\\/g, '/').replace(/\.md$/, '')
  if (path === 'index') return '/'
  if (path.endsWith('/index')) return `/${path.slice(0, -'index'.length)}`
  return `/${path}`
}

export function pageUrl(relativePath: string, siteUrl: string): string {
  return `${siteUrl}${pagePath(relativePath)}`
}

/** A file-name-safe slug for a page, used for its Open Graph image. */
export function pageSlug(relativePath: string): string {
  const path = pagePath(relativePath)
  return path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-')
}

export interface PageMeta {
  url: string
  title: string
  description: string
  image: string
  imageAlt: string
  type: 'website' | 'article'
  siteName: string
}

/** Canonical URL, Open Graph and Twitter card tags for one page. */
export function pageHead(meta: PageMeta): HeadConfig[] {
  const property = (name: string, content: string): HeadConfig => [
    'meta',
    { property: name, content },
  ]
  const named = (name: string, content: string): HeadConfig => ['meta', { name, content }]
  return [
    ['link', { rel: 'canonical', href: meta.url }],
    property('og:type', meta.type),
    property('og:site_name', meta.siteName),
    property('og:locale', 'en_US'),
    property('og:url', meta.url),
    property('og:title', meta.title),
    property('og:description', meta.description),
    property('og:image', meta.image),
    property('og:image:type', 'image/png'),
    property('og:image:width', '1200'),
    property('og:image:height', '630'),
    property('og:image:alt', meta.imageAlt),
    named('twitter:card', 'summary_large_image'),
    named('twitter:title', meta.title),
    named('twitter:description', meta.description),
    named('twitter:image', meta.image),
    named('twitter:image:alt', meta.imageAlt),
  ]
}

export function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`
}
