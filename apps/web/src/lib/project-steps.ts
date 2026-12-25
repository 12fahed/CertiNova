import type { Capabilities } from './capabilities.ts'
import { plural } from './format.ts'

export type StepId = 'design' | 'recipients' | 'issue' | 'share'
export type StepState = 'done' | 'attention' | 'current' | 'upcoming'

export interface ProjectProgress {
  designsReady: number
  recipientLists: number
  recipientProblems: number
  batchesIssued: number
}

export interface StepItem {
  id: StepId
  number: number
  label: string
  hint: string
  state: StepState
}

export const stepOrder: readonly StepId[] = ['design', 'recipients', 'issue', 'share']

export const stepLabels: Record<StepId, string> = {
  design: 'Design',
  recipients: 'Recipients',
  issue: 'Issue',
  share: 'Share',
}

/**
 * Works out the step strip from project counts. The first unfinished step is current; recipient
 * problems are flagged but do not hold later steps back (problem rows are skipped at issue).
 */
export function deriveSteps(
  progress: ProjectProgress,
  capabilities: Pick<Capabilities, 'verifiableCertificates'>,
): StepItem[] {
  const recipientsOk = progress.recipientLists > 0 && progress.recipientProblems === 0
  const finished: Record<StepId, boolean> = {
    design: progress.designsReady > 0,
    recipients: recipientsOk,
    issue: progress.batchesIssued > 0,
    share: false,
  }
  const hints: Record<StepId, string> = {
    design: progress.designsReady > 0 ? `${progress.designsReady} ready` : 'Make a design',
    recipients:
      progress.recipientLists === 0
        ? 'Add a list'
        : progress.recipientProblems > 0
          ? `${plural(progress.recipientLists, 'list')} · ${plural(progress.recipientProblems, 'problem')}`
          : plural(progress.recipientLists, 'list'),
    issue:
      progress.batchesIssued > 0 ? plural(progress.batchesIssued, 'batch', 'batches') : 'Not yet',
    share: capabilities.verifiableCertificates ? 'Links and files' : 'Files',
  }

  let currentSet = false
  return stepOrder.map((id, index) => {
    let state: StepState
    if (id === 'recipients' && progress.recipientProblems > 0) state = 'attention'
    else if (finished[id]) state = 'done'
    else if (!currentSet) state = 'current'
    else state = 'upcoming'
    if (state === 'current') currentSet = true
    const hint = id === 'issue' && state === 'current' ? 'Next step' : hints[id]
    return { id, number: index + 1, label: stepLabels[id], hint, state }
  })
}
