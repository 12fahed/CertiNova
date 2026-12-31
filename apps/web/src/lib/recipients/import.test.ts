import { describe, expect, it } from 'vitest'
import { formatDateCode, formatNumber, plainNumber } from './cell-format.ts'
import { parseCsv } from './csv.ts'
import { detectDelimiter, fieldCounts } from './delimiter.ts'
import { decodeText } from './encoding.ts'
import { buildXlsx } from './fixtures/xlsx.ts'
import { firstRowLooksLikeData } from './header.ts'
import { parsePaste } from './paste.ts'
import {
  buildTable,
  ImportError,
  importLimits,
  listSource,
  MAX_FILE_BYTES,
  MAX_ROWS,
  manualTable,
  toRecords,
  uniqueColumns,
  warningMessage,
} from './table.ts'
import { checkXlsxBytes, openWorkbook } from './xlsx.ts'

const utf8 = (text: string) => new TextEncoder().encode(text)

function utf16(text: string, littleEndian: boolean, bom = true): Uint8Array {
  const out = new Uint8Array((text.length + (bom ? 1 : 0)) * 2)
  const view = new DataView(out.buffer)
  let offset = 0
  if (bom) {
    view.setUint16(0, 0xfeff, littleEndian)
    offset = 2
  }
  for (let i = 0; i < text.length; i++)
    view.setUint16(offset + i * 2, text.charCodeAt(i), littleEndian)
  return out
}

/** Windows-1252 for Latin-1 range text: one byte per character. */
const cp1252 = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0)))

const SAMPLE = 'Name,Course\nPriya Sharma,Data Science\nJosé Müller,Design\n'

describe('decodeText', () => {
  it('reads UTF-8 with and without a BOM', () => {
    expect(decodeText(utf8(SAMPLE))).toMatchObject({ text: SAMPLE, encoding: 'utf-8', bom: false })
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(SAMPLE)])
    expect(decodeText(bom)).toMatchObject({ text: SAMPLE, encoding: 'utf-8', bom: true })
  })

  it('reads UTF-16 LE and BE by their BOM, and LE without one', () => {
    expect(decodeText(utf16(SAMPLE, true))).toMatchObject({ text: SAMPLE, encoding: 'utf-16le' })
    expect(decodeText(utf16(SAMPLE, false))).toMatchObject({ text: SAMPLE, encoding: 'utf-16be' })
    expect(decodeText(utf16(SAMPLE, true, false))).toMatchObject({
      text: SAMPLE,
      encoding: 'utf-16le',
      bom: false,
    })
  })

  it('falls back to Windows-1252 and says it guessed', () => {
    const decoded = decodeText(cp1252(SAMPLE))
    expect(decoded).toMatchObject({ text: SAMPLE, encoding: 'windows-1252', guessed: true })
  })
})

describe('delimiter detection', () => {
  it('finds comma, semicolon, tab and pipe', () => {
    expect(detectDelimiter('a,b,c\n1,2,3\n4,5,6')).toBe(',')
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';')
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t')
    expect(detectDelimiter('a|b\n1|2')).toBe('|')
  })

  it('prefers the consistent delimiter over one that appears inside values', () => {
    const european = 'Name;Score\nPriya;1,5\nRahul;2,25\nAsha;3\n'
    expect(detectDelimiter(european)).toBe(';')
    const commas = 'Name,Note\nPriya,"a;b"\nRahul,c;d;e\nAsha,x\n'
    expect(detectDelimiter(commas)).toBe(',')
  })

  it('ignores delimiters and line breaks inside quotes', () => {
    const text = 'Name,Address\n"Sharma, Priya","12 Road\nPune"\n"Rahul",Delhi\n'
    expect(fieldCounts(text, ',')).toEqual([2, 2, 2])
    expect(detectDelimiter(text)).toBe(',')
  })

  it('treats a single column as comma separated', () => {
    expect(detectDelimiter('Name\nPriya\nRahul')).toBe(',')
  })
})

