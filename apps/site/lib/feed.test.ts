import { describe, expect, it } from 'vitest'
import { buildAtomFeed, escapeXml } from './feed.ts'

describe('buildAtomFeed', () => {
  const siteUrl = 'https://certinova.example'

  it('lists releases with links to their changelog anchors', () => {
    const feed = buildAtomFeed({
      siteUrl,
      entries: [
        {
          note: { version: '2.1.0', date: '2027-03-01', platforms: ['web', 'desktop'] },
          html: '<p>B & C</p>',
        },
        { note: { version: '2.0.0', date: '2027-01-31', platforms: ['web'] }, html: '<p>A</p>' },
      ],
    })
    expect(feed).toMatch(
      /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/,
    )
    expect(feed).toContain(
      '<link rel="self" type="application/atom+xml" href="https://certinova.example/changelog.xml"/>',
    )
    expect(feed).toContain('<updated>2027-03-01T00:00:00Z</updated>')
    expect(feed).toContain('<id>https://certinova.example/changelog#v2-1-0</id>')
    expect(feed).toContain('<title>CertiNova 2.1.0 (Web and Desktop)</title>')
    expect(feed).toContain('<title>CertiNova 2.0.0 (Web)</title>')
    expect(feed).toContain('<content type="html">&lt;p&gt;B &amp; C&lt;/p&gt;</content>')
    expect(feed.indexOf('2.1.0')).toBeLessThan(feed.indexOf('2.0.0'))
  })

  it('is valid and reproducible with no releases', () => {
    const feed = buildAtomFeed({ siteUrl, entries: [] })
    expect(feed).not.toContain('<entry>')
    expect(feed).toContain('<updated>2026-01-01T00:00:00Z</updated>')
    expect(buildAtomFeed({ siteUrl, entries: [] })).toBe(feed)
  })
})

describe('escapeXml', () => {
  it('escapes the five XML characters', () => {
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;',
    )
  })
})
