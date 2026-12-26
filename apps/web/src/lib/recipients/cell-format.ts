/** Excel's built-in number formats that are not stored in the file. */
export const BUILTIN_FORMATS: Readonly<Record<number, string>> = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'm/d/yy h:mm',
  45: 'mm:ss',
  49: '@',
}

/** Excel keeps 15 significant digits; this drops float noise and never uses an exponent. */
export function plainNumber(raw: string): string {
  const value = Number(raw)
  if (!Number.isFinite(value)) return raw.trim()
  if (value === 0) return '0'
  return expand(value.toPrecision(15))
}

function expand(text: string): string {
  const negative = text.startsWith('-')
  const [mantissa = '', exponent = '0'] = (negative ? text.slice(1) : text).split('e')
  const [whole = '', fraction = ''] = mantissa.split('.')
  const digits = whole + fraction
  const point = whole.length + Number(exponent)
  let out: string
  if (point <= 0) out = `0.${'0'.repeat(-point)}${digits}`
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length)
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`
  out = out.replace(/^0+(?=\d)/, '')
  if (out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '')
  return negative && out !== '0' ? `-${out}` : out
}

function fixed(value: number, decimals: number): string {
  const rounded = Number(value.toFixed(decimals))
  const text = expand(rounded.toPrecision(15))
  if (decimals === 0) return text
  const [whole, fraction = ''] = text.split('.')
  return `${whole}.${fraction.padEnd(decimals, '0')}`
}

function groupThousands(text: string): string {
  const [whole = '', fraction] = text.split('.')
  const sign = whole.startsWith('-') ? '-' : ''
  const digits = whole.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return sign + digits + (fraction === undefined ? '' : `.${fraction}`)
}

/**
 * A number as its cell shows it, for the simple formats lists use: zero-padded codes ("00000"
 * keeps leading zeros), fixed decimals, thousands and percent. Others give the plain number.
 */
export function formatNumber(raw: string, code: string | undefined): string {
  const value = Number(raw)
  if (!code || !Number.isFinite(value)) return plainNumber(raw)
  const format = firstSection(code).replace(/\[[^\]]*\]/g, '')
  let match: RegExpExecArray | null
  if ((match = /^(0+)$/.exec(format)) && Number.isInteger(value)) {
    const text = plainNumber(String(Math.abs(value))).padStart(match[1]!.length, '0')
    return value < 0 ? `-${text}` : text
  }
  if ((match = /^(#,##)?0(?:\.(0+))?(%)?$/.exec(format))) {
    const decimals = match[2]?.length ?? 0
    const percent = match[3] !== undefined
    let text = fixed(percent ? value * 100 : value, decimals)
    if (match[1]) text = groupThousands(text)
    return percent ? `${text}%` : text
  }
  return plainNumber(raw)
}

function firstSection(code: string): string {
  let quoted = false
  for (let i = 0; i < code.length; i++) {
    const char = code[i]
    if (char === '"') quoted = !quoted
    else if (char === '\\') i++
    else if (char === ';' && !quoted) return code.slice(0, i)
  }
  return code
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

type Token =
  | { readonly kind: 'literal'; readonly text: string }
  | { readonly kind: 'y' | 'm' | 'd' | 'h' | 's' | 'ampm' | 'ap'; readonly size: number }

function tokenize(code: string): Token[] | null {
  const tokens: Token[] = []
  for (let i = 0; i < code.length;) {
    const char = code[i]!
    const lower = char.toLowerCase()
    if (char === '"') {
      const end = code.indexOf('"', i + 1)
      if (end < 0) return null
      tokens.push({ kind: 'literal', text: code.slice(i + 1, end) })
      i = end + 1
    } else if (char === '\\') {
      tokens.push({ kind: 'literal', text: code[i + 1] ?? '' })
      i += 2
    } else if (char === '[') {
      const end = code.indexOf(']', i)
      if (end < 0) return null
      const inner = code.slice(i + 1, end)
      // Colours and plain locale tags are display hints; elapsed time and system formats are not.
      if (/^[hms]+$/i.test(inner) || /^\$-F[48]00$/i.test(inner)) return null
      i = end + 1
    } else if (code.slice(i, i + 5).toUpperCase() === 'AM/PM') {
      tokens.push({ kind: 'ampm', size: 5 })
      i += 5
    } else if (code.slice(i, i + 3).toUpperCase() === 'A/P') {
      tokens.push({ kind: 'ap', size: 3 })
      i += 3
    } else if ('ymdhs'.includes(lower)) {
      let size = 1
      while (code[i + size]?.toLowerCase() === lower) size++
      tokens.push({ kind: lower as 'y' | 'm' | 'd' | 'h' | 's', size })
      i += size
    } else if (/[-/.,: ]/.test(char)) {
      tokens.push({ kind: 'literal', text: char })
      i++
    } else if (char === '_' || char === '*') {
      i += 2
    } else {
      return null
    }
  }
  return tokens
}

const pad = (value: number, size: number) => String(value).padStart(size, '0')

/**
 * A date as its format code shows it, in English, or null when the code uses something this
 * does not support. The date holds the cell's wall-clock time in UTC.
 */
export function formatDateCode(date: Date, code: string): string | null {
  const tokens = tokenize(firstSection(code))
  if (!tokens || !tokens.some((t) => t.kind !== 'literal')) return null
  const twelveHour = tokens.some((t) => t.kind === 'ampm' || t.kind === 'ap')
  const hours = date.getUTCHours()
  const units = tokens.filter((t) => t.kind !== 'literal')
  let out = ''
  for (const token of tokens) {
    if (token.kind === 'literal') {
      out += token.text
      continue
    }
    const at = units.indexOf(token)
    switch (token.kind) {
      case 'y':
        out += token.size <= 2 ? pad(date.getUTCFullYear() % 100, 2) : String(date.getUTCFullYear())
        break
      case 'm': {
        const minutes =
          token.size <= 2 && (units[at - 1]?.kind === 'h' || units[at + 1]?.kind === 's')
        if (minutes) out += pad(date.getUTCMinutes(), token.size)
        else if (token.size <= 2) out += pad(date.getUTCMonth() + 1, token.size)
        else {
          const month = MONTHS[date.getUTCMonth()]!
          out += token.size === 3 ? month.slice(0, 3) : token.size === 4 ? month : month[0]
        }
        break
      }
      case 'd':
        if (token.size <= 2) out += pad(date.getUTCDate(), token.size)
        else {
          const day = DAYS[date.getUTCDay()]!
          out += token.size === 3 ? day.slice(0, 3) : day
        }
        break
      case 'h':
        out += pad(twelveHour ? hours % 12 || 12 : hours, Math.min(token.size, 2))
        break
      case 's':
        out += pad(date.getUTCSeconds(), Math.min(token.size, 2))
        break
      case 'ampm':
        out += hours < 12 ? 'AM' : 'PM'
        break
      case 'ap':
        out += hours < 12 ? 'A' : 'P'
        break
    }
  }
  return out
}

/** `yyyy-mm-dd`, with the time when the cell has one. */
export function isoDate(date: Date): string {
  const day = date.toISOString().slice(0, 10)
  const time = date.toISOString().slice(11, 16)
  return date.getUTCHours() || date.getUTCMinutes() ? `${day} ${time}` : day
}