describe('parseCsv', () => {
  it('parses UTF-8, BOM, UTF-16 and Windows-1252 files the same way', () => {
    const files = [
      utf8(SAMPLE),
      new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(SAMPLE)]),
      utf16(SAMPLE, true),
      cp1252(SAMPLE),
    ]
    for (const bytes of files) {
      const { table } = parseCsv(bytes)
      expect(table.columns).toEqual(['Name', 'Course'])
      expect(table.rows).toEqual([
        ['Priya Sharma', 'Data Science'],
        ['José Müller', 'Design'],
      ])
    }
    expect(parseCsv(cp1252(SAMPLE)).meta.warnings).toEqual([
      { kind: 'encoding-guessed', encoding: 'windows-1252' },
    ])
  })

  it('reads semicolon, tab and pipe files with Hindi names', () => {
    for (const d of [';', '\t', '|']) {
      const text = `नाम${d}पाठ्यक्रम\nप्रिया शर्मा${d}डेटा\nराहुल वर्मा${d}डिज़ाइन\n`
      const { table, meta } = parseCsv(utf8(text), { fileName: 'list.csv' })
      expect(meta).toMatchObject({ delimiter: d, encoding: 'utf-8', fileName: 'list.csv' })
      expect(table.columns).toEqual(['नाम', 'पाठ्यक्रम'])
      expect(table.rows[0]).toEqual(['प्रिया शर्मा', 'डेटा'])
    }
  })

  it('keeps quoted line breaks, leading zeros and trims cells', () => {
    const text =
      'Name,Address,Pin\r\n"Priya","12 Road\r\nPune",  007  \r\n\r\n,,\r\nRahul,Delhi,0110\r\n'
    const { table } = parseCsv(utf8(text))
    expect(table.rows).toEqual([
      ['Priya', '12 Road\r\nPune', '007'],
      ['Rahul', 'Delhi', '0110'],
    ])
  })

  it('names blank and repeated headers and drops unnamed empty columns', () => {
    const text = 'Name,,name,Course,\nPriya,x,y,Data,\n'
    const { table } = parseCsv(utf8(text))
    expect(table.columns).toEqual(['Name', 'Column 2', 'name (2)', 'Course'])
    expect(table.rows).toEqual([['Priya', 'x', 'y', 'Data']])
  })

  it('reports an unclosed quote', () => {
    const { meta } = parseCsv(utf8('Name,Course\nPriya,"Data\nRahul,Design\n'))
    expect(meta.warnings.some((w) => w.kind === 'malformed')).toBe(true)
  })

  it('reads a first row of names as data, and the user can override it', () => {
    const text =
      'Priya Sharma,priya@example.com\nRahul Verma,rahul@example.com\nAsha Rao,asha@example.com\n'
    const auto = parseCsv(utf8(text))
    expect(auto.meta).toMatchObject({ hasHeader: false, headerLooksLikeData: true })
    expect(auto.table.columns).toEqual(['Column 1', 'Column 2'])
    expect(auto.table.rows).toHaveLength(3)
    const forced = parseCsv(utf8(text), { hasHeader: true })
    expect(forced.table.columns).toEqual(['Priya Sharma', 'priya@example.com'])
  })

  it('keeps a normal header', () => {
    const { meta } = parseCsv(utf8('Full Name,Email\nPriya Sharma,priya@example.com\n'))
    expect(meta).toMatchObject({ hasHeader: true, headerLooksLikeData: false })
  })

  it('rejects files over 20 MB', () => {
    expect(() => parseCsv(new Uint8Array(20_000_001))).toThrow(ImportError)
  })
})

describe('header guess', () => {
  it('needs every cell to look like data and match the column below', () => {
    expect(firstRowLooksLikeData([['Priya Sharma'], ['Rahul Verma'], ['Asha Rao']])).toBe(true)
    expect(firstRowLooksLikeData([['प्रिया शर्मा'], ['राहुल वर्मा']])).toBe(true)
    expect(firstRowLooksLikeData([['Father Name'], ['Rahul Verma']])).toBe(false)
    expect(firstRowLooksLikeData([['Participants'], ['Rahul Verma']])).toBe(false)
    expect(
      firstRowLooksLikeData([
        ['Priya Sharma', 'Course'],
        ['Rahul Verma', 'Data'],
      ]),
    ).toBe(false)
    expect(
      firstRowLooksLikeData([
        ['1', 'Priya Sharma'],
        ['2', 'Rahul Verma'],
      ]),
    ).toBe(true)
  })
})

