import { plural } from '@/lib/format.ts'
import { fieldNoun, type CheckSummary, type LabelOf } from '@/lib/recipients/checks.ts'

export interface Readiness {
  /** `partial`: some rows block, the rest can go now. `blocked`: nothing can be issued. */
  readonly tone: 'ready' | 'partial' | 'blocked' | 'empty'
  /** "2 rows have no course." */
  readonly problem: string | null
  /** Text before the fix link: "Issue the 310 ready rows now and the rest later, or". */
  readonly action: string | null
  /** The fix link's words, e.g. "fix them first". */
  readonly fix: string | null
  /** "3 possible duplicates. You can still issue them." */
  readonly duplicates: string | null
}

function joinPhrases(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** What blocks the rows, as one sentence: "2 rows have no course and 1 row has no matching photo." */
export function blockingSentence(summary: CheckSummary, labelOf: LabelOf): string | null {
  const unmapped = new Set(summary.unmapped)
  if (unmapped.size > 0) {
    const nouns = [...unmapped].map((field) => fieldNoun(labelOf(field)))
    return `No column fills the ${joinPhrases(nouns)} ${nouns.length === 1 ? 'field' : 'fields'}.`
  }
  const has = (count: number) => (count === 1 ? 'has' : 'have')
  const parts: string[] = []
  for (const [field, count] of Object.entries(summary.missing)) {
    const noun = fieldNoun(labelOf(field))
    if (count > 0) parts.push(`${plural(count, 'row')} ${has(count)} no ${noun}`)
  }
  for (const count of Object.values(summary.missingPhoto)) {
    if (count > 0) parts.push(`${plural(count, 'row')} ${has(count)} no matching photo`)
  }
  return parts.length === 0 ? null : `${capital(joinPhrases(parts))}.`
}

/** The readiness line above the options. `ready` counts rows that can be drawn now. */
export function readiness(summary: CheckSummary, labelOf: LabelOf, ready: number): Readiness {
  const duplicates =
    summary.duplicates === 0
      ? null
      : `${plural(summary.duplicates, 'possible duplicate')}. You can still issue ${summary.duplicates === 1 ? 'it' : 'them'}.`
  if (summary.rows === 0) {
    return {
      tone: 'empty',
      problem: null,
      action: 'There are no rows to issue yet.',
      fix: 'Add rows',
      duplicates,
    }
  }
  const problem = blockingSentence(summary, labelOf)
  if (summary.blockedRows === 0 || !problem) {
    return {
      tone: 'ready',
      problem: null,
      action:
        ready === 1
          ? 'The row is ready to issue.'
          : `All ${plural(ready, 'row')} are ready to issue.`,
      fix: null,
      duplicates,
    }
  }
  if (ready === 0) {
    return {
      tone: 'blocked',
      problem,
      action: 'Nothing can be issued yet, so',
      fix: 'fix them first',
      duplicates,
    }
  }
  return {
    tone: 'partial',
    problem,
    action: `Issue the ${plural(ready, 'ready row')} now and the rest later, or`,
    fix: 'fix them first',
    duplicates,
  }
}
