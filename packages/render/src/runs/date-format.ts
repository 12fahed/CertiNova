import type { DateFormat } from '../design/types.ts'

export const DEFAULT_DATE_FORMAT: DateFormat = 'd MMMM yyyy'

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

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

/** Formats the calendar date of `date` in UTC, so output never depends on the device time zone. */
export function formatDate(date: Date, format: DateFormat = DEFAULT_DATE_FORMAT): string {
  const d = date.getUTCDate()
  const m = date.getUTCMonth()
  const y = pad(date.getUTCFullYear(), 4)
  const month = MONTHS[m] ?? ''
  switch (format) {
    case 'd MMMM yyyy':
      return `${d} ${month} ${y}`
    case 'MMMM d, yyyy':
      return `${month} ${d}, ${y}`
    case 'dd/MM/yyyy':
      return `${pad(d)}/${pad(m + 1)}/${y}`
    case 'MM/dd/yyyy':
      return `${pad(m + 1)}/${pad(d)}/${y}`
    case 'yyyy-MM-dd':
      return `${y}-${pad(m + 1)}-${pad(d)}`
  }
}
