/** Words that start a header cell; a first row with one of them is a header. */
const HEADER_WORDS = new Set([
  'name',
  'names',
  'full',
  'first',
  'last',
  'surname',
  'recipient',
  'participant',
  'student',
  'candidate',
  'attendee',
  'email',
  'e-mail',
  'mail',
  'phone',
  'mobile',
  'course',
  'program',
  'programme',
  'date',
  'roll',
  'id',
  'no',
  'no.',
  'sr',
  's.no',
  'sl',
  'serial',
  'score',
  'grade',
  'title',
  'photo',
  'नाम',
  'पूरा',
])

type Kind = 'number' | 'date' | 'email' | 'person' | 'text' | 'empty'

const NUMBER = /^[-+]?[\d,]*\.?\d+%?$/
const DATE = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2} [A-Za-z]{3,9},? \d{2,4})$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LATIN_NAME_PART = /^\p{Lu}[\p{Ll}\p{M}'’.-]*$/u
const DEVANAGARI_PART = /^[\p{Script=Devanagari}\p{M}.]+$/u

function cellKind(cell: string): Kind {
  const value = cell.trim()
  if (value === '') return 'empty'
  if (NUMBER.test(value)) return 'number'
  if (DATE.test(value)) return 'date'
  if (EMAIL.test(value)) return 'email'
  const parts = value.split(/\s+/)
  if (
    parts.length >= 2 &&
    parts.length <= 5 &&
    (parts.every((p) => LATIN_NAME_PART.test(p)) || parts.every((p) => DEVANAGARI_PART.test(p)))
  ) {
    return 'person'
  }
  return 'text'
}

function hasHeaderWord(cell: string): boolean {
  return cell
    .trim()
    .toLocaleLowerCase()
    .split(/[\s_:/()-]+/)
    .some((word) => HEADER_WORDS.has(word))
}

/**
 * Whether the first row reads like a recipient rather than a header. Every cell must be data-like
 * (a number, date, email or a person's name) with no header word in it, and of the kind most of
 * the column below has, so "Priya Sharma" over more names reads as data.
 */
export function firstRowLooksLikeData(rows: readonly (readonly string[])[]): boolean {
  const first = rows[0]
  if (!first || first.length === 0) return false
  const rest = rows.slice(1, 51)
  let dataCells = 0
  for (let c = 0; c < first.length; c++) {
    const cell = first[c] ?? ''
    const kind = cellKind(cell)
    if (kind === 'empty') continue
    if (hasHeaderWord(cell) || kind === 'text') return false
    if (rest.length > 0) {
      const same = rest.filter((row) => cellKind(row[c] ?? '') === kind).length
      if (same < rest.length * 0.6) return false
    }
    dataCells++
  }
  return dataCells > 0
}

/** Plain lines (one name per line): only a header word on the first line makes it a header. */
export function firstLineIsHeader(lines: readonly string[]): boolean {
  const first = lines[0]?.trim() ?? ''
  return first !== '' && hasHeaderWord(first) && first.split(/\s+/).length <= 3
}