describe('table model', () => {
  it('limits lists on the web only', () => {
    expect(importLimits('web')).toEqual({ maxFileBytes: 20_000_000, maxRows: 50_000 })
    expect(importLimits('desktop')).toEqual({ maxFileBytes: Infinity, maxRows: Infinity })
    // Tests build the web app.
    expect([MAX_FILE_BYTES, MAX_ROWS]).toEqual([20_000_000, 50_000])
  })

  it('caps rows and columns and reports it', () => {
    const raw = [['A', 'B', 'C'], ...Array.from({ length: 5 }, (_, i) => [`${i}`, 'x', 'y'])]
    const built = buildTable(raw, { hasHeader: true, maxRows: 3, maxColumns: 2 })
    expect(built.table.columns).toEqual(['A', 'B'])
    expect(built.table.rows).toHaveLength(3)
    expect(built.warnings).toEqual([
      { kind: 'columns-truncated', kept: 2, total: 3 },
      { kind: 'rows-truncated', kept: 3, total: 5 },
    ])
    expect(warningMessage(built.warnings[1]!)).toBe(
      'The list has 5 rows. Only the first 3 were kept.',
    )
  })

  it('makes names unique without clashing with later headers', () => {
    expect(uniqueColumns(['Name', 'Name', 'Name (2)', ''])).toEqual([
      'Name',
      'Name (3)',
      'Name (2)',
      'Column 4',
    ])
  })

  it('turns rows into records and lists into storage sources', () => {
    const table = { columns: ['Name', 'Course'], rows: [['Priya', 'Data']] }
    expect(toRecords(table)).toEqual([{ Name: 'Priya', Course: 'Data' }])
    expect(manualTable(['Name', 'Course'])).toEqual({ columns: ['Name', 'Course'], rows: [] })
    expect(
      listSource({
        source: 'xlsx',
        fileName: 'a.xlsx',
        sheetName: 'S1',
        hasHeader: true,
        headerLooksLikeData: false,
        warnings: [],
      }),
    ).toEqual({ kind: 'xlsx', name: 'a.xlsx', sheet: 'S1' })
  })
})

describe('parsePaste', () => {
  it('reads tab-separated cells from a spreadsheet', () => {
    const text = 'Name\tCourse\r\nPriya Sharma\tData\r\n"Rahul\nVerma"\tDesign\r\n'
    const { table, meta } = parsePaste(text)
    expect(meta).toMatchObject({ source: 'paste', delimiter: '\t', hasHeader: true })
    expect(table.columns).toEqual(['Name', 'Course'])
    expect(table.rows[1]).toEqual(['Rahul\nVerma', 'Design'])
  })

  it('reads one name per line into a Name column', () => {
    const { table, meta } = parsePaste('Priya Sharma\n\nRahul Verma\nप्रिया शर्मा\n')
    expect(meta.hasHeader).toBe(false)
    expect(table).toEqual({
      columns: ['Name'],
      rows: [['Priya Sharma'], ['Rahul Verma'], ['प्रिया शर्मा']],
    })
  })

  it('uses a header word on the first line as the header', () => {
    const { table } = parsePaste('Full name\nPriya\nRahul')
    expect(table.columns).toEqual(['Full name'])
    expect(table.rows).toEqual([['Priya'], ['Rahul']])
  })

  it('rejects empty text', () => {
    expect(() => parsePaste('  \n ')).toThrow(ImportError)
  })
})

