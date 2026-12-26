export type Delimiter = ',' | ';' | '\t' | '|'

/** In order of preference when two delimiters score the same. */
export const DELIMITERS: readonly Delimiter[] = [',', ';', '\t', '|']

const SAMPLE_RECORDS = 50
const SAMPLE_CHARS = 64 * 1024

/**
 * Field counts of the first records, quote-aware: a delimiter or line break inside double quotes
 * does not count. A record cut off by the sample limit is left out.
 */
export function fieldCounts(
  text: string,
  delimiter: string,
  maxRecords = SAMPLE_RECORDS,
): number[] {
  const counts: number[] = []
  const end = Math.min(text.length, SAMPLE_CHARS)
  let fields = 1
  let quoted = false
  let empty = true
  for (let i = 0; i < end && counts.length < maxRecords; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') i++
        else quoted = false
      }
      continue
    }
    if (char === '"') {
      quoted = true
      empty = false
    } else if (char === delimiter) {
      fields++
      empty = false
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      if (!empty) counts.push(fields)
      fields = 1
      empty = true
    } else if (char !== ' ') {
      empty = false
    }
  }
  if (!empty && !quoted && end === text.length && counts.length < maxRecords) counts.push(fields)
  return counts
}

export interface DelimiterScore {
  readonly delimiter: Delimiter
  /** The most common field count. */
  readonly fields: number
  /** Share of records with that field count, 0 to 1. */
  readonly consistency: number
}

export function scoreDelimiter(text: string, delimiter: Delimiter): DelimiterScore {
  const counts = fieldCounts(text, delimiter)
  if (counts.length === 0) return { delimiter, fields: 1, consistency: 0 }
  const frequency = new Map<number, number>()
  for (const count of counts) frequency.set(count, (frequency.get(count) ?? 0) + 1)
  let fields = 1
  let best = 0
  for (const [count, times] of frequency) {
    if (times > best || (times === best && count > fields)) {
      fields = count
      best = times
    }
  }
  return { delimiter, fields, consistency: best / counts.length }
}

/**
 * The delimiter that splits the first records into the same number of fields (more than one)
 * most consistently; more fields wins a tie, then the order of `DELIMITERS`. A file with one
 * column has no delimiter, which reads the same as a comma.
 */
export function detectDelimiter(text: string): Delimiter {
  let winner: DelimiterScore | null = null
  for (const delimiter of DELIMITERS) {
    const score = scoreDelimiter(text, delimiter)
    if (score.fields < 2) continue
    if (
      !winner ||
      score.consistency > winner.consistency + 1e-9 ||
      (Math.abs(score.consistency - winner.consistency) <= 1e-9 && score.fields > winner.fields)
    ) {
      winner = score
    }
  }
  return winner?.delimiter ?? ','
}
