import { writeFileSync } from 'node:fs'
import { writeHeaders } from '@certinova/headers'
import { join } from 'node:path'
import { createMarkdownRenderer, defineConfigWithTheme, type HeadConfig } from 'vitepress'
import { analyticsHead } from '../../lib/analytics.ts'
import { buildAtomFeed, FEED_PATH } from '../../lib/feed.ts'
import { ensureOgImage, ogCacheKey, type CacheResult } from '../../lib/og/cache.ts'
import { renderOgCard, rendererFingerprint } from '../../lib/og/render.ts'
import { pageHead, pageSlug, pageUrl, robotsTxt } from '../../lib/page-meta.ts'
import { adaptReleaseHtml, loadReleaseNotes, RELEASES_DIR } from '../../lib/release-notes.ts'
import { resolveSiteUrls, urlAliasPlugin } from '../../lib/urls.ts'
import type { ThemeConfig } from './theme/types.ts'

// `vitepress build` sets NODE_ENV before it loads this file; dev and preview don't.
const isBuild = process.env['NODE_ENV'] === 'production'
const { urls, defaulted } = resolveSiteUrls(process.env)
if (isBuild && defaulted.length > 0) {
  console.warn(`site: ${defaulted.join(', ')} not set, using local dev addresses`)
}
const analytics = analyticsHead(process.env['CF_WEB_ANALYTICS_TOKEN'], { build: isBuild })

const SITE_TITLE = 'CertiNova'
const SITE_DESCRIPTION = 'Free, open-source bulk certificate generator and verifier.'

const ogFingerprint = isBuild ? rendererFingerprint() : ''
const ogStats: Record<CacheResult, number> = { cached: 0, rendered: 0 }

function eyebrowFor(relativePath: string): string {
  if (relativePath.startsWith('guide/') || relativePath.startsWith('privacy/')) return 'Docs'
  const labels: Record<string, string> = {
    'download.md': 'Download',
    'changelog.md': 'Changelog',
    'privacy.md': 'Privacy',
    'terms.md': 'Terms',
    'accessibility.md': 'Accessibility',
  }
  return labels[relativePath] ?? ''
}

const docsSidebar = [
  {
    text: 'Start',
    items: [
      { text: 'Getting started', link: '/guide/getting-started' },
      { text: 'Workspaces', link: '/guide/workspaces' },
    ],
  },
  {
    text: 'Make certificates',
    items: [
      { text: 'Designs and the studio', link: '/guide/designs' },
      { text: 'Recipients', link: '/guide/recipients' },
      { text: 'Generate and download', link: '/guide/generate' },
    ],
  },
  {
    text: 'Verification',
    items: [
      { text: 'Verifiable certificates', link: '/guide/verifiable' },
      { text: 'Verifying a certificate', link: '/guide/verifying' },
    ],
  },
  {
    text: 'Teams and your data',
    items: [
      { text: 'Teams', link: '/guide/teams' },
      { text: 'Your data', link: '/guide/your-data' },
      { text: 'What CertiNova counts', link: '/privacy/usage' },
    ],
  },
  {
    text: 'Help',
    items: [
      { text: 'Browser support', link: '/guide/browser-support' },
      { text: 'FAQ', link: '/guide/faq' },
    ],
  },
  {
    text: 'For developers',
    items: [{ text: 'Specs, ADRs and contributing', link: '/guide/developers' }],
  },
]

export default defineConfigWithTheme<ThemeConfig>({
  lang: 'en-US',
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  cleanUrls: true,
  // Every internal link must resolve, or the build fails. Only the local dev addresses of the
  // app and verify page (used when their env vars are unset) are let through.
  ignoreDeadLinks: 'localhostLinks',
  appearance: true,
  sitemap: { hostname: `${urls.site}/` },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
    ['meta', { name: 'theme-color', content: '#faf9f5' }],
    [
      'link',
      {
        rel: 'alternate',
        type: 'application/atom+xml',
        title: 'CertiNova releases',
        href: FEED_PATH,
      },
    ],
  ],

  markdown: {
    config: (md) => {
      md.use(urlAliasPlugin(urls))
    },
  },

  themeConfig: {
    urls,
    logo: { src: '/logo.svg', alt: '' },
    siteTitle: SITE_TITLE,
    nav: [
      { text: 'Docs', link: '/guide/getting-started', activeMatch: '^/(guide|privacy)/' },
      { text: 'Download', link: '/download' },
      { text: 'Verify', link: urls.verify, target: '_self', rel: '' },
      { text: 'GitHub', link: urls.github },
    ],
    sidebar: { '/guide/': docsSidebar, '/privacy/': docsSidebar },
    outline: { level: [2, 3], label: 'On this page' },
    search: { provider: 'local' },
    editLink: {
      pattern: `${urls.github}/edit/main/apps/site/docs/:path`,
      text: 'Suggest a change to this page',
    },
    docFooter: { prev: 'Previous', next: 'Next' },
    externalLinkIcon: true,
  },

  async transformHead({ pageData, siteConfig, title }): Promise<HeadConfig[]> {
    if (pageData.isNotFound || pageData.relativePath === '404.md') {
      return [['meta', { name: 'robots', content: 'noindex' }], ...analytics]
    }
    const frontmatter = pageData.frontmatter as Record<string, unknown>
    const description = frontmatter['description']
    if (typeof description !== 'string' || description.trim() === '') {
      throw new Error(`${pageData.relativePath}: add a description to the page frontmatter`)
    }
    const ogTitle = typeof frontmatter['ogTitle'] === 'string' ? frontmatter['ogTitle'] : ''
    const card = {
      eyebrow: eyebrowFor(pageData.relativePath),
      title: ogTitle || pageData.title || SITE_TITLE,
      description,
      host: new URL(urls.site).host,
    }
    const key = ogCacheKey(card, ogFingerprint)
    const image = `og/${pageSlug(pageData.relativePath)}.${key}.png`
    const result = await ensureOgImage({
      key,
      cacheDir: join(siteConfig.cacheDir, 'og'),
      outFile: join(siteConfig.outDir, image),
      render: () => renderOgCard(card),
    })
    ogStats[result]++
    return [
      ...pageHead({
        url: pageUrl(pageData.relativePath, urls.site),
        title,
        description,
        image: `${urls.site}/${image}`,
        imageAlt: `${card.title}. ${description}`,
        type: pageData.relativePath.startsWith('guide/') ? 'article' : 'website',
        siteName: SITE_TITLE,
      }),
      ...analytics,
    ]
  },

  async buildEnd(siteConfig) {
    writeFileSync(join(siteConfig.outDir, 'robots.txt'), robotsTxt(urls.site))

    const md = await createMarkdownRenderer(
      siteConfig.srcDir,
      siteConfig.markdown,
      siteConfig.site.base,
      siteConfig.logger,
    )
    const entries = loadReleaseNotes(RELEASES_DIR, { includeDrafts: false }).map((note) => ({
      note,
      html: adaptReleaseHtml(md.render(note.body), 0),
    }))
    writeFileSync(
      join(siteConfig.outDir, FEED_PATH),
      buildAtomFeed({ siteUrl: urls.site, entries }),
    )

    // After the pages: the CSP carries hashes of their inline scripts.
    writeHeaders('site', siteConfig.outDir, process.env)

    console.log(
      `site: Open Graph images: ${ogStats.rendered} rendered, ${ogStats.cached} from cache; ` +
        `changelog feed: ${entries.length} releases; analytics beacon: ${analytics.length > 0 ? 'on' : 'off'}`,
    )
  },
})
