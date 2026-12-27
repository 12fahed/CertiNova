import { describe, expect, it } from 'vitest'
import { buildRecipientsCsv, csvCell, csvRowsFrom, findEmailColumn } from './csv.ts'
import type { RowOutcome } from './outcome.ts'

describe('recipients CSV', () => {
  it('writes a BOM, CRLF lines and only the columns that have data', () => {
    const csv = buildRecipientsCsv([
      { name: 'Ada', fileName: 'Ada.pdf' },
      { name: 'Grace', fileName: 'Grace.pdf' },
    ])
    expect(csv).toBe('\uFEFFName,File name\r\nAda,Ada.pdf\r\nGrace,Grace.pdf\r\n')
  })

  it('adds email, verify link and short ID', () => {
    const csv = buildRecipientsCsv([
      {
        name: 'Ada',
        email: 'ada@example.com',
        fileName: 'Ada.pdf',
        verifyUrl: 'https://v.example/#a.b',
        shortId: 'K7QX-2M9D',
      },
      { name: 'Grace', fileName: 'Grace.pdf' },
    ])
    expect(csv.split('\r\n')).toEqual([
      '\uFEFFName,Email,File name,Verify link,Short ID',
      'Ada,ada@example.com,Ada.pdf,https://v.example/#a.b,K7QX-2M9D',
      'Grace,,Grace.pdf,,',
      '',
    ])
  })

  it('quotes commas, quotes, line breaks and edge spaces', () => {
    expect(csvCell('Rao, Ananya')).toBe('"Rao, Ananya"')
    expect(csvCell('The "Best"')).toBe('"The ""Best"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell(' padded')).toBe('" padded"')
    expect(csvCell('प्रिया शर्मा')).toBe('प्रिया शर्मा')
  })

  it('defuses cells a spreadsheet would run as formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"')
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('-2')).toBe("'-2")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('\tcmd')).toBe("'\tcmd")
    expect(csvCell('\rcmd')).toBe('"\'\rcmd"')
    expect(csvCell('a=b')).toBe('a=b')
  })

  it('takes issued rows from outcomes', () => {
    const base = { kind: 'verifiable', photos: [] } as const
    const record = { url: 'https://v.example/#x.y', shortId: 'AAAA-BBBB' } as NonNullable<
      RowOutcome['record']
    >
    const rows: RowOutcome[] = [
      { ...base, index: 0, number: 1, name: 'Ada', status: 'ok', fileName: 'Ada.pdf', record },
      {
        ...base,
        index: 1,
        number: 2,
        name: 'Bad',
        status: 'failed',
        fileName: '',
        failure: { code: 'x', message: '' },
      },
    ]
    expect(csvRowsFrom(rows)).toEqual([
      {
        name: 'Ada',
        fileName: 'Ada.pdf',
        shortId: 'AAAA-BBBB',
        verifyUrl: 'https://v.example/#x.y',
      },
    ])
    expect(csvRowsFrom([{ ...rows[0]!, kind: 'sample' }])[0]).not.toHaveProperty('verifyUrl')
  })

  it('finds the email column by its header', () => {
    expect(findEmailColumn(['Name', ' E-mail '])).toBe(' E-mail ')
    expect(findEmailColumn(['Name', 'Course'])).toBeNull()
  })
})
