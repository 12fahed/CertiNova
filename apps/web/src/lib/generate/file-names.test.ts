import { describe, expect, it } from 'vitest'
import {
  MAX_FILE_NAME_BYTES,
  createFileNamer,
  exampleFileName,
  sanitizeFileName,
  unknownTokens,
} from './file-names.ts'
import { testDesign } from './testing.ts'

const design = testDesign()
const row = (values: Record<string, string>, number = 1) => ({
  number,
  values,
  shortId: 'K7QX-2M9D',
  issueDate: new Date(Date.UTC(2027, 2, 28)),
})
const bytes = (text: string) => new TextEncoder().encode(text).length

describe('file names', () => {
  it('fills the default pattern', () => {
    expect(
      exampleFileName({
        design,
        projectTitle: 'Spring Hackathon',
        extension: 'pdf',
        row: row({ name: 'Ananya Rao' }),
      }),
    ).toBe('Ananya Rao - Spring Hackathon.pdf')
  })

  it('knows every token and keeps unknown ones as typed', () => {
    const namer = createFileNamer({
      design,
      projectTitle: 'P',
      extension: 'png',
      pattern: '{row} {name} {course} {short-id} {date} {project} {nope}',
    })
    expect(namer.next(row({ name: 'Ada', course: 'Math' }, 7))).toBe(
      '7 Ada Math K7QX-2M9D 2027-03-28 P {nope}.png',
    )
    expect(unknownTokens('{name} {nope} {course}', design)).toEqual(['nope'])
  })

  it('replaces reserved characters and trims dots and spaces', () => {
    expect(sanitizeFileName('  ..AC/DC: <live>?*|"\\ \u0007  ', 'pdf')).toBe('AC_DC_ _live_ _.pdf')
    expect(sanitizeFileName('Name. . ', 'pdf')).toBe('Name.pdf')
    expect(sanitizeFileName('a\n\tb', 'pdf')).toBe('a_b.pdf')
    expect(sanitizeFileName('...', 'pdf')).toBe('')
  })

  it('avoids Windows device names', () => {
    expect(sanitizeFileName('CON', 'pdf')).toBe('_CON.pdf')
    expect(sanitizeFileName('lpt1.backup', 'pdf')).toBe('_lpt1.backup.pdf')
    expect(sanitizeFileName('Console', 'pdf')).toBe('Console.pdf')
  })

  it('normalises to NFC and cuts long names at a letter boundary', () => {
    expect(sanitizeFileName('Rene\u0301', 'pdf')).toBe('René.pdf')
    const long = sanitizeFileName('क्षत्रिय '.repeat(30), 'pdf')
    expect(bytes(long)).toBeLessThanOrEqual(MAX_FILE_NAME_BYTES)
    expect(long.endsWith('.pdf')).toBe(true)
    expect(long).not.toContain('\uFFFD')
    const emoji = sanitizeFileName('👩🏽‍💻'.repeat(40), 'png')
    expect(bytes(emoji)).toBeLessThanOrEqual(MAX_FILE_NAME_BYTES)
    expect(
      [...new Intl.Segmenter().segment(emoji.slice(0, -4))].every((s) => s.segment === '👩🏽‍💻'),
    ).toBe(true)
  })

  it('numbers repeats, ignoring case, and falls back for empty names', () => {
    const namer = createFileNamer({
      design,
      projectTitle: 'P',
      extension: 'pdf',
      pattern: '{name}',
    })
    expect(namer.next(row({ name: 'Ada' }))).toBe('Ada.pdf')
    expect(namer.next(row({ name: 'ada' }))).toBe('ada (2).pdf')
    expect(namer.next(row({ name: 'ADA' }))).toBe('ADA (3).pdf')
    expect(namer.next(row({ name: 'Ada (2)' }))).toBe('Ada (2) (2).pdf')
    expect(namer.next(row({ name: '' }, 9))).toBe('Certificate 9.pdf')
    const longName = 'x'.repeat(200)
    const first = namer.next(row({ name: longName }))
    const second = namer.next(row({ name: longName }))
    expect(second.endsWith(' (2).pdf')).toBe(true)
    expect(bytes(first)).toBeLessThanOrEqual(MAX_FILE_NAME_BYTES)
    expect(bytes(second)).toBeLessThanOrEqual(MAX_FILE_NAME_BYTES)
  })
})
