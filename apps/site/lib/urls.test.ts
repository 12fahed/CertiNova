import { describe, expect, it } from 'vitest'
import { DEV_URLS, expandUrlAlias, normalizeUrl, resolveSiteUrls, urlAliasPlugin } from './urls.ts'

const urls = {
  site: 'https://site.test',
  app: 'https://app.test',
  verify: 'https://verify.test',
  directory: 'https://directory.test',
  github: 'https://github.com/example/repo',
}

describe('resolveSiteUrls', () => {
  it('uses local dev addresses when nothing is set', () => {
    const { urls: resolved, defaulted } = resolveSiteUrls({})
    expect(resolved).toEqual(DEV_URLS)
    expect(defaulted).toEqual(['SITE_URL', 'APP_URL', 'VERIFY_URL', 'DIRECTORY_URL'])
  })

  it('reads each address from its env var and drops trailing slashes', () => {
    const { urls: resolved, defaulted } = resolveSiteUrls({
      SITE_URL: 'https://certinova.example/',
      APP_URL: ' https://app.certinova.example ',
      VERIFY_URL: 'https://verify.certinova.example',
      DIRECTORY_URL: 'https://directory.certinova.example/',
      GITHUB_URL: 'https://github.com/example/fork/',
    })
    expect(resolved).toEqual({
      site: 'https://certinova.example',
      app: 'https://app.certinova.example',
      verify: 'https://verify.certinova.example',
      directory: 'https://directory.certinova.example',
      github: 'https://github.com/example/fork',
    })
    expect(defaulted).toEqual([])
  })

  it('treats an empty value as unset', () => {
    expect(resolveSiteUrls({ SITE_URL: '  ' }).urls.site).toBe(DEV_URLS.site)
  })

  it('keeps a base path', () => {
    expect(normalizeUrl('https://example.org/certinova/', 'SITE_URL')).toBe(
      'https://example.org/certinova',
    )
  })

  it.each([
    ['not a url', 'not a valid URL'],
    ['ftp://example.org', 'https:// or http://'],
    ['https://example.org/?a=1', 'plain address'],
    ['https://example.org/#top', 'plain address'],
    ['https://user:pass@example.org', 'plain address'],
  ])('rejects %s', (value, message) => {
    expect(() => resolveSiteUrls({ APP_URL: value })).toThrow(message)
  })
})

describe('expandUrlAlias', () => {
  it.each([
    ['app:/', 'https://app.test/'],
    ['app:', 'https://app.test'],
    ['verify:/', 'https://verify.test/'],
    ['github:/issues', 'https://github.com/example/repo/issues'],
    ['releases:', 'https://github.com/example/repo/releases'],
    ['releases:/latest', 'https://github.com/example/repo/releases/latest'],
    ['directory:/v1/events', 'https://directory.test/v1/events'],
    ['github:#readme', 'https://github.com/example/repo#readme'],
  ])('expands %s', (href, expected) => {
    expect(expandUrlAlias(href, urls)).toBe(expected)
  })

  it.each(['/guide/teams', 'https://example.org', 'mailto:someone', 'app:x', 'unknown:/'])(
    'leaves %s alone',
    (href) => {
      expect(expandUrlAlias(href, urls)).toBeNull()
    },
  )
})

describe('urlAliasPlugin', () => {
  it('rewrites link hrefs, including nested inline tokens', () => {
    const token = (type: string, href: string | null, children: unknown[] | null = null) => {
      const attrs = new Map<string, string>(href ? [['href', href]] : [])
      return {
        type,
        children,
        attrGet: (name: string) => attrs.get(name) ?? null,
        attrSet: (name: string, value: string) => void attrs.set(name, value),
      }
    }
    const link = token('link_open', 'app:/')
    const other = token('link_open', '/guide/faq')
    const tokens = [token('inline', null, [link, other])]
    let rule: ((state: { tokens: typeof tokens }) => void) | undefined
    urlAliasPlugin(urls)({ core: { ruler: { push: (_name, fn) => (rule = fn as never) } } })
    rule?.({ tokens })
    expect(link.attrGet('href')).toBe('https://app.test/')
    expect(other.attrGet('href')).toBe('/guide/faq')
  })
})