describe('cell formatting', () => {
  it('drops float noise and never writes an exponent', () => {
    expect(plainNumber('0.30000000000000004')).toBe('0.3')
    expect(plainNumber('1.2345678901234568E+17')).toBe('123456789012346000')
    expect(plainNumber('987654321012')).toBe('987654321012')
    expect(plainNumber('1E-7')).toBe('0.0000001')
    expect(plainNumber('-42.50')).toBe('-42.5')
    expect(plainNumber('0')).toBe('0')
  })

  it('applies simple number formats', () => {
    expect(formatNumber('123', '00000')).toBe('00123')
    expect(formatNumber('2.5', '0.00')).toBe('2.50')
    expect(formatNumber('1234567.891', '#,##0.00')).toBe('1,234,567.89')
    expect(formatNumber('0.125', '0.0%')).toBe('12.5%')
    expect(formatNumber('7', '"Rs" 0;-0')).toBe('7')
  })

  it('applies date format codes', () => {
    const date = new Date(Date.UTC(2025, 11, 9, 14, 5, 9))
    expect(formatDateCode(date, 'dd/mm/yyyy')).toBe('09/12/2025')
    expect(formatDateCode(date, 'd mmmm yyyy')).toBe('9 December 2025')
    expect(formatDateCode(date, '[$-409]mmm d, yyyy;@')).toBe('Dec 9, 2025')
    expect(formatDateCode(date, 'dddd, d-mmm-yy')).toBe('Tuesday, 9-Dec-25')
    expect(formatDateCode(date, 'h:mm AM/PM')).toBe('2:05 PM')
    expect(formatDateCode(date, 'hh:mm:ss')).toBe('14:05:09')
    expect(formatDateCode(date, '[$-F800]dddd, mmmm dd, yyyy')).toBeNull()
  })
})

describe('xlsx', () => {
  const workbook = () =>
    buildXlsx([
      { name: 'Notes', rows: [] },
      {
        name: 'Recipients',
        rows: [
          [
            'Name',
            'Issued',
            'Pin',
            'Score',
            'Passed',
            'Total',
            'Roll',
            'Big ID',
            'Joined',
            'Fee',
            'Long date',
          ],
          [
            'प्रिया शर्मा',
            { s: 1, v: '46000' },
            { s: 2, v: '123' },
            { v: '0.30000000000000004' },
            { t: 'b', v: '1' },
            { f: 'SUM(1,2)', v: '3' },
            '007',
            { v: '1.2345678901234568E+17' },
            { s: 3, v: '45000' },
            { s: 4, v: '2.5' },
            { s: 5, v: '46000' },
          ],
          [
            '  Rahul Verma ',
            null,
            null,
            null,
            { t: 'b', v: '0' },
            null,
            '',
            null,
            null,
            null,
            null,
          ],
        ],
      },
    ])

  it('lists sheets and picks the first with data', async () => {
    const book = await openWorkbook(workbook(), { fileName: 'list.xlsx' })
    expect(book.sheets).toEqual([
      { name: 'Notes', rows: 0 },
      { name: 'Recipients', rows: 3 },
    ])
    expect(book.defaultSheet).toBe('Recipients')
  })

  it('turns cells into the text the sheet shows', async () => {
    const book = await openWorkbook(workbook(), { fileName: 'list.xlsx' })
    const { table, meta } = book.read('Recipients')
    expect(meta).toMatchObject({ source: 'xlsx', sheetName: 'Recipients', fileName: 'list.xlsx' })
    expect(table.columns[0]).toBe('Name')
    expect(table.rows[0]).toEqual([
      'प्रिया शर्मा',
      '09/12/2025',
      '00123',
      '0.3',
      'TRUE',
      '3',
      '007',
      '123456789012346000',
      '2023-03-15',
      '2.50',
      '9 December 2025',
    ])
    expect(table.rows[1]).toEqual(['Rahul Verma', '', '', '', 'FALSE', '', '', '', '', '', ''])
  })

  it('stays small enough to build in tests', () => {
    expect(workbook().length).toBeLessThan(20_000)
  })

  it('rejects .xls, other files, unknown sheets and broken workbooks', async () => {
    const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])
    expect(() => checkXlsxBytes(xls)).toThrow(/old Excel file/)
    expect(() => checkXlsxBytes(utf8('Name,Course'))).toThrow(/not an Excel/)
    const book = await openWorkbook(workbook())
    expect(() => book.read('Missing')).toThrow(ImportError)
    const broken = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
    await expect(openWorkbook(broken)).rejects.toMatchObject({ code: 'unreadable' })
  })

  it('caps columns at 200', async () => {
    const wide = buildXlsx([
      {
        name: 'Wide',
        rows: [Array.from({ length: 205 }, (_, i) => `C${i}`), Array(205).fill('x')],
      },
    ])
    const { table, meta } = (await openWorkbook(wide)).read('Wide')
    expect(table.columns).toHaveLength(200)
    expect(meta.warnings).toContainEqual({ kind: 'columns-truncated', kept: 200, total: 205 })
  })
})
