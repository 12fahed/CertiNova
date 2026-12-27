/** Rows picked on the recipients screen for the Issue screen. Kept for this tab only. */
const pending = new Map<string, ReadonlySet<string>>()

export function setIssueSelection(listId: string, rowIds: Iterable<string>): void {
  pending.set(listId, new Set(rowIds))
}

/** The selection for a list, or null when there is none (or the page was reloaded). */
export function issueSelection(listId: string): ReadonlySet<string> | null {
  return pending.get(listId) ?? null
}

export function clearIssueSelection(listId: string): void {
  pending.delete(listId)
}
