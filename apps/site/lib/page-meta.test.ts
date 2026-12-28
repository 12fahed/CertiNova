import { describe, expect, it } from 'vitest'
import { pageHead, pagePath, pageSlug, pageUrl, robotsTxt } from './page-meta.ts'

describe('pagePath', () => {
  it.each([
    ['index.md', '/'],
    ['download.md', '/download'],
    ['guide/teams.md', '/guide/teams'],
    ['guide/index.md', '/guide/'],
    ['privacy/usage.md', '/privacy/usage'],
    ['guide\\faq.md', '/guide/faq'],
  ])('%s → %s', (file, path) => {
    expect(pagePath(file)).toBe(path)
  })
})

describe('pageSlug', () => {
  it.each([
    ['index.md', 'home'],
    ['privacy.md', 'privacy'],
    ['privacy/usage.md', 'privacy-usage'],
    ['guide/getting-started.md', 'guide-getting-started'],
    ['guide/index.md', 'guide'],
  ])('%s → %s', (file, slug) => {
    expect(pageSlug(file)).toBe(slug)
  })
})

describe('pageHead', () => {
  const head = pageHead({
    url: pageUrl('guide/teams.md', 'https://certinova.example'),
    title: 'Teams | CertiNova',
    description: 'Work together.',
    image: 'https://certinova.example/og/guide-teams.abc.png',
    imageAlt: 'Teams. Work together.',
    type: 'article',
    siteName: 'CertiNova',
  })
  const find = (key: string) =>
    head.find(
      ([, attrs]) => attrs['property'] === key || attrs['name'] === key || attrs['rel'] === key,
    )

  it('sets the canonical URL', () => {
    expect(find('canonical')?.[1]['href']).toBe('https://certinova.example/guide/teams')
  })

  it('sets Open Graph and a large Twitter card', () => {
    expect(find('og:url')?.[1]['content']).toBe('https://certinova.example/guide/teams')
    expect(find('og:title')?.[1]['content']).toBe('Teams | CertiNova')
    expect(find('og:description')?.[1]['content']).toBe('Work together.')
    expect(find('og:type')?.[1]['content']).toBe('article')
    expect(find('og:image')?.[1]['content']).toBe(
      'https://certinova.example/og/guide-teams.abc.png',
    )
    expect(find('og:image:width')?.[1]['content']).toBe('1200')
    expect(find('og:image:height')?.[1]['content']).toBe('630')
    expect(find('twitter:card')?.[1]['content']).toBe('summary_large_image')
    expect(find('twitter:image')?.[1]['content']).toBe(
      'https://certinova.example/og/guide-teams.abc.png',
    )
  })
})

describe('robotsTxt', () => {
  it('allows everything and points to the sitemap', () => {
    expect(robotsTxt('https://certinova.example')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://certinova.example/sitemap.xml\n',
    )
  })
})
