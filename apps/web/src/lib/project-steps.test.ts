import { describe, expect, it } from 'vitest'
import { deriveSteps, type ProjectProgress } from './project-steps.ts'

const empty: ProjectProgress = {
  designsReady: 0,
  recipientLists: 0,
  recipientProblems: 0,
  batchesIssued: 0,
}
const plain = { verifiableCertificates: false }

const states = (progress: ProjectProgress) => deriveSteps(progress, plain).map((step) => step.state)

describe('deriveSteps', () => {
  it('starts with Design as the current step', () => {
    expect(states(empty)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming'])
  })

  it('moves on as steps finish', () => {
    expect(states({ ...empty, designsReady: 1 })).toEqual([
      'done',
      'current',
      'upcoming',
      'upcoming',
    ])
    const ready = { ...empty, designsReady: 3, recipientLists: 2 }
    expect(states(ready)).toEqual(['done', 'done', 'current', 'upcoming'])
    expect(deriveSteps(ready, plain)[2]?.hint).toBe('Next step')
    expect(states({ ...ready, batchesIssued: 1 })).toEqual(['done', 'done', 'done', 'current'])
  })

  it('flags recipient problems without holding the next step back', () => {
    const steps = deriveSteps(
      { ...empty, designsReady: 3, recipientLists: 2, recipientProblems: 2 },
      plain,
    )
    expect(steps.map((s) => s.state)).toEqual(['done', 'attention', 'current', 'upcoming'])
    expect(steps[1]?.hint).toBe('2 lists · 2 problems')
  })

  it('mentions verify links on Share only for verifiable certificates', () => {
    expect(deriveSteps(empty, plain)[3]?.hint).toBe('Files')
    expect(deriveSteps(empty, { verifiableCertificates: true })[3]?.hint).toBe('Links and files')
  })

  it('numbers the steps in order', () => {
    expect(deriveSteps(empty, plain).map((s) => [s.id, s.number])).toEqual([
      ['design', 1],
      ['recipients', 2],
      ['issue', 3],
      ['share', 4],
    ])
  })
})
