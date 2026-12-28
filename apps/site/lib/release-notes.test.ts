import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  adaptReleaseHtml,
  compareVersions,
  formatReleaseDate,
  loadReleaseNotes,
  parseReleaseNote,
  releaseAnchor,
  RELEASES_DIR,
  sortReleaseNotes,
} from './release-notes.ts'

const note = (frontmatter: string, body = 'Some notes.\n') => `---\n${frontmatter}\n---\n\n${body}`
const good = 'version: 2.1.0\ndate: 2027-03-01\nplatforms: [web, desktop]'

describe('parseReleaseNote', () => {
  it('reads the frontmatter and keeps the body for the GitHub Release', () => {
    const parsed = parseReleaseNote(
      'releases/2.1.0.md',
      note(`${good}\nhighlights:\n  - Faster export\n`, '## New\n\n- Things\n\n'),
    )
    expect(parsed).toEqual({
      version: '2.1.0',
      date: '2027-03-01',
      platforms: ['web', 'desktop'],
      highlights: ['Faster export'],
      draft: false,
      body: '## New\n\n- Things\n',
      file: 'releases/2.1.0.md',
    })
  })

  it('accepts Windows line endings, a BOM, drafts and pre-releases', () => {
    const source = `\uFEFF${note('version: 3.0.0-beta.1\r\ndate: 2027-05-01\r\nplatforms: [desktop]\r\ndraft: true')}`
    const parsed = parseReleaseNote('3.0.0-beta.1.md', source.replace(/\n/g, '\r\n'))
    expect(parsed.version).toBe('3.0.0-beta.1')
    expect(parsed.draft).toBe(true)
    expect(parsed.platforms).toEqual(['desktop'])
  })

  it.each([
    ['no frontmatter', 'Just notes', 'frontmatter block'],
    ['bad YAML', note('version: [2.1.0'), 'not valid YAML'],
    ['a list as frontmatter', note('- a'), 'key: value'],
    ['an unknown key', note(`${good}\ntitel: Hi`), 'unknown frontmatter key "titel"'],
    ['a missing version', note('date: 2027-03-01\nplatforms: [web]'), 'version'],
    ['a numeric version', note('version: 2.1\ndate: 2027-03-01\nplatforms: [web]'), 'version'],
    ['a missing date', note('version: 2.1.0\nplatforms: [web]'), 'date'],
    ['an impossible date', note('version: 2.1.0\ndate: 2027-02-30\nplatforms: [web]'), 'date'],
    [
      'a date with a time',
      note('version: 2.1.0\ndate: 2027-02-03T10:00\nplatforms: [web]'),
      'date',
    ],
    ['no platforms', note('version: 2.1.0\ndate: 2027-03-01\nplatforms: []'), 'platforms'],
    [
      'an unknown platform',
      note('version: 2.1.0\ndate: 2027-03-01\nplatforms: [mac]'),
      'platforms',
    ],
    [
      'a repeated platform',
      note('version: 2.1.0\ndate: 2027-03-01\nplatforms: [web, web]'),
      'platforms',
    ],
    ['empty highlights', note(`${good}\nhighlights: ['']`), 'highlights'],
    ['a text draft flag', note(`${good}\ndraft: "yes"`), 'draft'],
    ['an empty body', note(good, '\n  \n'), 'empty'],
  ])('rejects %s', (_case, source, message) => {
    expect(() => parseReleaseNote('2.1.0.md', source)).toThrow(message)
  })

  it('requires the file name to match the version', () => {
    expect(() => parseReleaseNote('releases/2.0.0.md', note(good))).toThrow(
      'file name must be 2.1.0.md',
    )
  })

  it('names the file in errors', () => {
    expect(() => parseReleaseNote('releases/2.1.0.md', 'x')).toThrow(/^releases\/2\.1\.0\.md: /)
  })
})

describe('compareVersions and sortReleaseNotes', () => {
  it('orders by semver, with pre-releases before the release', () => {
    const versions = ['2.0.0', '10.0.0', '2.0.0-beta.2', '2.0.0-beta.10', '2.1.0', '2.0.0-alpha']
    const sorted = [...versions].sort(compareVersions)
    expect(sorted).toEqual([
      '2.0.0-alpha',
      '2.0.0-beta.2',
      '2.0.0-beta.10',
      '2.0.0',
      '2.1.0',
      '10.0.0',
    ])
  })

  it('sorts notes newest first', () => {
    const make = (version: string) =>
      parseReleaseNote(`${version}.md`, note(good.replace('2.1.0', version)))
    expect(
      sortReleaseNotes([make('2.0.0'), make('2.10.0'), make('2.2.0')]).map((n) => n.version),
    ).toEqual(['2.10.0', '2.2.0', '2.0.0'])
  })
})

describe('loadReleaseNotes', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  const write = (files: Record<string, string>) => {
    dir = mkdtempSync(join(tmpdir(), 'certinova-releases-'))
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
    return dir
  }

  it('leaves drafts out unless asked, and skips the README', () => {
    const folder = write({
      'README.md': '# Release notes',
      '2.0.0.md': note('version: 2.0.0\ndate: 2027-01-31\nplatforms: [web]'),
      '2.1.0.md': note('version: 2.1.0\ndate: 2027-03-01\nplatforms: [web]\ndraft: true'),
    })
    expect(loadReleaseNotes(folder, { includeDrafts: false }).map((n) => n.version)).toEqual([
      '2.0.0',
    ])
    expect(loadReleaseNotes(folder, { includeDrafts: true }).map((n) => n.version)).toEqual([
      '2.1.0',
      '2.0.0',
    ])
  })

  it('fails on the first bad file', () => {
    const folder = write({ '2.0.0.md': note('version: 2.0.0\nplatforms: [web]') })
    expect(() => loadReleaseNotes(folder, { includeDrafts: true })).toThrow('2.0.0.md: date')
  })

  it('checks every release note in the repository', () => {
    expect(() => loadReleaseNotes(RELEASES_DIR, { includeDrafts: true })).not.toThrow()
  })
})

describe('formatting', () => {
  it('formats dates without the machine locale', () => {
    expect(formatReleaseDate('2027-01-31')).toBe('31 January 2027')
    expect(formatReleaseDate('2026-12-01')).toBe('1 December 2026')
  })

  it('makes anchors from versions', () => {
    expect(releaseAnchor('2.0.0')).toBe('v2-0-0')
    expect(releaseAnchor('3.0.0-beta.1')).toBe('v3-0-0-beta-1')
  })

  it('shifts headings and drops their ids and anchor links', () => {
    const html =
      '<h2 id="new" tabindex="-1">New <a class="header-anchor" href="#new" aria-label="Permalink">&#8203;</a></h2><p id="keep">x</p><h6>Deep</h6>'
    expect(adaptReleaseHtml(html)).toBe('<h3>New </h3><p id="keep">x</p><h6>Deep</h6>')
    expect(adaptReleaseHtml('<h2 id="a">A</h2>', 0)).toBe('<h2>A</h2>')
  })
})
