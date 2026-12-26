import { describe, expect, it } from 'vitest'
import { breakLines, type ClusterMeasure } from './break.ts'
import { chooseSize } from './fit.ts'
import { itemize } from './itemize.ts'

// One cluster per character, each 0.5 em wide; spaces are whitespace.
function clusters(text: string): ClusterMeasure[] {
  return [...text].map((char, i) => ({
    start: i,
    end: i + 1,
    advance: 0.5,
    whitespace: char === ' ',
  }))
}

const everyOffset = (text: string) => new Set([...text].map((_, i) => i))
const slices = (text: string, lines: { start: number; end: number }[]) =>
  lines.map((line) => text.slice(line.start, line.end))

describe('breakLines', () => {
  it('keeps one line without a max width and drops trailing spaces', () => {
    const text = 'aa bb  '
    const lines = breakLines(clusters(text), {
      size: 10,
      letterSpacing: 0,
      graphemeStarts: everyOffset(text),
    })
    expect(slices(text, lines)).toEqual(['aa bb'])
    expect(lines[0]?.width).toBe(25)
  })

  it('breaks greedily at spaces', () => {
    const text = 'aa bb cc dd'
    const lines = breakLines(clusters(text), {
      size: 10,
      letterSpacing: 0,
      maxWidth: 30,
      graphemeStarts: everyOffset(text),
    })
    expect(slices(text, lines)).toEqual(['aa bb', 'cc dd'])
  })

  it('counts letter spacing between clusters only', () => {
    const text = 'aa bb'
    const options = { size: 10, letterSpacing: 1, graphemeStarts: everyOffset(text) }
    expect(breakLines(clusters(text), options)[0]?.width).toBe(29)
    expect(slices(text, breakLines(clusters(text), { ...options, maxWidth: 28.9 }))).toEqual([
      'aa',
      'bb',
    ])
  })

  it('splits words wider than the line at grapheme boundaries', () => {
    const text = 'abcdefgh ij'
    const lines = breakLines(clusters(text), {
      size: 10,
      letterSpacing: 0,
      maxWidth: 15,
      graphemeStarts: everyOffset(text),
    })
    expect(slices(text, lines)).toEqual(['abc', 'def', 'gh', 'ij'])
  })

  it('never splits inside a grapheme and keeps at least one per line', () => {
    const text = 'abcdef'
    const lines = breakLines(clusters(text), {
      size: 10,
      letterSpacing: 0,
      maxWidth: 4,
      graphemeStarts: new Set([0, 2, 4]),
    })
    expect(slices(text, lines)).toEqual(['ab', 'cd', 'ef'])
  })

  it('keeps leading spaces and returns one empty line for empty text', () => {
    const text = '  aa'
    expect(
      slices(
        text,
        breakLines(clusters(text), {
          size: 10,
          letterSpacing: 0,
          maxWidth: 100,
          graphemeStarts: everyOffset(text),
        }),
      ),
    ).toEqual(['  aa'])
    expect(breakLines([], { size: 10, letterSpacing: 0, graphemeStarts: new Set() })).toEqual([
      { start: 0, end: 0, width: 0 },
    ])
  })
})

describe('chooseSize', () => {
  it('keeps the size when it fits', () => {
    expect(chooseSize(40, 20, () => true)).toBe(40)
  })

  it('finds the largest size on the 0.25 pt grid that fits', () => {
    expect(chooseSize(40, 20, (size) => size <= 33.6)).toBe(33.5)
    expect(chooseSize(40, 20.1, (size) => size <= 33.5)).toBe(33.35)
  })

  it('returns the minimum when nothing fits', () => {
    expect(chooseSize(40, 20, () => false)).toBe(20)
  })
})

describe('itemize', () => {
  it('splits by script and attaches spaces and punctuation to the run before them', () => {
    const text = 'Priya प्रिया Sharma.'
    const items = itemize(text, [{ start: 0, end: text.length, span: 0 }])
    expect(items.map((item) => [text.slice(item.start, item.end), item.script])).toEqual([
      ['Priya ', 'Latin'],
      ['प्रिया ', 'Devanagari'],
      ['Sharma.', 'Latin'],
    ])
  })

  it('gives leading neutral characters to the first script and splits at span ends', () => {
    const text = '“प्रिया” Sharma'
    const items = itemize(text, [
      { start: 0, end: 4, span: 0 },
      { start: 4, end: text.length, span: 1 },
    ])
    expect(items.map((item) => [text.slice(item.start, item.end), item.script, item.span])).toEqual(
      [
        ['“प्र', 'Devanagari', 0],
        ['िया” ', 'Devanagari', 1],
        ['Sharma', 'Latin', 1],
      ],
    )
  })

  it('labels text without letters as Common', () => {
    expect(itemize('2026', [{ start: 0, end: 4, span: 0 }])).toEqual([
      { start: 0, end: 4, span: 0, script: 'Common' },
    ])
  })
})
